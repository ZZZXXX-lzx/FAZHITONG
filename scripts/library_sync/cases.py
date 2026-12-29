"""Parse official case announcements. One record per separately identifiable case."""
import hashlib
import html
import re
import unicodedata
from datetime import date
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

COURT = 'https://www.court.gov.cn'
SPP = 'https://www.spp.gov.cn'
COURT_LIST = re.compile(
    r'<a\s+title="([^"]+)"[^>]*href="(/(?:zixun|shenpan|fabu)/xiangqing/\d+\.html)"[^>]*>'
    r'[^<]*</a>\s*<i class="date">\s*(\d{4}-\d{2}-\d{2})', re.S)
SPP_LIST = re.compile(
    r'<li>\s*<a\s+href="([^"]+)"[^>]*>([^<]+)</a>\s*<span>(\d{4}-\d{2}-\d{2})', re.I)
SPP_PATH = re.compile(r'/(?:[a-z0-9_]+/){1,4}\d{6}/t\d{8}_\d+\.shtml$')


def batch_feed(feed, title):
    # The SPP also publishes numbered guidance batches in its general case listing.
    # Do not reclassify a news article which merely mentions one of those batches.
    if feed == 'spp' and re.fullmatch(
            r'最高人民检察院第[一二三四五六七八九十百零〇0-9]+批指导性案例', ''.join(title.split())):
        return 'procuratorial'
    return feed


def reference(feed, url, title, issued):
    """The publication date always comes from the official listing, never a case year."""
    if not isinstance(issued, str) or not title or len(title) > 255 or '\ufffd' in title:
        return None
    try:
        if date.fromisoformat(issued).isoformat() != issued:
            return None
    except ValueError:
        return None
    if feed == 'guidance':
        guide = re.match(r'指导性?案例\s*(\d+)\s*号', title)
        if not guide or int(guide[1]) in EXCLUDED_GUIDANCE or not re.fullmatch(
                re.escape(COURT) + r'/shenpan/xiangqing/\d+\.html', url):
            return None
    elif feed == 'court':
        if re.search(r'批指导性?案例', title) or not re.fullmatch(
                re.escape(COURT) + r'/zixun/xiangqing/\d+\.html', url):
            return None
    elif feed in ('spp', 'procuratorial'):
        if not url.startswith(SPP + '/') or not SPP_PATH.fullmatch(url[len(SPP):]):
            return None
    else:
        return None
    return dict(feed=feed, source_url=url, title=title, published_on=issued)


def announcements(page, feed):
    if feed in ('guidance', 'court', 'notices'):
        for title, path, date in COURT_LIST.findall(page):
            yield COURT + path, html.unescape(title).strip(), date
    elif feed in ('spp', 'procuratorial'):
        for href, title, date in SPP_LIST.findall(page):
            url = urlsplit(urljoin(SPP, href))
            path = re.sub(r'/+', '/', url.path)
            if url.hostname == 'www.spp.gov.cn' and SPP_PATH.fullmatch(path):
                yield SPP + path, html.unescape(title).strip(), date


class Body(HTMLParser):
    """Limit extraction to the publisher's article body, excluding navigation and footers."""
    blocks = {'p', 'br', 'li', 'div', 'tr', 'h1', 'h2', 'h3', 'h4', 'section', 'article', 'center'}

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.ignore = 0
        self.started = False
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag == 'div':
            node = dict(attrs)
            if not self.started and (node.get('id') in ('fontzoom', 'zoom')
                                     or 'txt_txt' in (node.get('class') or '').split()):
                self.started = True
                self.depth = 1
            elif self.depth:
                self.depth += 1
        if tag in ('style', 'script', 'noscript'):
            self.ignore += 1
        if self.depth and tag in self.blocks:
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag == 'div' and self.depth:
            self.depth -= 1
        if tag in ('style', 'script', 'noscript'):
            self.ignore = max(0, self.ignore - 1)
        if self.depth and tag in self.blocks:
            self.parts.append('\n')

    def handle_data(self, data):
        if self.depth and not self.ignore:
            self.parts.append(data)


def body_text(page):
    parser = Body()
    parser.feed(page)
    parser.close()
    text = ''.join(parser.parts).replace('\ufeff', '').replace('\u200b', '')
    text = re.sub(r'[^\S\n]+', ' ', text)
    return '\n'.join(line.strip() for line in text.splitlines() if line.strip())


CN = '一二三四五六七八九十百零〇0-9０-９'
LABEL = re.compile(r'^(?:(?:典型|参考|指导性|检察|刑事|民事|执行|行政|改革)?(?:案[例事]|案件|案例之|案事例)'
                   r'[第之 ]*[' + CN + r']{1,5}号?|第[' + CN + r']{1,4}案|'
                   r'[(（]?[' + CN + r']{1,4}[、.．)）])[\s：:、.．]*')
BULLET = re.compile(r'^(?:[（(]?[一二三四五六七八九十0-9]+[）)、.．])')
FACTS = {'基本案情', '基本案情及查处情况', '案情', '案情简介', '简要案情', '案件基本情况',
         '案例简介', '案例摘要', '公益损害事实', '基本案情及诉讼过程', '案件情况', '线索发现',
         '基本情况', '案件事实', '基本事实', '案情摘要', '案情概述', '案情概要', '主要案情', '案件简介', '案情介绍',
         '基本案情及裁判结果', '案情简述', '基本案情及处理结果', '案情及裁判结果', '案情及办理情况'}
FOCUS = {'要旨', '裁判要点', '裁判要旨', '典型意义', '执行要旨', '法律要旨', '入选理由',
         '实务总结', '法律指引', '意义', '创新价值', '指导意义', '主要做法和典型意义', '示范意义',
         '典型意义和启示', '案件意义', '案例意义', '典型意义及启示', '典型意义及做法', '案件启示', '典型价值', '摘要'}
OUTCOME = {'具体内容', '检察机关履职', '志愿者辅助检察履职', '志愿者辅助检察履职情况', '案件办理',
           '起诉状示范文本应用情况', '起诉状、答辩状示范文本应用情况', '裁判结果', '裁判情况', '审判结果', '判决结果', '审理结果', '处理结果', '裁判理由', '判决要旨',
           '处理情况', '执行结果', '办理情况', '诉讼过程', '诉讼过程及裁判结果', '法院裁判', '法院判决',
           '调解过程及结果', '调解方法及结果', '检察机关履职情况', '检察机关履职过程', '检察监督情况',
           '检察机关监督情况', '检察履职情况', '案件办理过程', '检察机关办理情况', '案件办理情况',
           '裁判理由及结果', '裁判要点及理由', '检察监督', '审理情况', '监督情况', '裁判理由和结果',
           '监督情况及结果', '行政机关整改情况', '督促履职情况', '组织监督情况', '监督效果', '复议情况'}
BASIS = {'相关法条', '法律依据', '相关规定', '相关法律规定', '相关法律', '相关法律法规', '民法典条文指引'}
EXTRA = {'关键词', '案号', '案事例', '裁判文书', '专家点评', '争议焦点', '案件焦点', '案件评析', '办案要旨',
         '调查和督促履职', '指导案例', '办案情况', '监督意见', '检察建议', '听证过程', '提级管辖情况', '数据赋能'}
ALL_HEADINGS = FACTS | FOCUS | OUTCOME | BASIS | EXTRA
HEADING = re.compile(r'^[【〔〖\[]([^】〕〗\]]{1,22})[】〕〗\]]\s*[：:]?\s*(.*)$')
PREAMBLE = {'关键词', '法律要旨', '执行要旨', '要旨', '裁判要点', '裁判要旨', '案号', '办案要旨', '争议焦点', '相关法条'}
CITE = re.compile(r'《(?:[^《》\n]{1,95}|[^《》\n]{0,40}《[^《》\n]{1,50}》[^《》\n]{0,55})》'
                  r'(?:\s*第[' + CN + r'千]+条(?:之[' + CN + r']+)?(?:第[' + CN + r']+款)?'
                  r'(?:[、，和及]\s*第[' + CN + r'千]+条(?:之[' + CN + r']+)?)*)')
NO = re.compile(r'^[（(]?(?:检例|检察案例|指导案例)第?\s*[\d一二三四五六七八九十百零]+\s*号[）)]?$')
# Broad themes are useful when a publication does not name a formal cause of action.
THEMES = ('劳动合同纠纷', '劳务合同纠纷', '劳动争议', '确认劳动关系', '工伤保险', '抚养费', '离婚纠纷',
          '机动车交通事故责任纠纷', '交通事故', '房屋租赁合同纠纷', '房屋买卖合同纠纷', '买卖合同纠纷',
          '建设工程施工合同纠纷', '民间借贷', '借款合同纠纷', '物业服务合同纠纷', '保险合同纠纷',
          '消费者权益', '个人信息保护', '网络暴力', '知识产权', '著作权', '商标权', '不正当竞争',
          '专利权', '电信网络诈骗', '拒不支付劳动报酬', '拒不执行判决、裁定', '刑事附带民事公益诉讼',
          '行政公益诉讼', '民事公益诉讼', '公益诉讼', '非法集资', '危险驾驶', '故意伤害', '集资诈骗',
          '诈骗', '受贿', '盗窃', '贪污', '破产重整', '生态环境损害赔偿', '国家赔偿', '未成年人保护')


def compact(s):
    return re.sub(r'[\W_]+', '', unicodedata.normalize('NFKC', s)).lower()


def _heading(line):
    if len(line) > 45:
        return ''
    name = BULLET.sub('', line.replace(' ', '')).strip('【】〖〗[]〔〕：:')
    return name if name in ALL_HEADINGS else ''


def _lines(text):
    raw_lines = text.splitlines()
    for i, line in enumerate(raw_lines):
        # Stop before a trailing press Q&A, related-links footer, or reporter credit.
        if i > 10 and (line in ('相关链接：', '相关链接') or line.startswith('文稿统筹：')):
            break
        line = re.sub(r'^【(案例[一二三四五六七八九十0-9]+)】', r'\1：', line)
        if line.startswith(('责任编辑：', '编辑：', '来源：', '[责任编辑', '【责任编辑', '打印本页')):
            continue
        line = re.sub(r'^[一二三四五六七八九十](?:[、.．]| +)(?=典型意义|基本案情|裁判结果|案情介绍)', '', line)
        m = re.match(r'^(关键词|基本案情|案情简介|案情介绍|裁判要点|相关法条|典型意义|裁判结果|裁判理由|行政机关整改情况|督促履职情况)\s*[:：]\s*(.+)$', line)
        if m:
            yield m[1]
            yield m[2]
            continue
        mark = HEADING.fullmatch(line)
        if mark and mark[1].replace(' ', '') in ALL_HEADINGS and mark[2]:
            yield '【' + mark[1] + '】'
            yield mark[2]
        else:
            yield line


def _title(lines, stop):
    """Find a short title immediately before the first labeled section. Skip doubtful boundaries."""
    if not stop:
        return None
    start = stop - 1
    seq = ''
    if NO.fullmatch(lines[start]) and start:
        seq, start = lines[start].strip('（）()').replace(' ', ''), start - 1
    if start and re.fullmatch(r'[（(](?:\d{4}[）)].{0,30}号|(?:志愿者党派：.*|.*人民检察院)[）)])', lines[start]):
        start -= 1
    elif start and lines[start].startswith(('（天津）', '（北京）', '（上海）')):
        start -= 1
    # Docket lines may appear between the title and the facts.
    while start and re.match(r'^(?:一审|二审|再审|终审|申请再审|案号|参与单位|审理法院|裁判日期|裁判时间)[：:]', lines[start]):
        start -= 1
    if start and lines[start].startswith('【') and lines[start].endswith('】') and LABEL.match(lines[start-1]):
        start -= 1
    # Explanatory subheads can be whole sentences. Keep them in the source, not the title.
    if start and lines[start].startswith(('——', '—')) and lines[start].endswith('。'):
        start -= 1
    lower = max(-1, start - 5)
    for i in range(start, lower, -1):
        line = lines[i]
        if len(line) > 165 or line.endswith(('。', '；', '：')) or _heading(line):
            break
        if LABEL.match(line):
            if (i < start and LABEL.sub('', line) and line.endswith(('案', '案件'))
                    and not lines[i+1].startswith(('——', '—'))
                    and not re.match(r'^案例[' + CN + r']{1,4}[：:]', line)):
                break
            start = i
            break
        if i and line.startswith(('——', '—', '--')):
            start = i-1
    # A caption can be wrapped over two lines. Join only with a matching contents entry.
    if start and not LABEL.match(lines[start]) and lines[start].endswith('案'):
        joined = lines[start-1] + lines[start]
        if len(joined) <= 170 and any(LABEL.sub('', x) == joined for x in lines[:min(100, start-1)]):
            start -= 1
    parts = lines[start:stop - (1 if seq else 0)]
    if len(parts) > 1 and parts[-1].startswith(('——', '—')) and parts[-1].endswith('。'):
        parts = parts[:-1]
    parts = [s for s in parts if not re.match(r'^(?:一审|二审|再审|终审|申请再审|参与单位|案号|审理法院|裁判日期|裁判时间)[：:]', s)]
    if len(parts) > 1 and parts[1].startswith('【') and parts[1].endswith('】'):
        parts = parts[:1]
    if not parts:
        return None
    first_part = LABEL.sub('', parts[0]).strip(' ：:、.．')
    rest_parts = parts[1:]
    if rest_parts and first_part.endswith('案') and not rest_parts[0].startswith(('——', '—', '（', '(')):
        title = first_part + '——' + ''.join(rest_parts).strip(' ：:、.．')
    else:
        title = ''.join([first_part] + rest_parts).strip(' ：:、.．')
    title = re.sub(r'^(?:案例|案件)[一二三四五六七八九十0-9]+[：:\s]*', '', title)
    title = re.sub(r'^[（(]入库编号[：:].*?[）)]\s*', '', title)
    if title.startswith('《') and re.search(r'第[0-9一二三四五六七八九十百千、]+条', title):
        return None
    if re.search(r'【案例|案例[一二三四五六七八九十0-9]+[：:]|^\s*(?:新闻|记者|编者按)|\ufffd', title):
        return None
    if not 5 <= len(title) <= 170 or '。' in title or '；' in title or title.startswith(
            ('——', '—', '【', '发布时间', '目 录', '目录', '被执行人：', '申请执行人：', '相关链接', '一是', '二是', '本案中')):
        return None
    # A caption followed by an unnumbered docket or summary belongs to this case,
    # not to the preceding case's final section.
    if (start and not LABEL.match(lines[start]) and LABEL.match(lines[start-1])
            and lines[start-1].endswith('案') and not lines[start-1].endswith('案件')
            and (title.endswith(('〕', ']')) or not title.endswith(('案', '件', '】'))
                 or (title.endswith('案件') and '，' in title))):
        caption = LABEL.sub('', lines[start-1]).strip()
        if len(caption) >= 5 and '。' not in caption and len(caption) <= 170:
            start -= 1
            title = caption
    if seq:
        title = seq + '：' + title
    return start, title


def _parts(lines, labels):
    starts = []
    for i, mark in enumerate(labels):
        if mark not in FACTS:
            continue
        first = i
        for j in range(i-1, max(-1, i-14), -1):
            if not labels[j]:
                continue
            if labels[j] not in PREAMBLE:
                break
            if labels[j] in {'要旨', '裁判要点', '裁判要旨', '相关法条', '案号'} and first != i:
                break
            if labels[j] in {'相关法条', '案号'} and i-j > 3:
                break
            first = j
            if labels[j] == '关键词':
                break
        for j in range(i-1, max(-1, i-22), -1):
            if labels[j] in FACTS or labels[j] in {'典型意义', '指导意义'}:
                break
            if labels[j] == '关键词':
                first = j
                break
        pair = _title(lines, first)
        if not pair and first == i:
            # Older releases sometimes put an explanation before the facts.
            previous = next((j for j in range(i-1, max(-1, i-14), -1) if labels[j]), None)
            if previous and labels[previous] in {'入选理由', '典型意义', '摘要'}:
                pair = _title(lines, previous)
                if pair:
                    first = previous
        if not pair and first == i:
            for j in range(i-1, max(-1, i-5), -1):
                if lines[j].startswith('弘扬的价值：') and j:
                    first, pair = j, _title(lines, j)
                    break
        if not pair and first < i and labels[first] != '关键词':
            first, pair = i, _title(lines, i)
        if pair:
            starts.append((pair[0], first, i, pair[1]))
        else:
            starts.append((None, None, i, ''))
    for pos, (start, first, i, name) in enumerate(starts):
        end = starts[pos+1][0] if pos+1 < len(starts) else len(lines)
        if start is None or end is None or end <= i or not name:
            continue
        while end > i+1 and (LABEL.fullmatch(lines[end-1]) or
                           re.fullmatch(r'[一二三四五六七八九十]+、.{1,20}案件', lines[end-1]) or
                           re.match(r'^案例[' + CN + r']{1,4}[：:]', lines[end-1])):
            end -= 1
        sections = {}
        at = [j for j in range(first, end) if labels[j]] + [end]
        for a, b in zip(at, at[1:]):
            sections.setdefault(labels[a], '\n'.join(lines[a+1:b]).strip())
        yield name, '\n'.join(lines[start:end]), sections


def _first(sections, fields):
    return next((v for k, v in sections.items() if k in fields and v), '')


def theme(title, keywords, batch):
    for word in THEMES:
        if word in title:
            return word
    if keywords:
        tag = re.split(r'[,，\s；;]', keywords)[0]
        if 3 <= len(tag) <= 24 and not tag.endswith('。'):
            return tag
    topic = re.sub(r'^.*?发布(?:了)?|[（(].*?[)）]', '', batch.replace('\n', ''))
    topic = re.sub(r'^(?:最高人民法院|最高人民检察院|人民法院|检察机关|最高法|最高检|关于|依法|全国|第一批|第二批|第三批)+', '', topic)
    topic = re.sub(r'(?:典型案例|指导性案例|典型事例|参考案例).*$', '', topic).strip('《》“” ')
    return topic[:55] if 3 <= len(topic) <= 55 else '综合案例'


GROUPED_CASE = re.compile(r'^案例[' + CN + r']{1,4}[：:]\s*(.{4,125}?案)(?:[。．](.*))?$')
GROUP_TITLE = re.compile(r'^(?:[一二三四五六七八九十]+、|（[一二三四五六七八九十]+）)')


def _grouped_parts(lines):
    """Some SPP notices share a legal summary across several clearly labelled cases."""
    if not any(_heading(s) == '法律要旨' for s in lines) or any(_heading(s) in FACTS for s in lines):
        return
    summary = ''
    for i, line in enumerate(lines):
        if _heading(line) == '法律要旨':
            summary = ''
            j = i + 1
            while j < len(lines) and not LABEL.match(lines[j]) and not _heading(lines[j]):
                j += 1
            if j < len(lines) and GROUPED_CASE.fullmatch(lines[j]):
                summary = '\n'.join(lines[i+1:j])
            continue
        if GROUP_TITLE.match(line) and len(line) <= 70 and '。' not in line:
            summary = ''
        case = GROUPED_CASE.fullmatch(line)
        if not case or not summary or len(summary) > 5000:
            continue
        end = i + 1
        while end < len(lines):
            s = lines[end]
            if _heading(s) == '法律要旨' or re.match(r'^案例[' + CN + ']', s):
                break
            if GROUP_TITLE.match(s) and len(s) <= 70 and '。' not in s:
                break
            end += 1
        full = '\n'.join(lines[i:end])
        facts = '\n'.join([case[2] or ''] + lines[i+1:end]).strip()
        if '【' in facts or not facts.endswith(('。', '。”', '！')):
            continue
        yield case[1], full, {'基本案情': facts, '法律要旨': '本组法律要旨（同组案例共用）\n' + summary}


def _strip_qa_tail(lines):
    """Trim trailing press Q&A blocks and their short preceding headline lines."""
    for i, line in enumerate(lines):
        if i > 10 and re.search(r'答记者问\s*$', line) and (
                line.startswith(('——', '—', '最高')) or '负责人就' in line):
            end = i
            while end > 0 and len(lines[end - 1]) <= 45 and not _heading(lines[end - 1]) and not lines[end - 1].endswith(('。', '”', '！')):
                end -= 1
            return lines[:end]
    return lines


def parse_batch(page, url, batch, date, feed):
    if feed == 'court' and ('指导性案例' in batch or '指导案例' in batch):
        return []
    if feed == 'spp' and '批指导性案例' in batch:
        feed = 'procuratorial'
    url = url.replace('www.spp.gov.cn//', 'www.spp.gov.cn/')
    cases = []
    lines = _strip_qa_tail(list(_lines(body_text(page))))
    labels = [_heading(line) for line in lines]
    # Some batches print both a synopsis and a facts section for the same case.
    headings = [i for i, label in enumerate(labels) if label]
    for prev, nxt in zip(headings, headings[1:]):
        if labels[prev] == '案例摘要' and labels[nxt] == '基本案情':
            labels[prev] = '要旨'
    if feed == 'spp' and any(s.startswith('【技术应用】') for s in lines):
        parts = _technical_case_parts(lines)
    else:
        parts = list(_parts(lines, labels))
    if not parts and feed == 'spp' and not any(label in FACTS for label in labels):
        parts = (list(_significance_parts(lines)) or list(_grouped_parts(lines))
                 or list(narrative_parts(lines)) or list(numbered_prose(lines))
                 or _inline_case_parts(lines) or _paired_supervision_parts(lines)
                 or _numbered_judgment_parts(lines))
    elif not parts and feed == 'court' and not any(label in FACTS for label in labels):
        parts = list(_directory_paired_parts(lines))
    for name, full, sections in parts:
        facts = _first(sections, FACTS)
        focus = _first(sections, FOCUS)
        outcome = _first(sections, OUTCOME)
        tags = sections.get('关键词', '')
        if re.search(r'(?m)^案例[一二三四五六七八九十0-9]+(?:[：: ]|$)', full.partition('\n')[2]):
            continue
        if any(full.count(label) > 1 for label in ('【典型意义】', '【关键词】', '【基本案情】')):
            continue
        # A few numbered SPP bulletins give both the facts and the exact sentencing
        # decision in two short sentences. Do not relax the general threshold for excerpts.
        brief_sentence = (feed == 'spp' and re.match(r'^\d{1,2}[.．、]', full)
                          and len(facts) >= 80 and facts.endswith(outcome)
                          and re.fullmatch(r'法院以[^。]{1,40}罪判处[^。]{3,70}。', outcome))
        if '\ufffd' in full or len(facts) < 35 or len(full) < (115 if brief_sentence else 130) or not (focus or outcome):
            continue
        if len(full) > 24000 or any(len(s.encode()) > 63000 for s in (facts, focus, outcome)):
            continue
        if '发布时间：' in full or '版权所有' in full or '责任编辑' in full:
            continue
        basis = _first(sections, BASIS)
        if not basis:
            basis = '\n'.join(dict.fromkeys(CITE.findall(full)[:16]))
        key = hashlib.sha256(compact(facts)[:140].encode()).hexdigest()[:32]
        publisher = '最高法' if feed == 'court' else '最高检'
        kind = '指导性案例' if feed == 'procuratorial' else '典型案例'
        if feed == 'procuratorial' and '检例第' not in name:
            continue
        topic = theme(name, tags, batch)
        tags = ','.join(re.split(r'[\s,，；;]+', tags))[:100]
        keywords = ','.join(x for x in (publisher + kind, topic, tags, re.sub(r'\s+', '', batch)) if x)
        cases.append(dict(cause_name=topic, court_name='', case_year=date[:4],
                          judgment_result=outcome, keywords=keywords[:255], abstract=name+'\n'+facts,
                          focus_points=focus, judgment_basis=basis[:6000], full_text=full,
                          source=url+'#'+('procuratorial-' if feed == 'procuratorial' else 'case-')+key))
    return cases


EXCLUDED_GUIDANCE = {9, 20, 123, 136, 139, 204}


def retired_cases(page):
    text = body_text(page)
    found = set()
    for m in re.finditer(r'((?:\d+\s*号\s*[、，和及, ]*\s*)+)(?:指导性案例|指导案例)不再参照', text):
        found.update(int(i) for i in re.findall(r'\d+', m[1]))
    return found


def parse_guidance(page, url, title, date, excluded=EXCLUDED_GUIDANCE):
    """A guidance case and an illustrative case are distinct document types."""
    name = re.sub(r'\s+', '', title)
    match = re.match(r'指导性?案例(\d+)号', name)
    if not match or int(match[1]) in excluded:
        return []
    n = int(match[1])
    raw = body_text(page)
    if not re.search(r'指导性?案例\s*' + str(n) + '号', raw[:210]):
        return []
    # Normalize section headings only. Retain the publisher's original text.
    mediation = all(re.search(r'(?m)^【?' + heading + r'】?[：: ]*$', raw)
                    for heading in ('调解指引', '调解经过', '调解结果'))
    s = raw
    if mediation:
        for heading, key in [('调解指引', '裁判要点'), ('调解经过', '裁判理由'), ('调解结果', '裁判结果')]:
            s = re.sub(r'(?m)^【?' + heading + r'】?[：: ]*$', key, s)
    s = s.replace('执行实施要点', '裁判要点').replace('执行结果', '裁判结果')
    s = s.replace('执行理由', '裁判理由').replace('关 键 词', '关键词').replace('相关法 条', '相关法条')
    s = re.sub(r'(?m)^(裁判要点|裁判结果|基本案情|相关法条|裁判理由|关键词)[：: ]*', r'【\1】', s)
    parts = re.split(r'【(裁判要点|裁判结果|基本案情|相关法条|裁判理由|关键词)】', s)
    sections = {a:b.strip() for a,b in zip(parts[1::2], parts[2::2])}
    if len(sections) != 6 or not all(sections.values()) or max(len(v.encode()) for v in sections.values())>61000:
        return []
    tags = re.sub(r'\s*[/／]+\s*|\s+', ',', sections['关键词']).strip('：: ,')
    keys = f'指导案例{n}号,指导性案例{n}号,' + ('调解指引,' if mediation else '') + tags
    return [dict(cause_name=theme(name, tags.replace(',', ' '), '指导性案例'), court_name='',
                 case_year=date[:4], judgment_result=sections['裁判结果'], keywords=keys[:255],
                 abstract=name+'\n'+sections['基本案情'], focus_points=sections['裁判要点'],
                 judgment_basis=sections['相关法条'], full_text=raw, source=url)]


def identity(case):
    if case['source'].startswith(COURT+'/shenpan/'):
        match = re.search(r'指导性?案例(\d+)号', case['keywords'])
        if match:
            return 'guide-' + match[1]
    facts = case['abstract'].partition('\n')[2]
    return 'case-' + hashlib.sha256(compact(facts)[:140].encode()).hexdigest()[:32]


def narrative_parts(lines):
    """Require a matching directory entry and an unambiguous numbered heading."""
    starts = [i for i, s in enumerate(lines) if re.fullmatch(r'案例[一二三四五六七八九十0-9]+', s)]
    if len(starts) < 2 or '目录' not in lines[:starts[0]]:
        return
    directory = lines[lines.index('目录')+1:starts[0]]
    for i, end in zip(starts, starts[1:] + [len(lines)]):
        if end - i < 4:
            continue
        name = lines[i+1]
        if not name.endswith('案') or len(name) > 90 or not any(
                re.sub(r'^(?:案例)?[一二三四五六七八九十0-9]+[、：:.]\s*', '', s) == name for s in directory):
            continue
        paragraphs = lines[i+2:end]
        if not all(len(s) >= 30 and s.endswith(('。','。”')) and not _heading(s) for s in paragraphs):
            continue
        yield name, '\n'.join(lines[i:end]), {'基本案情': '\n'.join(paragraphs[:-1]),
                                            '要旨': '原文末段摘录：' + paragraphs[-1]}


def _paired_supervision_parts(lines):
    """A counted SPP roundup has one title and one fact paragraph per supervision case."""
    if not lines:
        return []
    count = re.search(r'(?:刊发|发布)(\d{1,2})起[^。]{0,25}侦查监督典型案例', lines[0])
    if not count or int(count[1]) < 2 or len(lines) != 1 + 2 * int(count[1]):
        return []
    results = []
    for name, body in zip(lines[1::2], lines[2::2]):
        if (not re.fullmatch(r'[^。！？：；]{2,72}案', name) or not 130 <= len(body) <= 4000
                or not body.endswith('。') or body.count('。') < 2
                or not re.search(r'逮捕|批捕|判决|起诉|撤案|无罪|释放', body)):
            return []
        # An investigation can still be ongoing. Never label the last sentence as a final verdict.
        progress = ''.join(re.split(r'(?<=。)', body.rstrip('。'))[-2:]) + '。'
        results.append((name, name + '\n' + body, {'基本案情': body, '摘要': '发布时的办理进展（原文节选）\n' + progress}))
    return results if len({row[0] for row in results}) == len(results) else []


def _numbered_judgment_parts(lines):
    """Require consecutive standalone titles, narrative facts and an explicit sentence for every case."""
    starts = [(i, int(m[1]), m[2]) for i, line in enumerate(lines)
              if (m := re.fullmatch(r'([1-9]\d?)\s*[.．、]\s*([^。！？；：]{3,98}案)', line))]
    if len(starts) < 2 or len({name for _, _, name in starts}) != len(starts):
        return []
    results = []
    for pos, (start, n, name) in enumerate(starts):
        end = starts[pos + 1][0] if pos + 1 < len(starts) else len(lines)
        body = lines[start + 1:end]
        if (n != pos + 1 or len(body) < 2 or any(not s.endswith(('。', '。”'))
                or re.match(r'^(?:\d+[.、．]|记者[：:]|答[：:]|【)', s) for s in body)
                or not re.search(r'判处|判决|宣告无罪', body[-1])):
            return []
        facts = '\n'.join(body[:-1])
        if len(facts) < 80 or len(body[-1]) < 12:
            return []
        results.append((name, '\n'.join(lines[start:end]), {'基本案情': facts, '裁判结果': body[-1]}))
    return results


def _technical_case_parts(lines):
    """Keep case-specific applications, excluding shared technical guidance and follow-up interviews."""
    starts = [(i, m[1], m[2]) for i, line in enumerate(lines)
              if (m := re.fullmatch(r'案例([一二三四五六七八九十])[：:]\s*(.{6,128})', line))]
    if len(starts) < 2 or len({name for _, _, name in starts}) != len(starts):
        return []
    count = re.search(r'(\d+)个典型案例', ''.join(lines[:starts[0][0]]))
    if not count or int(count[1]) != len(starts):
        return []
    results = []
    for pos, (start, n, name) in enumerate(starts):
        end = starts[pos + 1][0] if pos + 1 < len(starts) else len(lines)
        end = next((j for j in range(start + 1, end - 1) if GROUP_TITLE.match(lines[j])
                    and lines[j + 1].startswith('【技术要领】')), end)
        block = lines[start:end]
        tech = [i for i, s in enumerate(block) if s.startswith('【技术应用】')]
        if ('一二三四五六七八九十'.index(n) != pos or len(tech) != 1 or tech[0] < 3
                or block[1] != '【案件情况】' or not block[-1].endswith(('。', '。”'))
                or any('【技术要领】' in s or '答记者问' in s for s in block)):
            return []
        facts, application = '\n'.join(block[2:tech[0]]), '\n'.join(block[tech[0]:])
        if len(facts) < 80 or len(application) < 45 or not re.search(r'逮捕|起诉|提起公诉|判处|判决|救助决定', facts):
            return []
        results.append((name, '\n'.join(block), {'案件情况': facts, '摘要': application}))
    return results


def _significance_parts(lines):
    """SPP bulletins structured as 案例一：标题 -> 案情段落 -> 【典型意义】 -> 意义段落."""
    starts = [(i, m[1].strip(' 。．')) for i, line in enumerate(lines)
              if (m := re.fullmatch(r'案例[' + CN + r']{1,4}[：:]\s*(.{5,125}?案)', line))]
    if len(starts) < 2 or not any(_heading(s) == '典型意义' for s in lines):
        return
    shared = ''
    for i, line in enumerate(lines[:starts[0][0]]):
        if _heading(line) == '法律要旨' and i + 1 < starts[0][0]:
            shared = '\n'.join(lines[i+1:starts[0][0]]).strip()
            break
    for pos, (start, name) in enumerate(starts):
        end = starts[pos + 1][0] if pos + 1 < len(starts) else len(lines)
        sig_at = next((j for j in range(start + 1, end) if _heading(lines[j]) == '典型意义'), None)
        if not sig_at or sig_at <= start + 1 or sig_at + 1 >= end:
            continue
        facts = '\n'.join(lines[start + 1:sig_at]).strip()
        focus = '\n'.join(lines[sig_at + 1:end]).strip()
        if not facts or not focus:
            continue
        sections = {'基本案情': facts, '典型意义': focus}
        if shared:
            sections['法律要旨'] = '本组法律要旨（同组案例共用）\n' + shared
        yield name, '\n'.join(lines[start:end]), sections


OUTCOME_HINT = re.compile(r'(?:判处|判决|裁定|抗诉|检察建议|不批准逮捕|不起诉|监督|调解|执行|移送|立[案侦]|批准逮捕|纠正)')


def _inline_case_parts(lines):
    """Numbered SPP case bulletins formatted as 1.标题案。正文 or 1.标题案。\\n正文."""
    results = []
    for i, line in enumerate(lines):
        m = re.match(r'^(\d{1,2})\s*[.．、]\s*(.{4,95}?案)[。．](.*)$', line)
        used_next = False
        if m:
            name, inline = m[2].strip(), m[3].strip()
            body = inline
            if not body and i + 1 < len(lines) and len(lines[i + 1]) >= 80 and not re.match(r'^\d{1,2}[.．、]', lines[i + 1]):
                body = lines[i + 1].strip()
                used_next = True
        elif (i > 0 and re.fullmatch(r'[一二三四五六七八九十]+、.{2,20}案例', lines[i - 1])
              and (um := re.match(r'^(.{4,65}?案)[。．](.+)$', line))):
            # Single-case section immediately under a numbered category heading (e.g. 三、虚假仲裁监督案例).
            name, body = um[1].strip(), um[2].strip()
        else:
            continue
        if len(body) < 80 or not body.endswith(('。', '。”', '！')) or not OUTCOME_HINT.search(body):
            continue
        full = '\n'.join(lines[i:i + (2 if used_next else 1)])
        sentences = [s for s in re.split(r'(?<=。)', body) if s]
        if len(sentences) < 2:
            continue
        results.append((name, full, {'基本案情': body, '办理情况': sentences[-1]}))
    if len(results) < 3 or len({name for name, _, _ in results}) != len(results):
        return []
    return results


COURT_OUTCOME_HINT = re.compile(r'(?:判处|判决|裁定|责令|驳回|准许|禁令|保全|构成|侵犯|不予支持|予以支持|赔偿)')


def _directory_paired_parts(lines):
    """Court bulletins with a 目 录 followed by paired heading + single body paragraph ending in 案."""
    dir_line = next((i for i, s in enumerate(lines[:5]) if re.fullmatch(r'目\s*录', s)), None)
    if dir_line is None:
        return []
    starts = [(i, m[1].strip()) for i, s in enumerate(lines[dir_line + 1:], dir_line + 1)
              if (m := re.fullmatch(r'[一二三四五六七八九十]+、(.{5,110}?案)', s))]
    if len(starts) < 2:
        return []
    directory = [re.sub(r'^\d+[.．、]\s*', '', s).strip() for s in lines[dir_line + 1:starts[0][0]]]
    results = []
    for pos, (start, name) in enumerate(starts):
        end = starts[pos + 1][0] if pos + 1 < len(starts) else len(lines)
        if name not in directory or end != start + 2:
            return []
        body = lines[start + 1].strip()
        if len(body) < 80 or not body.endswith(('。', '。”')) or not COURT_OUTCOME_HINT.search(body):
            return []
        sentences = [s for s in re.split(r'(?<=。)', body) if s]
        if len(sentences) < 2:
            return []
        results.append((name, '\n'.join(lines[start:end]), {'基本案情': body, '裁判理由': body}))
    return results


def numbered_prose(lines):
    """Older SPP bulletins have a heading followed by uninterrupted paragraphs."""
    starts = [(i, m[1]) for i, text in enumerate(lines)
              if (m := re.fullmatch(r'案例[一二三四五六七八九十0-9]+[：:](.{4,110})', text))]
    if len(starts) < 2 or len(set(name for _, name in starts)) != len(starts):
        return
    for pos, (start, name) in enumerate(starts):
        end = starts[pos + 1][0] if pos + 1 < len(starts) else len(lines)
        body = lines[start+1:end]
        if len(body) < 2 or not all(s.endswith(('。', '。”')) and len(s) >= 12
                                    and not s.startswith(('案例', '问：', '答：', '【')) for s in body):
            continue
        yield name, '\n'.join(lines[start:end]), {'基本案情': '\n'.join(body[:-1]),
                                               '要旨': '原文末段摘录：' + body[-1]}
