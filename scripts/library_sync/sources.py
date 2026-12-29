"""Public sources only. No browser cookies, credentials or arbitrary URLs from the database."""
import json
import re
import time
import urllib.error
import urllib.request
import zipfile
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
from xml.etree.ElementTree import ParseError

from . import cases, laws, links

LISTS = {
    'guidance': cases.COURT + '/shenpan/gengduo/77.html',
    'court': cases.COURT + '/zixun/gengduo/104.html',
    'procuratorial': cases.SPP + '/spp/jczdal/index.shtml',
    'spp': cases.SPP + '/spp/zgjdxal/index.shtml',
    'notices': cases.COURT + '/fabu/gengduo/17.html',
    **links.LISTS,
    'rules': laws.RULES,
    'treaties': laws.TREATIES,
}
FEEDS = tuple(LISTS) + tuple(laws.CODES)
HOSTS = {'www.court.gov.cn', 'www.spp.gov.cn', 'flk.npc.gov.cn', 'flkoss.obs-bj2.cucloud.cn',
         'www.cac.gov.cn', 'treaty.mfa.gov.cn', 'www.jsfy.gov.cn', 'ipc.court.gov.cn'}
MAX_DETAILS = 8
MAX_PAGES = 4


class Unavailable(Exception):
    """Retry later without checkpointing this URL or discarding other successful items."""


def allowed(url):
    parts = urlsplit(url)
    if parts.scheme != 'https' or parts.netloc not in HOSTS or parts.fragment:
        raise Unavailable('非指定来源')


class Redirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        allowed(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class Client:
    def __init__(self, heartbeat=lambda: None):
        self.opener = urllib.request.build_opener(Redirects())
        self.next_request = {}
        self.heartbeat = heartbeat

    def read(self, url, payload=None, limit=5_000_000):
        for attempt in range(3):
            try:
                return self._read_once(url, payload, limit)
            except Unavailable as exc:
                cause = exc.__cause__
                if isinstance(cause, urllib.error.HTTPError):
                    transient = cause.code in (502, 503, 504) and not cause.headers.get('Retry-After')
                else:
                    transient = isinstance(cause, (TimeoutError, ConnectionError, urllib.error.URLError))
                if payload is not None or not transient or attempt == 2:
                    raise
                time.sleep(2 ** (attempt + 1))

    def _read_once(self, url, payload, limit):
        allowed(url)
        host = urlsplit(url).hostname
        self.heartbeat()
        time.sleep(max(0.0, self.next_request.get(host, 0) - time.monotonic()))
        data = None if payload is None else json.dumps(payload).encode('utf-8')
        headers = {'User-Agent': 'Fazhitong-Library/1.0 (public legal materials)'}
        if data:
            headers['Content-Type'] = 'application/json'
        req = urllib.request.Request(url, data=data, headers=headers)
        try:
            with self.opener.open(req, timeout=16) as response:
                allowed(response.url)
                if response.status != 200:
                    raise Unavailable('来源暂不可用')
                content = response.read(limit + 1)
        except (OSError, urllib.error.URLError, ValueError) as exc:
            raise Unavailable('来源连接失败') from exc
        finally:
            self.next_request[host] = time.monotonic() + (1.5 if host == 'flk.npc.gov.cn' else 0.9)
        if not content or len(content) > limit:
            raise Unavailable('响应为空或过大')
        return content

    def text(self, url):
        try:
            page = self.read(url).decode('utf-8-sig')
        except UnicodeError as exc:
            raise Unavailable('网页编码异常') from exc
        if (len(page) < 500 or 'Please enable JavaScript' in page[:1800]
                or re.search(r'<title>\s*(?:验证|安全验证|访问受限|页面不存在|访问异常)', page)):
            raise Unavailable('来源返回异常页面')
        return page

    def api(self, path, payload=None):
        try:
            obj = json.loads(self.read(laws.API + path, payload))
        except (ValueError, UnicodeError) as exc:
            raise Unavailable('未取得有效目录或数据') from exc
        if not isinstance(obj, dict) or obj.get('code') != 200:
            raise Unavailable('来源接口暂不可用')
        return obj


@dataclass
class Changes:
    cases: list = field(default_factory=list)
    laws: list = field(default_factory=list)
    items: dict = field(default_factory=dict)
    states: list = field(default_factory=list)
    checked: int = 0
    failed: int = 0
    more: bool = False
    resume_page: int = 1

    def pages(self):
        # Recheck the previous page across insertions/deletions. Scan at most MAX_PAGES
        # per cycle. A broken connection leaves the current page available for retry.
        start = max(1, self.resume_page - 1)
        for page in range(start, start + MAX_PAGES):
            self.resume_page = max(self.resume_page, page)
            yield page
        self.resume_page += 1
        self.more = True

    def mark(self, feed, url, title, state='ok'):
        allowed(url)
        self.items[url] = dict(feed=feed, source_url=url, title=title[:255], state=state)


def page_url(feed, n):
    base = LISTS[feed]
    if n == 1:
        return base
    if feed in links.LISTS:
        return base + f'?page={n}' + ('&per-page=10' if feed == 'jiangsu' else '')
    if feed == 'treaties':
        return base + '?nPageIndex_=' + str(n)
    stem, suffix = base.rsplit('.', 1)
    return f'{stem}_{n}.{suffix}'


CASE_FEEDS = ('court', 'guidance', 'spp', 'procuratorial')


def last_page(feed, html):
    if feed in ('court', 'guidance'):
        stem = re.escape(urlsplit(LISTS[feed]).path[:-5])
        match = re.search(stem + r'_(\d+)\.html["\x27][^>]*>\s*尾页', html)
    else:
        match = re.search(r"createPageHTML\(\s*['\"]page_div['\"]\s*,\s*(\d+)", html)
    if match and 0 < int(match[1]) <= 10000:
        return int(match[1])
    return None


def headlines(client, feed, known, pending=(), changes=None):
    changes = changes or Changes()
    resume = changes.resume_page
    done = set()
    deep = feed in CASE_FEEDS
    end = None
    # Revisit the first page even when processing a much older gap.
    for page in (law_pages(changes) if deep else changes.pages()):
        if end and page > end:
            changes.resume_page = 1
            break
        html = client.text(page_url(feed, page))
        if deep and page == 1:
            end = last_page(feed, html)
        if feed in links.LISTS:
            rows = list(links.directory(html, feed))
        elif feed == 'rules':
            rows = list(laws.rule_list(html))
        elif feed == 'treaties':
            rows = list(laws.treaty_list(html))
        else:
            rows = list(cases.announcements(html, feed))
        if not rows:
            raise Unavailable('未识别到发布目录')
        overlap = 0
        for url, title, issued in rows:
            if url in done:
                continue
            done.add(url)
            if url in known:
                overlap += int(done.issuperset(pending))
                continue
            if feed == 'notices' and not re.search(r'指导性?案例.*不再参照', title):
                continue
            if feed == 'guidance' and not re.match(r'指导性?案例\s*\d+\s*号', title):
                continue
            if feed == 'court' and re.search(r'批指导性?案例', title):
                continue
            if issued:
                laws.iso(issued)
            # A partial import can leave a known prefix. Only a known tail
            # confirms that we have reached the previous collection.
            overlap = 0
            yield url, title, issued
        # After a long outage a page of already imported releases can hide unfinished work.
        if end:
            if page >= end:
                changes.resume_page = 1
                break
            continue
        if ((page >= resume and overlap >= 3) or feed in ('rules', 'notices')
                or len(rows) < links.PAGE_SIZE.get(feed, 10)):
            changes.resume_page = 1
            break


def collect_pages(client, feed, known, changes, guidance, pending=()):
    seen = set()
    for i, (url, title, issued) in enumerate(headlines(client, feed, known, pending, changes)):
        if feed in links.LISTS:
            changes.mark(feed, url, title, 'listed')
            changes.items[url]['published_on'] = issued
            continue
        if i >= MAX_DETAILS:
            changes.more = True
            changes.mark(feed, url, title, 'pending')
            break
        page = client.text(url)
        try:
            if feed in ('rules', 'treaties'):
                parser = laws.parse_rule if feed == 'rules' else laws.parse_treaty
                changes.laws.append(parser(page, url, title, issued))
            elif feed == 'notices':
                numbers = cases.retired_cases(page)
                if not numbers:
                    raise ValueError('未识别停用编号')
                text = cases.body_text(page)
                match = re.search(r'自(\d{4}年\d{1,2}月\d{1,2}日)起施行', text)
                if match and laws.ymd(match[1]) > datetime.now(timezone(timedelta(hours=8))).date().isoformat():
                    continue
                for n in numbers:
                    if n in guidance:
                        changes.states.append(dict(feed='guidance', source_url=guidance[n],
                                                   title=f'指导案例{n}号', state='retired'))
            else:
                if not cases.body_text(page):
                    if feed == 'spp' and re.search(r'<title>\s*中华人民共和国最高人民检察院\s*</title>', page):
                        raise ValueError('链接回到首页，待复核')
                    raise Unavailable('未获取案例正文')
                if feed == 'guidance':
                    rows = cases.parse_guidance(page, url, title, issued)
                else:
                    rows = cases.parse_batch(page, url, title, issued, feed)
                if not rows:
                    raise ValueError('无可明确拆分的案例')
                for row in rows:
                    key = cases.identity(row)
                    if key not in seen:
                        changes.cases.append(row)
                        seen.add(key)
            changes.mark(feed, url, title)
        except (ValueError, KeyError, IndexError):
            changes.mark(feed, url, title, 'review')


def law_pages(changes):
    # Always check new releases first. Revisit a boundary page when resuming.
    start = max(2, changes.resume_page - 1)
    yield 1
    for page in range(start, start + MAX_PAGES - 1):
        changes.resume_page = page
        yield page
    changes.resume_page += 1
    # A scan through already known pages can wait until the next regular check.
    changes.more = bool(changes.items)


def catalog_rows(client, feed, known, pending=(), changes=None):
    changes = changes or Changes()
    seen = set()
    for n in law_pages(changes):
        data = client.api('search/list', laws.query(feed, n))
        rows = data.get('rows')
        if (n > 1 and rows == [] and isinstance(data.get('total'), int)
                and (n - 1) * 100 >= data['total']):
            changes.resume_page = 1
            break
        if not rows or not isinstance(rows, list) or not isinstance(data.get('total'), int):
            raise Unavailable('未取得有效法规目录')
        for row in rows:
            key = row.get('bbbs')
            if (not key or not laws.ID.fullmatch(key) or not row.get('title') or row.get('sxx') not in (3, 4)
                    or row.get('flxz') not in laws.KINDS):
                raise Unavailable('法规目录结构改变')
            url = laws.DETAIL + key
            if url in seen:
                continue
            seen.add(url)
            if url in known:
                continue
            yield row, url
        if n * 100 >= data['total']:
            changes.resume_page = 1
            break


def collect_laws(client, feed, known, changes, pending=()):
    # Bound requests to the publisher. Every release has its own permanent official identifier.
    for i, (row, url) in enumerate(catalog_rows(client, feed, known, pending, changes)):
        if i >= MAX_DETAILS:
            changes.more = True
            changes.mark(feed, url, row['title'], 'pending')
            break
        key, title = row['bbbs'], row['title']
        detail = client.api('search/flfgDetails?bbbs=' + key).get('data')
        if not isinstance(detail, dict) or detail.get('bbbs') != key:
            raise Unavailable('无法核实法规版本')
        if not (detail.get('ossFile') or {}).get('ossWordPath'):
            changes.mark(feed, url, title, 'review')
            continue
        link = client.api('download/pc?format=docx&bbbs=' + key + '&fileId=').get('data')
        path = (link or {}).get('url')
        if not path or urlsplit(path).netloc != 'flkoss.obs-bj2.cucloud.cn':
            raise Unavailable('未取得官方文档地址')
        docx = client.read(path, limit=16_000_000)
        if docx.startswith((b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1', b'%PDF-', br'{\rtf1')):
            # The DOCX endpoint also serves DOC, PDF and RTF. Quarantine that edition
            # for review, but keep unknown responses (e.g. an outage page) retryable.
            changes.mark(feed, url, title, 'review')
            continue
        if not docx.startswith(b'PK'):
            raise Unavailable('未取得官方文档')
        try:
            record = laws.parse_document(row, detail, docx)
        except (ValueError, KeyError, ParseError, zipfile.BadZipFile):
            changes.mark(feed, url, title, 'review')
            continue
        changes.laws.append(record)
        changes.mark(feed, url, title)


def recheck_editions(client, feed, checks, changes):
    """Only a positive response about this exact edition can alter the status hint."""
    for url, title, old in checks:
        key = url.removeprefix(laws.DETAIL)
        if not url.startswith(laws.DETAIL) or not laws.ID.fullmatch(key):
            continue
        detail = client.api('search/flfgDetails?bbbs=' + key).get('data')
        if (not isinstance(detail, dict) or detail.get('bbbs') != key
                or detail.get('sxx') not in (1, 2, 3, 4) or laws.clean(detail.get('title', '')) != laws.clean(title)):
            raise Unavailable('无法核实版本状态')
        state = 'changed' if detail['sxx'] in (1, 2) else 'ok'
        changes.states.append(dict(feed=feed, source_url=url, title=title, state=state))
        changes.checked += int(state != old)


def collect(client, feed, known, guidance, checks=(), pending=(), resume_page=1):
    changes = Changes(resume_page=max(1, resume_page))
    try:
        if feed in laws.CODES:
            collect_laws(client, feed, known, changes, pending)
            if not changes.more or (feed == 'local' and checks):
                recheck_editions(client, feed, checks, changes)
        else:
            collect_pages(client, feed, known, changes, guidance, pending)
    except (Unavailable, KeyError, TypeError, ValueError, OSError):
        # Do not include remote HTML, signed links or environment variables in logs.
        changes.failed += 1
    return changes
