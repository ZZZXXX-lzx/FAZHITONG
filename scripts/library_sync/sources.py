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

from . import cases, laws, legacy_doc, links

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
    references: dict = field(default_factory=dict)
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

    def mark(self, feed, url, title, state='ok', reason=None):
        allowed(url)
        self.items[url] = dict(feed=feed, source_url=url, title=title[:255], state=state)
        if state == 'review' and reason:
            self.items[url]['review_reason'] = reason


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
    for page in (law_pages(changes, feed) if deep else changes.pages()):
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
            if deep:
                ref = cases.reference(feed, url, title, issued)
                if ref:
                    changes.references[url] = ref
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
        item_feed = cases.batch_feed(feed, title)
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
                        raise laws.ReviewError('REDIRECT', '链接回到首页，待复核')
                    raise Unavailable('未获取案例正文')
                if feed == 'guidance':
                    guide = re.match(r'指导性?案例\s*(\d+)\s*号', title)
                    if guide and int(guide[1]) in cases.EXCLUDED_GUIDANCE:
                        raise laws.ReviewError('EXCLUDED', '此编号在既有排除清单内')
                    rows = cases.parse_guidance(page, url, title, issued)
                else:
                    rows = cases.parse_batch(page, url, title, issued, item_feed)
                if not rows:
                    raise ValueError('无可明确拆分的案例')
                for row in rows:
                    key = cases.identity(row)
                    if key not in seen:
                        changes.cases.append(row)
                        seen.add(key)
            changes.mark(item_feed, url, title)
        except (ValueError, KeyError, IndexError) as exc:
            fallback = 'CASE_SPLIT' if feed in ('court', 'guidance', 'spp', 'procuratorial') else 'PAGE'
            changes.mark(item_feed, url, title, 'review', getattr(exc, 'reason', fallback))


def law_pages(changes, feed):
    # The latest local releases can occupy more than one page. This additional
    # check must never reset an ongoing historical scan to page two.
    start = max(2, changes.resume_page - 1)
    yield 1
    if feed == 'local' and start > 2:
        yield 2
    for page in range(start, start + MAX_PAGES - 1):
        changes.resume_page = page
        yield page
    changes.resume_page += 1
    changes.more = bool(changes.items)


def edition_page(client, feed, page, day=None):
    query = laws.query(feed, page)
    if day:
        query['gbrq'] = [day, day]
    data = client.api('search/list', query)
    rows, total = data.get('rows'), data.get('total')
    if (not isinstance(rows, list) or type(total) is not int or total < len(rows)
            or len(rows) > query['pageSize'] or not rows and (page == 1 or (page-1)*query['pageSize'] < total)):
        raise Unavailable('未取得有效法规目录')
    for row in rows:
        if (not isinstance(row, dict) or not isinstance(row.get('bbbs'), str)
                or not laws.ID.fullmatch(row['bbbs']) or not isinstance(row.get('title'), str)
                or not row['title'].strip() or row.get('sxx') not in (3, 4)
                or row.get('flxz') not in laws.KINDS or (day and row.get('gbrq') != day)):
            raise Unavailable('法规目录结构改变')
    return rows, page * query['pageSize'] >= total


def catalog_rows(client, feed, known, pending=(), changes=None):
    changes = changes or Changes()
    seen, checked_dates = set(), set()
    prior_number, prior = 0, {}
    extra_pages = 2

    def unseen(rows):
        for row in rows:
            url = laws.DETAIL + row['bbbs']
            if url in seen:
                continue
            seen.add(url)
            if url not in known:
                yield row, url

    for n in law_pages(changes, feed):
        rows, last = edition_page(client, feed, n)
        yield from unseen(rows)
        # Equal publication dates have unstable tie ordering. If adjacent pages
        # repeat an edition, reread that day within a separate bounded budget.
        if prior_number + 1 == n and extra_pages:
            for row in rows:
                key, day = row['bbbs'], row.get('gbrq')
                if key not in prior or not day or prior[key] != day or day in checked_dates:
                    continue
                checked_dates.add(laws.iso(day))
                for page in range(1, extra_pages + 1):
                    batch, complete = edition_page(client, feed, page, day)
                    extra_pages -= 1
                    yield from unseen(batch)
                    if complete:
                        break
                if not extra_pages:
                    break
        prior_number, prior = n, {row['bbbs']: row.get('gbrq') for row in rows}
        if last:
            changes.resume_page = 1
            break


def collect_laws(client, feed, known, changes, pending=()):
    # Bound requests to the publisher. Every release has its own permanent official identifier.
    for i, (row, url) in enumerate(catalog_rows(client, feed, known, pending, changes)):
        if i >= MAX_DETAILS:
            changes.more = True
            changes.mark(feed, url, row['title'], 'pending')
            break
        read_edition(client, feed, row, url, changes)


def edition_detail(client, key):
    detail = client.api('search/flfgDetails?bbbs=' + key).get('data')
    if not isinstance(detail, dict) or detail.get('bbbs') != key:
        raise Unavailable('无法核实法规版本')
    return detail


def read_edition(client, feed, row, url, changes, detail=None):
    key, title = row['bbbs'], row['title']
    detail = detail or edition_detail(client, key)
    if not (detail.get('ossFile') or {}).get('ossWordPath'):
        changes.mark(feed, url, title, 'review', 'MISSING')
        return
    link = client.api('download/pc?format=docx&bbbs=' + key + '&fileId=').get('data')
    path = (link or {}).get('url')
    if not path or urlsplit(path).netloc != 'flkoss.obs-bj2.cucloud.cn':
        raise Unavailable('未取得官方文档地址')
    raw = client.read(path, limit=16_000_000)
    # The DOCX endpoint can serve older formats. An outage page is retryable, never a verdict.
    if raw.startswith((b'%PDF-', br'{\rtf1')):
        changes.mark(feed, url, title, 'review', 'PDF' if raw.startswith(b'%PDF-') else 'RTF')
        return
    legacy = raw.startswith(legacy_doc.SIGNATURE)
    if not legacy and not raw.startswith(b'PK'):
        raise Unavailable('未取得官方文档')
    try:
        record = laws.parse_document(row, detail, raw)
    except (ValueError, KeyError, ParseError, zipfile.BadZipFile, NotImplementedError) as exc:
        reason = getattr(exc, 'reason', 'DOC' if legacy else 'PAGE')
        changes.mark(feed, url, title, 'review', reason)
        return
    changes.laws.append(record)
    changes.mark(feed, url, title)


def recheck_reviews(client, feed, checks, changes):
    """Re-read the official catalogue and exact edition. Never fetch a stored URL directly."""
    if feed not in laws.CODES:
        return
    catalogues = {}
    for url, title in checks:
        key = url.removeprefix(laws.DETAIL)
        if url in changes.items and changes.items[url]['state'] != 'pending':
            continue
        if not url.startswith(laws.DETAIL) or not laws.ID.fullmatch(key):
            continue
        try:
            detail = edition_detail(client, key)
            if (detail.get('sxx') not in (3, 4) or not isinstance(detail.get('title'), str)
                    or laws.clean(detail['title']) != laws.clean(title) or detail.get('flxz') not in laws.KINDS):
                changes.mark(feed, url, title, 'review', 'METADATA')
                continue
            try:
                published = laws.iso(detail.get('gbrq'))
            except (TypeError, ValueError):
                changes.mark(feed, url, title, 'review', 'METADATA')
                continue
            if published not in catalogues:
                payload = dict(laws.query(feed, 1), gbrq=[published, published])
                data = client.api('search/list', payload)
                rows = data.get('rows')
                if not isinstance(rows, list) or not isinstance(data.get('total'), int) or (
                        not rows and data['total'] != 0) or any(not isinstance(r, dict) for r in rows):
                    raise Unavailable('法规目录结构改变')
                catalogues[published] = rows
            matches = [row for row in catalogues[published] if row.get('bbbs') == key]
            if len(matches) != 1:
                changes.mark(feed, url, title, 'review', 'CATALOG')
                continue
            row = matches[0]
            if row.get('title') != detail['title']:
                changes.mark(feed, url, title, 'review', 'METADATA')
                continue
            read_edition(client, feed, row, url, changes, detail)
        except (Unavailable, KeyError, TypeError, ValueError, OSError):
            # Retain requests and defer other checks of this source on transient failure.
            changes.failed += 1
            break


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
