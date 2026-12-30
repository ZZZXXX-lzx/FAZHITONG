"""Render an offline, read-only reader using only the verified public research archives."""
import argparse
from base64 import b64encode
from collections import defaultdict
from datetime import date
import gzip
import json
from pathlib import Path
import re
from unicodedata import normalize
from urllib.parse import urlsplit

from library_sync.cases import identity
from library_sync.laws import cn, number
from research_data import DATA, catalog, snapshot, topic_sources

TEMPLATE = Path(__file__).with_name("offline_catalog")
CHANNELS = {
    "guidance": "最高法指导性案例", "court": "最高法典型案例",
    "procuratorial": "最高检指导性案例", "spp": "最高检典型案例",
    "jiangsu": "江苏法院网", "ipc": "最高法知产法庭",
}
# Keep a mobile reader from having to inflate the entire text corpus for a single article.
PART_SIZE = 36


def official(url):
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or not re.fullmatch(r"(?:[a-zA-Z0-9-]+\.)+gov\.cn", parsed.netloc)
            or "\\" in url or any(ord(ch) < 32 for ch in url)):
        raise ValueError("原文链接不是可用的政府网站地址")
    return url


def channel(url):
    parsed = urlsplit(url)
    if parsed.hostname == "www.court.gov.cn":
        if parsed.path.startswith("/shenpan/"):
            return "guidance"
        if parsed.path.startswith("/zixun/"):
            return "court"
    if parsed.hostname == "www.spp.gov.cn":
        if parsed.fragment.startswith("procuratorial-"):
            return "procuratorial"
        if parsed.fragment.startswith("case-"):
            return "spp"
    raise ValueError("未识别的案例栏目")


def baseline(folder):
    # Only retain identities, never the body of the second archive.
    laws, cases = snapshot(folder)
    return ({r["source_url"] for r in laws}, {identity(r) for r in cases},
            {r["source_url"] for r in catalog(folder) if r.get("published_on")})


def article_keys(articles):
    """Store explicit keys only for nonconsecutive numbering, including articles such as 之一."""
    keys = []
    for label, _ in articles:
        parts = label.removeprefix("第").replace("条", "").split("之")
        numbers = list(map(number, parts))
        if not 1 <= len(parts) <= 2 or min(numbers) < 1:
            raise ValueError(f"无法识别条号 {label}")
        keys.append("-".join(map(str, numbers)))
    if len(set(keys)) != len(keys):
        raise ValueError("条号重复")
    return keys if any(n != str(i) for i, n in enumerate(keys, 1)) else None


NUMERAL = r"[0-9一二三四五六七八九十百千零〇两]+"
CITATION = re.compile(
    rf"《((?:[^《》]|《[^《》]*》){{1,200}})》|第({NUMERAL})条(?:之({NUMERAL}))?")
SEPARATOR = re.compile(r"[\s、第0-9一二三四五六七八九十百千零〇两条款项之()，,和及至与或]*")


def article_references(case):
    """Keep explicit title + article pairs. A cited number does not identify a legal edition."""
    seen = set()
    for source in ("judgment_basis", "full_text"):
        text = normalize("NFKC", case[source])
        title, start = "", 0
        for part in CITATION.finditer(text):
            if part[1]:
                title = part[1].strip().removeprefix("中华人民共和国").replace("〈", "《").replace("〉", "》")
                start = part.end()
                continue
            if not title or part.start() - start > 160:
                continue
            gap = re.sub(r"^\([^()《》\n]{1,24}\)", "", text[start:part.start()])
            if not SEPARATOR.fullmatch(gap):
                continue
            numbers = [number(x.replace("两", "二")) for x in part.groups()[1:] if x]
            if min(numbers) < 1 or max(numbers) > 5000:
                continue
            ref = (title, "-".join(map(str, numbers)))
            if ref not in seen:
                seen.add(ref)
                yield ref


def guidance_subject(keywords):
    # The third field is the subject tag in the court's guidance-case snapshot.
    tags = keywords.split(",", 3)
    if len(tags) < 3:
        return ""
    return next((s for s in ("民事", "刑事", "行政", "执行", "国家赔偿", "海事", "调解指引")
                 if tags[2].strip().startswith(s)), "")


def review_directory(sources):
    feeds = {"national": "全国性法规", "local": "地方性法规", "treaties": "国际条约"}
    reasons = {
        "ARTICLES": ("条号或正文异常", "条文拆分未通过完整性检查。"),
        "DOC": ("旧版 Word", "旧版 Word 附件暂未解析。"),
        "TITLE": ("标题差异", "原件标题与目录记录需要核对。"),
        "METADATA": ("版本信息异常", "版本或日期等信息需要核对。"),
    }
    for source in sources:
        if source.get("state") != "review" or source.get("feed") not in feeds:
            continue
        note, explanation = reasons.get(source["review_reason"], ("其他", "原件需要人工核对。"))
        yield dict(group="reviews", name=source["title"], kind=feeds[source["feed"]], when="",
                   note=note, explanation=explanation, url=official(source["source_url"]))


def directory(laws, cases, sources, previous=None):
    old_laws, old_cases, old_links = previous or (None, None, None)
    changed = {r["source_url"] for r in sources if r["state"] == "changed"}
    for r in laws:
        url = official(r["source_url"])
        count = len(r["articles"])
        yield dict(group="laws", name=r["title"], kind=r["law_type"], when=r["publish_date"],
                   note=r["issuing_authority"], status="效力已变更" if url in changed else r["status"],
                   count=count, keys=article_keys(r["articles"]), effective=r["effective_date"], url=url,
                   added=old_laws is not None and url not in old_laws,
                   repaired=count - r["prior_article_count"] if "prior_article_count" in r else 0)
    batches = defaultdict(list)
    for i, r in enumerate(cases, len(laws)):
        title = r["abstract"].partition("\n")[0].strip()
        if not title:
            raise ValueError("缺少案例标题")
        source = official(r["source"])
        feed, url = channel(source), source.partition("#")[0]
        # A bulletin can be indexed in a different section from its individual cases.
        batches[url].append(i)
        subject = guidance_subject(r.get("keywords", "")) if feed == "guidance" else ""
        yield dict(group="cases", name=title, kind=CHANNELS[feed], when=r["case_year"], url=url,
                   subject=subject,
                   note=" · ".join(filter(None, (r["cause_name"], r["court_name"]))), refs=list(article_references(r)),
                   added=old_cases is not None and identity(r) not in old_cases)
    for r in sources:
        if not r.get("published_on"):
            continue
        feed, url = r["feed"], official(r["source_url"])
        review = r["state"] == "review"
        topic = r["state"] == "topic"
        note = ("已收法院实务专题" if r.get("review_reason") == "PRACTICE_TOPIC"
                else "已收知识产权专题" if r.get("review_reason") == "IP_TOPIC"
                else "拆分待复核" if review else "")
        yield dict(group="links", name=r["title"], kind=CHANNELS[feed], when=r["published_on"],
                   url=url, children=batches[url] if r["state"] == "ok" else [], batch=r["state"] != "listed",
                   note=note, topic=topic, review=review, added=old_links is not None and url not in old_links)


def bodies(laws, cases):
    for law in laws:
        yield {"articles": law["articles"], "content": law["content"] if not law["articles"] else ""}
    for case in cases:
        yield {k: case[k] for k in ("abstract", "focus_points", "judgment_basis", "judgment_result", "full_text")}


def timestamp(folder):
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    return date.fromisoformat(manifest.get("supplement") or manifest["snapshot"]).isoformat()


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def chunks(records):
    part = []
    for record in records:
        part.append(record)
        if len(part) == PART_SIZE:
            yield part
            part = []
    if part:
        yield part


def template(payload):
    html = (TEMPLATE / "index.html").read_text(encoding="utf-8")
    for name in ("style.css", "reader.js", "detail.js", "filter.js", "compare.js"):
        text = (TEMPLATE / name).read_text(encoding="utf-8")
        html = html.replace("@@" + name + "@@", text)
    marker = "<!--TEXT_PARTS-->"
    if html.count(marker) != 1 or html.count("<!--DIRECTORY-->") != 1:
        raise ValueError("离线资料库模板缺少插入点")
    # Even inside application/json a literal closing script tag would end the element.
    return html.replace("<!--DIRECTORY-->", compact(payload).replace("<", "\\u003c")).split(marker)


def export(target, folder=DATA, compare=None, index_only=False):
    if target.suffix.lower() != ".html":
        raise ValueError("请使用 .html 扩展名")
    if target.exists():
        raise FileExistsError(f"{target} 已存在，请改用新文件名")
    previous = baseline(compare) if compare else None
    laws, cases = snapshot(folder)
    sources = list(catalog(folder))
    rows = list(directory(laws, cases, sources, previous))
    reviews = list(review_directory(sources))
    review_count = sum(r.get("state") == "review" for r in sources)
    topics = {}
    topic_rows = [r for r in rows if r.get("topic")]
    if topic_rows:
        groups = topic_sources(json.loads((folder / "manifest.json").read_text(encoding="utf-8")))
        for row in topic_rows:
            entries = groups[row["url"]]["entries"]
            row["topicCount"] = len(entries)
            row["topicKind"] = "practice" if groups[row["url"]]["tag"] == "PRACTICE_TOPIC" else "ip"
            if not index_only:
                topics[row["url"]] = entries
    header, footer = template(dict(rows=rows, reviews=reviews, reviewCount=review_count, topics=topics, snapshot=timestamp(folder), partSize=PART_SIZE,
                                   numerals={cn(n): n for n in range(1, 5001)}, full=not index_only,
                                   base=timestamp(compare) if compare else "",
                                   baseCounts=[len(previous[0]), len(previous[1])] if previous else []))
    with target.open("x", encoding="utf-8", newline="\n") as f:
        try:
            f.write(header)
            if not index_only:
                for i, part in enumerate(chunks(bodies(laws, cases))):
                    raw = gzip.compress(compact(part).encode("utf-8"), compresslevel=6, mtime=0)
                    data = b64encode(raw).decode("ascii")
                    f.write(f'<script id="part{i}" type="application/octet-stream">{data}</script>\n')
            f.write(footer)
            f.flush()
        except BaseException:
            f.close()
            target.unlink(missing_ok=True)
            raise
    return len(rows)


def main():
    parser = argparse.ArgumentParser(description="生成断网可用的单文件阅读器。只读取校验后的公开资料包。")
    parser.add_argument("target", type=Path, help="另存为新的 HTML 文件")
    parser.add_argument("--compare", type=Path, help="上版 data/research 目录，用于标识新增资料")
    parser.add_argument("--index-only", action="store_true", help="只导出检索目录，省略正文")
    args = parser.parse_args()
    try:
        count = export(args.target, compare=args.compare, index_only=args.index_only)
    except (OSError, ValueError, KeyError) as error:
        parser.error(str(error))
    print(f"已导出 {count:,} 项目录（含原文索引）至 {args.target}")


if __name__ == "__main__":
    main()
