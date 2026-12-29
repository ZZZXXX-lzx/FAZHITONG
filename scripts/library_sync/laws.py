"""Parse official version metadata and text. Reject ambiguous numbering and unrelated files."""
import html
import io
import re
import unicodedata
import zipfile
from datetime import date
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree

from . import legacy_doc
from .cases import body_text

FLK = 'https://flk.npc.gov.cn/'
API = FLK + 'law-search/'
DETAIL = FLK + 'detail?id='
CODES = {'national': [100, 110, 120, 130, 140, 150, 155, 160, 170, 210, 320, 330, 340],
         'local': [230]}
RULES = 'https://www.cac.gov.cn/wxzw/zcfg/bmgz/A09370303index_1.htm'
TREATIES = 'https://treaty.mfa.gov.cn/web/duobian.jsp'
KINDS = {'法律': '法律', '宪法': '法律', '司法解释': '司法解释',
         '行政法规': '行政法规', '地方法规': '地方性法规', '地方性法规': '地方性法规'}
ID = re.compile(r'[0-9a-f]{32}')
NUM = r'[零〇一二三四五六七八九十百千0-9]+'
MARK = re.compile(r'^(第(' + NUM + r')条(?:之(' + NUM + r'))?)(?=$|[\s【（(])')
HEADING = re.compile(r'^第' + NUM + r'(?:分编|[编章节篇])(?:\s|$)|^附\s*则$|^目\s*录$')
APPENDIX = re.compile(r'^(?:附\s*件|附录|附表|附图|附)(?:$|[\s：:一二三四五六七八九A-Z0-9])|^//www.cac.gov.cn/')


class ReviewError(ValueError):
    """Stable reason for a manual check. Never expose document text or download URLs."""

    def __init__(self, reason, message):
        super().__init__(message)
        self.reason = reason


def query(feed, page, status=(3, 4)):
    return dict(searchRange=1, sxrq=[], gbrq=[], sxx=list(status), searchType=2, xgzlSearch=False,
                searchContent='', orderByParam=dict(order='gbrq', sort='DESC'), flfgCodeId=CODES[feed],
                zdjgCodeId=[], gbrqYear=[], pageNum=page, pageSize=100)


def clean(text):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', text)).replace('\u200b', '')


def iso(value):
    return date.fromisoformat(value).isoformat()


def cn(n):
    if n < 10:
        return '零一二三四五六七八九'[n]
    for k, unit in ((1000, '千'), (100, '百'), (10, '十')):
        if n >= k:
            a, b = divmod(n, k)
            prefix = '' if n < 20 else cn(a)
            if not b:
                return prefix + unit
            gap = '零' if b < k // 10 else ''
            return prefix + unit + gap + ('一' if 10 <= b < 20 else '') + cn(b)


NUMBERS = {cn(n): n for n in range(1, 5001)}


def number(s):
    return int(s) if s.isdigit() else NUMBERS.get(s.replace('〇', '零'), -1)


def paragraphs(docx):
    with zipfile.ZipFile(io.BytesIO(docx)) as archive:
        info = archive.getinfo('word/document.xml')
        if not 40 <= info.file_size <= 18_000_000:
            raise ValueError('正文大小异常')
        xml = archive.read(info)
    if b'<!DOCTYPE' in xml.upper() or b'<!ENTITY' in xml.upper() or b'\x00' in xml:
        raise ValueError('不支持的文档结构')
    root = ElementTree.fromstring(xml)
    lines = []
    for p in root.iterfind('.//{*}p'):
        parts = []
        for el in p.iter():
            tag = el.tag.rsplit('}', 1)[-1]
            if tag == 't':
                parts.append(el.text or '')
            elif tag in ('tab', 'br', 'cr'):
                parts.append(' ' if tag == 'tab' else '\n')
        lines.extend(''.join(parts).splitlines())
    return [s.strip() for s in lines if s.strip()]


def outline_titles(lines):
    """A Word auto-numbered heading can lose its chapter number in the stored main story."""
    titles, contents = set(), False
    for line in lines:
        if MARK.match(line):
            break
        if re.fullmatch(r'目\s*录', line):
            contents = True
        elif contents:
            match = re.fullmatch(r'第' + NUM + r'[章节]\s+([\u3400-\u9fff\s]{2,60})', line)
            if match:
                titles.add(clean(match[1]))
    return titles


def split_articles(lines, *, legacy=False):
    items, prev, active = [], (0, 0), False
    titles = outline_titles(lines) if legacy else set()
    for i, s in enumerate(lines):
        # Match only a complete, stand-alone heading from this document's own contents,
        # between a finished provision and the next numbered article.
        if HEADING.match(s) or (active and titles and clean(s) in titles and i + 1 < len(lines)
                and MARK.match(lines[i+1]) and lines[i-1].endswith('。')):
            active = False
            continue
        # "附  则" is a heading above, not a boundary for an appendix.
        if items and APPENDIX.match(s):
            if legacy and any(MARK.match(line) for line in lines[i+1:]):
                raise ReviewError('ARTICLES', '附件中存在无法区分的条号')
            break
        mark = MARK.match(s)
        if legacy and not mark and re.match(r'^第' + NUM + '条', s):
            raise ReviewError('ARTICLES', '正文中存在无法核实的条号')
        if mark:
            pair = number(mark[2]), number(mark[3]) if mark[3] else 0
            if pair not in ((prev[0]+1, 0), (prev[0], prev[1]+1)) or pair[0] < 1:
                raise ReviewError('ARTICLES', '条号不连续')
            items.append([mark[1], s[mark.end():].strip()])
            prev, active = pair, True
        elif active:
            items[-1][1] = (items[-1][1] + '\n' + s).strip()
    if any(len(body) < 2 or len(body.encode()) > 62000 or len(no) > 32
           or re.search(r'\ufffd|<script|(?:\n|\s)第' + NUM + '条[　\\t]', body) for no, body in items):
        raise ReviewError('ARTICLES', '缺失正文或段落异常')
    if legacy and any(not body.endswith(('。', '）', '”', '》', '！', '；', '？', '．')) for _, body in items):
        raise ReviewError('ARTICLES', '条文结尾或章节边界不明确')
    return items


def record(title, kind, authority, published, effective, url, lines, *, allow_text=False, legacy=False):
    title = title.strip()
    if not (3 <= len(title) <= 256 and 1 < len(authority) <= 128 and len(url) <= 500):
        raise ReviewError('METADATA', '名称或来源字段异常')
    if clean(title) not in clean(''.join(lines[:25])) or any('\ufffd' in x for x in lines):
        raise ReviewError('TITLE', '文档标题不符或有乱码')
    items = split_articles(lines, legacy=legacy)
    if items:
        content = '　'.join(items[0])[:500]
    elif (allow_text and len('\n'.join(lines)) >= 70 and len('\n'.join(lines)) < 60000
          and not any(re.match(r'^第' + NUM + '条', x) for x in lines)):
        # Some official replies and decisions have no numbered provisions. Keep the text intact.
        content = '\n'.join(lines)
    else:
        raise ReviewError('ARTICLES', '未识别连续条文')
    return dict(title=title, law_type=kind, issuing_authority=authority, publish_date=iso(published),
                effective_date=iso(effective) if effective else '', status='收录版本', content=content,
                keywords=title.removeprefix('中华人民共和国')[:250], source_url=url, articles=items)


def parse_document(entry, detail, docx):
    if not ID.fullmatch(entry['bbbs']) or any(entry.get(k) != detail.get(k)
            for k in ('bbbs', 'title', 'gbrq', 'sxrq', 'flxz', 'sxx', 'zdjgName')):
        raise ReviewError('METADATA', '版本信息不一致')
    if entry['sxx'] not in (3, 4) or not detail.get('ossFile', {}).get('ossWordPath'):
        raise ReviewError('METADATA', '无可用版本')
    legacy = docx.startswith(legacy_doc.SIGNATURE)
    lines = legacy_doc.paragraphs(docx) if legacy else paragraphs(docx)
    return record(entry['title'], KINDS[entry['flxz']], entry['zdjgName'], entry['gbrq'],
                  entry['sxrq'], DETAIL + entry['bbbs'], lines, allow_text=not legacy, legacy=legacy)


def rule_list(page):
    for link, name, published in re.findall(
            r'<li><h5><a href=([^ ]+) [^>]*title="([^"]+)"[^>]*>[^<]+</a></h5>'
            r'<div class="times">(\d{4}-\d{2}-\d{2})', page):
        url = urljoin(RULES, link.strip('"'))
        if re.fullmatch(r'https://www\.cac\.gov\.cn/\d{4}-\d\d/\d\d/c_\d+\.htm', url):
            yield url, html.unescape(name).strip(' \u200b'), iso(published)


def ymd(text):
    y, m, d = re.findall(r'\d+', text)
    return date(int(y), int(m), int(d)).isoformat()


def parse_rule(page, url, title, published):
    lines = body_text(page.replace('BodyLabel', 'zoom')).splitlines()
    head = ''.join(lines[:18])
    order = re.match(r'(.{3,120}?)令第\d+号', clean(head))
    joint = re.search(r'（?\d{4}年\d+月\d+日((?:国家|中华|中国)[^()（）《》号]{3,120})令第\d+号公布', head)
    notice = re.fullmatch(r'([^《》]{3,120})关于印发《([^《》]+)》的通知', title)
    if order and order[1].startswith(('国家', '中华', '中国')):
        issuer = '、'.join(s.strip() for s in lines[:10] if clean(s) in order[1] and len(s) > 2) or order[1]
    elif joint:
        issuer = joint[1]
    elif notice and notice[2] in lines[:20] and all(s in lines[:20] for s in notice[1].split()):
        title, issuer = notice[2], '、'.join(notice[1].split())
    else:
        raise ReviewError('METADATA', '需人工核对发文机关')
    m = re.search(r'自(\d{4}年\d{1,2}月\d{1,2}日)起施行', clean(head + ''.join(lines[-6:])))
    return record(title, '部门规章', issuer, published, ymd(m[1]) if m else '', url, lines)


def treaty_list(page):
    for path, title in re.findall(r'<a href="(detail1\.jsp\?objid=\d+)" target="_blank" title="([^"]+)"', page):
        yield urljoin(TREATIES, path), html.unescape(title).strip(), ''


def parse_treaty(page, url, title, _):
    """This feed provides catalogue records plus scanned originals, never infer provisions."""
    m = re.search(r'<p class="neirongp"[^>]*>([^<]+)</p>', page)
    if (not m or clean(html.unescape(m[1])) != clean(title) or len(title) > 250
            or not re.search(r'中文本</a>[^<]*<a href="/tykfiles/[\w/.-]+\.pdf"', page)):
        raise ReviewError('MISSING', '缺少可核对的条约中文原件')
    cells = [clean(html.unescape(re.sub(r'<[^>]*>', '', c))) for c in
             re.findall(r'<td\b[^>]*>(.*?)</td>', re.sub(r'<!--.*?-->', '', page, flags=re.S), flags=re.S)]
    try:
        cells = cells[cells.index('条约通过时间:'):]
        pairs = dict(zip(cells[::2], cells[1::2]))
        published = ymd(pairs['条约通过时间:'])
    except (KeyError, ValueError) as exc:
        raise ReviewError('METADATA', '条约通过日期缺失或异常') from exc
    effective = pairs.get('对我国生效时间:', '')
    if effective and not re.fullmatch(r'\d{4}\.\d{1,2}\.\d{1,2}', effective):
        effective = ''
    items = [k.removesuffix(':') + '　' + v for k, v in pairs.items()
             if v and k not in ('类别:', '文本:') and len(k) <= 30 and len(v) < 500]
    if len(items) < 2:
        raise ValueError('条约目录不完整')
    return dict(title=title, law_type='国际条约', issuing_authority='外交部条约数据库（资料来源）',
                publish_date=published, effective_date=ymd(effective) if effective else '',
                status='条约索引', content='\n'.join(items), keywords=title, source_url=url, articles=[])
