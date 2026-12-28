"""Public court directories. Never collect the linked articles, attachments, or PDFs."""
import html
import re
from datetime import date
from urllib.parse import urlsplit

LISTS = {
    'jiangsu': 'https://www.jsfy.gov.cn/articles/11.html',
    'ipc': 'https://ipc.court.gov.cn/zh-cn/news/more-5-48.html',
}
PAGE_SIZE = {'jiangsu': 10, 'ipc': 5}
PATHS = {
    'jiangsu': r'/article/[0-9]+\.html',
    'ipc': r'/zh-cn/news/view-[0-9]+\.html',
}
JS = re.compile(r'<a href="(' + PATHS['jiangsu'] + r')"[^>]*>\s*<div class="date">(\d{4}-\d\d-\d\d)</div>'
                r'\s*<div class="title">([^<]+)</div>')
IPC = re.compile(r'<a title="([^"]+)" target="_blank" href="(' + PATHS['ipc'] + r')">[^<]+</a>\s*</span>'
                 r'\s*<span class="right">(\d{4}-\d\d-\d\d)</span>')


def validate(feed, url, title, issued):
    if (feed not in LISTS or not isinstance(issued, str) or date.fromisoformat(issued).isoformat() != issued
            or not isinstance(title, str) or not title.strip() or len(title) > 255 or '\ufffd' in title
            or not re.fullmatch('https://' + re.escape(urlsplit(LISTS[feed]).netloc) + PATHS[feed], url)):
        raise ValueError('法院原文索引的标题、日期或来源无效')


def directory(page, feed):
    domain = 'https://' + urlsplit(LISTS[feed]).netloc
    for row in (JS if feed == 'jiangsu' else IPC).findall(page):
        path, issued, raw = row if feed == 'jiangsu' else (row[1], row[2], row[0])
        title = ' '.join(html.unescape(raw).split())
        validate(feed, domain + path, title, issued)
        yield domain + path, title, issued
