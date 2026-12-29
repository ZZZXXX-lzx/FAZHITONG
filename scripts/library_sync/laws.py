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


WORD = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


def _document_xml(archive, path, limit):
    info = archive.getinfo(path)
    if not 40 <= info.file_size <= limit:
        raise ValueError('正文或编号文件大小异常')
    xml = archive.read(info)
    if b'<!DOCTYPE' in xml.upper() or b'<!ENTITY' in xml.upper() or b'\x00' in xml:
        raise ValueError('不支持的文档结构')
    return ElementTree.fromstring(xml)


def _list_labels(root, archive):
    """Read explicit, single-level Chinese counters. Never infer a missing number from its neighbours."""
    numbered = []
    for p in root.iter(WORD + 'p'):
        spec = p.find('./{*}pPr/{*}numPr')
        if spec is None:
            continue
        key = spec.find('{*}numId')
        if key is not None and key.get(WORD + 'val') != '0':
            numbered.append((p, spec, key.get(WORD + 'val')))
    if not numbered:
        return {}
    if 'word/numbering.xml' not in archive.namelist():
        raise ReviewError('ARTICLES', '缺少段落编号定义')
    rules = _document_xml(archive, 'word/numbering.xml', 2_000_000)
    def unique(tag, key):
        values = {}
        for item in rules.findall(WORD + tag):
            ident = item.get(WORD + key)
            if not ident or ident in values:
                raise ReviewError('ARTICLES', '重复或无效的编号定义')
            values[ident] = item
        return values
    def val(parent, tag):
        found = parent.findall(WORD + tag)
        return found[0].get(WORD + 'val', '') if len(found) == 1 else ''
    lists = unique('num', 'numId')
    styles = unique('abstractNum', 'abstractNumId')
    counts, labels = {}, {}
    for p, spec, ident in numbered:
        rule = lists.get(ident)
        style = styles.get(val(rule, 'abstractNumId')) if rule is not None else None
        levels = style.findall(WORD + 'lvl') if style is not None else []
        if (rule is None or len(rule) != 1 or len(levels) != 1 or levels[0].get(WORD + 'ilvl') != '0'
                or val(spec, 'ilvl') != '0' or len(spec) != 2):
            raise ReviewError('ARTICLES', '复杂或不完整的段落编号')
        level = levels[0]
        start, template = val(level, 'start'), val(level, 'lvlText')
        if (val(level, 'numFmt') != 'chineseCounting' or not re.fullmatch('[1-9][0-9]{0,3}', start)
                or template not in ('第%1条', '（%1）') or level.find(WORD + 'lvlRestart') is not None):
            raise ReviewError('ARTICLES', '无法核实自动编号格式')
        n = counts.get(ident, int(start) - 1) + 1
        if n > 5000:
            raise ReviewError('ARTICLES', '段落编号超出范围')
        counts[ident] = n
        labels[p] = template.replace('%1', cn(n))
    return labels


def paragraphs(docx):
    with zipfile.ZipFile(io.BytesIO(docx)) as archive:
        root = _document_xml(archive, 'word/document.xml', 18_000_000)
        labels = _list_labels(root, archive)
    lines = []
    for p in root.iterfind('.//{*}p'):
        parts = []
        for el in p.iter():
            tag = el.tag.rsplit('}', 1)[-1]
            if tag == 't':
                parts.append(el.text or '')
            elif tag in ('tab', 'br', 'cr'):
                parts.append(' ' if tag == 'tab' else '\n')
        text = ''.join(parts).replace('\x05', ' ')
        if p in labels:
            if not text.strip() or re.match(r'^第' + NUM + '条|^（' + NUM + '）', text.lstrip()):
                raise ReviewError('ARTICLES', '自动编号重复或缺少正文')
            label = labels[p]
            text = label + ('　' if label.endswith('条') else '') + text.lstrip()
        lines.extend(text.splitlines())
    return [s.strip() for s in lines if s.strip()]


AMENDMENT_RANGES = {
    '1988': (1, 2),
    '1993': (3, 9),
    '1999': (12, 6),
    '2004': (18, 14),
    '2018': (32, 21),
}
CROSS_REF_TAIL = re.compile(r'^(?:之|规定|所述|所称|第一|第二|第三|第\d|的|中|至|和|与|及|、|，|。|；|）)')
CRIME_SUPPLEMENT = re.compile(
    r'^最高人民法院、最高人民检察院关于执行《中华人民共和国刑法》\s*确定罪名的补充规定(?:（[二三四五六七八九十]+）)?$'
    r'|^最高人民法院、最高人民检察院、公安部印发《关于当前办理集团犯罪案件中具体应用法律的若干问题的解答》的通知$')


def _cn_year(year):
    digits = '零一二三四五六七八九'
    return ''.join(digits[int(ch)] for ch in year)


def _title_matches(title, lines, published=''):
    head = clean(''.join(lines[:25]))
    m = re.fullmatch(r'(中华人民共和国宪法(?:修正案)?)\(((?:19|20)\d{2})年\)', clean(title))
    if m:
        lead = clean(''.join(lines[:10])).replace('〇', '零')
        return (published[:4] == m[2] and m[1] in lead and
                (m[2] + '年' in lead or _cn_year(m[2]) + '年' in lead))
    if clean(title) in head:
        return True
    # Joint judicial announcements often wrap the title in 《…》 and swap inner brackets or drop 、.
    def strip_marks(s):
        return re.sub(r'[、,，《》〈〉<>]', '', clean(s))
    if len(title) >= 10 and re.search(r'[、〈《]', title):
        folded_title = strip_marks(title)
        if len(folded_title) >= 10 and folded_title in strip_marks(''.join(lines[:25])):
            return True
    return False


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


def outline_headings(lines):
    """Exact chapter/section headings from the document's own table of contents."""
    headings, contents = set(), False
    for line in lines:
        if MARK.match(line):
            break
        if re.fullmatch(r'目\s*录', line):
            contents = True
        elif contents:
            match = re.fullmatch(r'第' + NUM + r'[章节]\s+[\u3400-\u9fff\s]{2,60}', line)
            if match:
                headings.add(clean(match[0]))
    return headings


def split_articles(lines, *, legacy=False, title='', published=''):
    items, prev, active = [], (0, 0), False
    titles = outline_titles(lines) if legacy else set()
    toc_headings = outline_headings(lines) if not legacy else set()
    amendment = None
    quoted = []
    am = re.fullmatch(r'中华人民共和国宪法修正案\((\d{4})年\)', clean(title))
    if not legacy and am and am[1] in AMENDMENT_RANGES and (not published or published[:4] == am[1]):
        start_no, expected_count = AMENDMENT_RANGES[am[1]]
        amendment = (start_no, start_no + expected_count - 1)
        prev = (start_no - 1, 0)
    queue = list(lines)
    idx = 0
    while idx < len(queue):
        s = queue[idx]
        idx += 1
        next_no = f'第{cn(prev[0] + 1)}条' if prev[0] < 5000 else ''
        if amendment and prev[0] >= amendment[1]:
            # The final 2018 amendment quotes a complete section with its own article numbers.
            mark = MARK.match(s)
            if mark:
                if am[1] != '2018' or mark[3] or number(mark[2]) != 123 + len(quoted):
                    raise ReviewError('ARTICLES', '修正案末条含未知条号')
                quoted.append(number(mark[2]))
            if active:
                items[-1][1] = (items[-1][1] + '\n' + s).strip()
            continue
        if not legacy and next_no:
            # Split an exact expected article number glued after a TOC section heading.
            if toc_headings and next_no in s and not MARK.match(s):
                pos = s.find(next_no)
                if pos > 0 and clean(s[:pos]) in toc_headings:
                    s = s[pos:]
            # Normalize stray whitespace before 条 for the exact expected next article.
            spaced = re.match(r'^第' + cn(prev[0] + 1) + r'\s+条(?![之])(.+)$', s)
            if spaced and (not active or items[-1][1].endswith(('。', '：', '；', '）', '”'))):
                s = next_no + ' ' + spaced[1].lstrip()
            # Split the exact expected next article when missing whitespace after 条.
            elif (s.startswith(next_no) and not MARK.match(s) and len(s) >= len(next_no) + 4
                  and not CROSS_REF_TAIL.match(s[len(next_no):])
                  and (not active or items[-1][1].endswith(('。', '：', '；', '）', '”')))):
                s = next_no + ' ' + s[len(next_no):]
            # Split two consecutive articles collapsed onto one line after a period.
            elif active and f'。{next_no}' in s:
                pos = s.find(f'。{next_no}') + 1
                tail = s[pos + len(next_no):]
                if tail and (tail[0].isspace() or (len(tail) >= 4 and not CROSS_REF_TAIL.match(tail))):
                    queue.insert(idx, s[pos:])
                    s = s[:pos]
        # Match only a complete, stand-alone heading from this document's own contents,
        # between a finished provision and the next numbered article.
        if HEADING.match(s) or (active and titles and clean(s) in titles and idx < len(queue)
                and MARK.match(queue[idx]) and items and items[-1][1].endswith('。')):
            active = False
            continue
        # "附  则" is a heading above, not a boundary for an appendix.
        if items and APPENDIX.match(s):
            if legacy and any(MARK.match(line) for line in queue[idx:]):
                raise ReviewError('ARTICLES', '附件中存在无法区分的条号')
            break
        mark = MARK.match(s)
        if legacy and not mark and re.match(r'^第' + NUM + '条', s):
            raise ReviewError('ARTICLES', '正文中存在无法核实的条号')
        if mark:
            pair = number(mark[2]), number(mark[3]) if mark[3] else 0
            if pair not in ((prev[0]+1, 0), (prev[0], prev[1]+1)) or pair[0] < 1:
                raise ReviewError('ARTICLES', '条号不连续')
            body = s[mark.end():].strip()
            if not legacy and pair[0] < 5000:
                after_no = f'第{cn(pair[0] + 1)}条'
                split_at = body.find(f'。{after_no}')
                if split_at >= 0:
                    pos = split_at + 1
                    tail = body[pos + len(after_no):]
                    if tail and (tail[0].isspace() or (len(tail) >= 4 and not CROSS_REF_TAIL.match(tail))):
                        queue.insert(idx, body[pos:])
                        body = body[:pos]
            items.append([mark[1], body])
            prev, active = pair, True
        elif active:
            items[-1][1] = (items[-1][1] + '\n' + s).strip()
    if amendment and am[1] == '2018' and quoted != list(range(123, 128)):
        raise ReviewError('ARTICLES', '修正案引用条文不完整')
    if amendment and (len(items) != AMENDMENT_RANGES[am[1]][1]):
        raise ReviewError('ARTICLES', '宪法修正案条文数量不符')
    if any(len(body) < 2 or len(body.encode()) > 62000 or len(no) > 32
           or re.search(r'\ufffd|<script' + ('' if amendment else r'|(?:\n|\s)第' + NUM + r'条[　\\t]'), body)
           for no, body in items):
        raise ReviewError('ARTICLES', '缺失正文或段落异常')
    if legacy and any(not body.endswith(('。', '）', '”', '》', '！', '；', '？', '．')) for _, body in items):
        raise ReviewError('ARTICLES', '条文结尾或章节边界不明确')
    return items


def record(title, kind, authority, published, effective, url, lines, *, allow_text=False, legacy=False):
    title = title.strip()
    if not (3 <= len(title) <= 256 and 1 < len(authority) <= 128 and len(url) <= 500):
        raise ReviewError('METADATA', '名称或来源字段异常')
    if not _title_matches(title, lines, published) or any('\ufffd' in x for x in lines):
        raise ReviewError('TITLE', '文档标题不符或有乱码')
    full_text = '\n'.join(lines)
    convention_notice = (title == '最高人民法院关于执行我国加入的《承认及执行外国仲裁裁决公约》的通知'
                         and '特此通知，希遵照执行。\n附件一：' in full_text
                         and '本通知引用的' in full_text
                         and not any(MARK.match(x) for x in full_text.split('附件一：', 1)[0].splitlines()))
    if (allow_text and (CRIME_SUPPLEMENT.fullmatch(title) or convention_notice) and 70 <= len(full_text) < 60000
            and not re.search(r'\ufffd|<script', full_text)):
        # Preserve quoted provisions and annexes as part of the issuing document.
        items = []
        content = full_text
    else:
        items = split_articles(lines, legacy=legacy, title=title, published=published)
        if items:
            content = '　'.join(items[0])[:500]
        elif (allow_text and len(full_text) >= 70 and len(full_text) < 60000
              and not any(re.match(r'^第' + NUM + '条', x) for x in lines)):
            # Some official replies and decisions have no numbered provisions. Keep the text intact.
            content = full_text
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
