"""Offline import of the published research snapshot. Never replace a curated record."""
import gzip
import hashlib
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

from library_sync import links
from library_sync.cases import identity
from library_sync.laws import DETAIL

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "research"
LAW = ("title", "law_type", "issuing_authority", "publish_date", "effective_date",
       "status", "content", "keywords", "source_url")
CASE = ("cause_name", "court_name", "case_year", "judgment_result", "keywords",
        "abstract", "focus_points", "judgment_basis", "full_text", "source")
ARTICLE = ("regulation_id", "article_no", "content")


ITEM = ("source_url", "feed", "title", "state")
CATALOG_FIELDS = ITEM + ("published_on",)


def catalog(folder=DATA):
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    info = manifest["catalog"]
    file = folder / "catalog.jsonl.gz"
    if hashlib.sha256(file.read_bytes()).hexdigest() != info["sha256"]:
        raise ValueError("来源目录校验失败")
    with gzip.open(file, "rt", encoding="utf-8") as stream:
        rows = [json.loads(line) for line in stream]
    if len({item["source_url"] for item in rows}) != len(rows) or len(rows) != info["count"]:
        raise ValueError("来源目录不完整")
    if sum(r["state"] == "listed" for r in rows) != manifest.get("caseLinks", 0):
        raise ValueError("原文索引数量不符")
    for row in rows:
        if row["state"] == "listed" or row["feed"] in links.LISTS:
            if row["state"] != "listed":
                raise ValueError("原文索引状态无效")
            links.validate(row["feed"], row["source_url"], row["title"], row.get("published_on"))
    return rows


def snapshot(folder=DATA):
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    result = []
    for name, fields, key in [("regulations", LAW, "source_url"), ("cases", CASE, "source")]:
        file = folder / (name + ".jsonl.gz")
        if hashlib.sha256(file.read_bytes()).hexdigest() != manifest[name]["sha256"]:
            raise ValueError(f"{file.name} 校验失败，请恢复原始资料包")
        with gzip.open(file, "rt", encoding="utf-8") as stream:
            rows = [json.loads(line) for line in stream]
        if not rows or len(rows) != manifest[name]["count"] or len({r[key] for r in rows}) != len(rows):
            raise ValueError(f"{name} 记录数不符或标识重复")
        optional = {"effective_date", "court_name", "judgment_result", "judgment_basis", "focus_points"}
        for row in rows:
            if any(not isinstance(row[k], str) or (k not in optional and not row[k].strip())
                   for k in fields):
                raise ValueError(f"{name} 字段缺失")
            url = urlsplit(row[fields[-1]])
            if url.scheme != "https" or not (url.hostname or "").endswith(".gov.cn") or url.username:
                raise ValueError("来源链接无效")
            if name == "regulations":
                articles = row["articles"]
                if ((not articles and len(row["content"]) < 70) or len({a[0] for a in articles}) != len(articles)
                        or any(not no or not body.strip() for no, body in articles)):
                    raise ValueError(f"{row[key]} 条号重复或缺少正文")
            elif (not (row["focus_points"] or row["judgment_result"]) or "\n" not in row["abstract"]
                  or len(row["source"]) > 512):
                raise ValueError("案例正文不完整")
            elif "prior_sha256" in row and not re.fullmatch("[0-9a-f]{64}", row["prior_sha256"]):
                raise ValueError("旧版案例校验标识无效")
        result.append(rows)
    if len(set(map(identity, result[1]))) != len(result[1]):
        raise ValueError("重复的案件标识")
    if sum(len(row["articles"]) for row in result[0]) != manifest["articles"]:
        raise ValueError("条文数不符")
    return result


def original_samples():
    # Read just literal values from the two original fixtures. Never execute their USE / INSERT.
    laws = (ROOT / "docs/seed-regulations.sql").read_text(encoding="utf-8-sig")
    articles = (ROOT / "docs/seed-regulation-articles.sql").read_text(encoding="utf-8-sig")
    fields = re.findall(r"^\((" + ", ".join(["'[^']*'"] * 8) + r")\)[,;]", laws, re.M)
    originals = [re.findall(r"'([^']*)'", row) for row in fields]
    items = re.findall(r"^\(\(SELECT id FROM regulation WHERE title='([^']+)' LIMIT 1\), "
                       r"'([^']+)', '([^']+)'\)[,;]", articles, re.M)
    if len(originals) != 13 or len(items) != 29:
        raise ValueError("旧版示例模板已改变，已停止以保护现有内容")
    return originals, items


def columns(names, alias=""):
    return ",".join(f"{alias}`{name}`" for name in names)


def inserts(table, fields, rows):
    # Hex literals make text inert even with backslashes, embedded newlines or mysql client commands.
    prefix = f"INSERT INTO {table} ({columns(fields)}) VALUES "
    batch = []
    for row in rows:
        values = ["NULL" if x is None else str(x) if isinstance(x, int)
                  else "X'" + x.encode("utf-8").hex() + "'" for x in row]
        batch.append("(" + ",".join(values) + ")")
        if len(batch) >= 32:
            yield prefix + ",".join(batch) + ";"
            batch.clear()
    if batch:
        yield prefix + ",".join(batch) + ";"


def incremental_cases(rows):
    """Keep the first source in a worker batch, ignoring layout-only republications."""
    seen, sources = set(), set()
    for row in rows:
        compact = re.sub(r"\s+", "", row.get("full_text") or "")
        digest = hashlib.sha256(compact.encode()).digest() if len(compact) >= 120 else None
        if row["source"] in sources or (digest and digest in seen):
            continue
        sources.add(row["source"])
        if digest:
            seen.add(digest)
        yield row


def statements(laws, cases, items=(), *, upgrade=True, lease=None, status_changes=(), snapshot_date=None):
    """One atomic publication. Only the offline bootstrap may upgrade untouched seed fixtures."""
    originals, samples = original_samples() if upgrade else ([], [])
    normalized = ""
    if not upgrade:
        cases = list(incremental_cases(cases))
        if cases:
            normalized = """
            INSERT IGNORE INTO case_hashes
              SELECT UNHEX(SHA2(CONCAT('compact:',REGEXP_REPLACE(full_text,'[[:space:]]+','')),256))
              FROM case_government WHERE CHAR_LENGTH(full_text)>=120;
            UPDATE pack_case p JOIN case_hashes h ON
              h.digest=UNHEX(SHA2(CONCAT('compact:',REGEXP_REPLACE(p.full_text,'[[:space:]]+','')),256))
              SET p.matched=1 WHERE CHAR_LENGTH(REGEXP_REPLACE(p.full_text,'[[:space:]]+',''))>=120;
            """
    ids = {}
    for i, row in enumerate(laws, 1):
        ids.setdefault(row["title"], i)
    yield f"""
    SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION';
    CREATE TEMPORARY TABLE pack_law LIKE regulation;
    CREATE TEMPORARY TABLE pack_article LIKE regulation_article;
    CREATE TEMPORARY TABLE sample_law LIKE regulation;
    CREATE TEMPORARY TABLE sample_article LIKE regulation_article;
    CREATE TEMPORARY TABLE pack_case AS SELECT {columns(CASE)} FROM case_government WHERE 0;
    ALTER TABLE pack_case ADD matched TINYINT NOT NULL DEFAULT 0, ADD prior_sha256 CHAR(64) NULL;
    CREATE TEMPORARY TABLE case_hashes (digest BINARY(32) PRIMARY KEY);
    CREATE TEMPORARY TABLE pack_item LIKE library_sync_item;
    CREATE TEMPORARY TABLE pack_state LIKE library_sync_item;
    CREATE TEMPORARY TABLE lease_guard (valid TINYINT NOT NULL);
    CREATE TEMPORARY TABLE selected_law (pack_id BIGINT PRIMARY KEY, target_id BIGINT UNIQUE);
    """
    yield from inserts("pack_law", ("id",) + LAW,
                       ([i] + [r[k] for k in LAW] for i,r in enumerate(laws, 1)))
    yield from inserts("pack_article", ARTICLE,
                       ((i, no, text) for i,r in enumerate(laws, 1) for no, text in r["articles"]))
    yield from inserts("pack_item", CATALOG_FIELDS,
                       ([r.get(k) for k in CATALOG_FIELDS] for r in items))
    yield from inserts("pack_state", ITEM, ([r[k] for k in ITEM] for r in status_changes))
    yield from inserts("pack_case", CASE + ("prior_sha256",),
                       ([r[k] for k in CASE] + [r.get("prior_sha256") if upgrade else None] for r in cases))
    yield from inserts("sample_law", ("id",) + LAW[:-1], ([ids[r[0]]] + r for r in originals))
    yield from inserts("sample_article", ARTICLE, ((ids[t], n, c) for t, n, c in samples))
    guard = ""
    if lease:
        feed, token = lease
        if not re.fullmatch("[a-z]{2,20}", feed) or not re.fullmatch("[0-9a-f]{32}", token):
            raise ValueError("更新凭证无效")
        guard = f"""
        SET @lock_ok=NULL;
        SELECT 1 INTO @lock_ok FROM library_sync_job
         WHERE feed='{feed}' AND lease_token='{token}' AND lease_until>UTC_TIMESTAMP() FOR UPDATE;
        INSERT INTO lease_guard VALUES (@lock_ok);
        """
    # Only untouched original examples may be upgraded in place. Matching on title alone
    # would splice different editions together and could invalidate saved article IDs.
    same = " AND ".join(f"CAST(r.{k} AS BINARY) <=> CAST(s.{k} AS BINARY)" for k in LAW[:-1])
    copy = ", ".join(f"r.{k}=p.{k}" for k in LAW[1:])
    # Correct historical split boundaries only if ALL ten fields still match the distributed record.
    # Keeping the same primary key preserves links and notes. A manual edit or withdrawal wins.
    repairs = ""
    if upgrade:
        original = ",CHAR(0),".join(f"c.`{key}`" for key in CASE)
        repairs = f"""
        UPDATE case_government c JOIN pack_case p ON p.source=c.source
           SET c.`abstract`=p.`abstract`,c.focus_points=p.focus_points,c.full_text=p.full_text,
               c.judgment_basis=p.judgment_basis,c.judgment_result=p.judgment_result
         WHERE p.prior_sha256 IS NOT NULL AND c.status=1
           AND SHA2(CONCAT({original}),256)=p.prior_sha256;
        SET @corrected=ROW_COUNT();
        """
    version_notices = ""
    if upgrade and snapshot_date:
        checked = date.fromisoformat(snapshot_date).isoformat()
        version_notices = f"""
        UPDATE library_sync_item s JOIN pack_item p ON s.source_url=p.source_url
           SET s.state='changed',s.checked_at=CURRENT_TIMESTAMP
         WHERE s.feed=p.feed AND s.feed='national' AND p.title=s.title
           AND p.state='changed' AND s.state='ok' AND DATE(s.checked_at)<='{checked}';
        """
    yield f"""
    CREATE TEMPORARY TABLE sample_counts AS SELECT regulation_id, COUNT(*) AS expected
      FROM sample_article GROUP BY regulation_id;
    SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
    START TRANSACTION;
    {guard}
    INSERT INTO selected_law
      SELECT s.id,r.id FROM sample_law s JOIN regulation r ON r.title=s.title
      LEFT JOIN sample_counts n ON n.regulation_id=s.id
      WHERE r.revision=1 AND r.source_url IS NULL AND {same}
        AND (SELECT COUNT(*) FROM regulation d WHERE d.title=r.title)=1
        AND (SELECT COUNT(*) FROM regulation_article a WHERE a.regulation_id=r.id)=COALESCE(n.expected,0)
        AND NOT EXISTS (
          SELECT 1 FROM regulation_article a LEFT JOIN sample_article b
            ON b.regulation_id=s.id AND b.article_no=a.article_no
          WHERE a.regulation_id=r.id AND (b.id IS NULL OR a.revision<>1
            OR NOT (CAST(b.content AS BINARY) <=> CAST(a.content AS BINARY))))
        AND (SELECT COUNT(*) FROM regulation_article a WHERE a.regulation_id=r.id)=
            (SELECT COUNT(DISTINCT a.article_no) FROM regulation_article a WHERE a.regulation_id=r.id);
    SET @upgraded=ROW_COUNT();
    UPDATE regulation r JOIN selected_law m ON m.target_id=r.id JOIN pack_law p ON p.id=m.pack_id
      SET {copy},r.revision=r.revision+1;
    UPDATE regulation_article a JOIN selected_law m ON a.regulation_id=m.target_id
      JOIN pack_article b ON b.regulation_id=m.pack_id AND b.article_no=a.article_no
      SET a.content=b.content,a.revision=a.revision+1
      WHERE CAST(a.content AS BINARY)<>CAST(b.content AS BINARY);
    -- A distinct official edition gets its own ID. A manually authored title always wins.
    INSERT INTO selected_law
      SELECT p.id,NULL FROM pack_law p WHERE NOT EXISTS (
          SELECT 1 FROM regulation r WHERE r.source_url=p.source_url)
        AND NOT EXISTS (
          SELECT 1 FROM regulation r WHERE r.title=p.title
          AND (COALESCE(r.source_url,'') NOT LIKE '{DETAIL}%' OR p.source_url NOT LIKE '{DETAIL}%'
               OR COALESCE(r.publish_date,'') IN ('',p.publish_date)));
    SET @added=ROW_COUNT();
    INSERT INTO regulation ({columns(LAW)})
      SELECT {columns(LAW, "p.")} FROM pack_law p JOIN selected_law m ON p.id=m.pack_id
      WHERE m.target_id IS NULL ORDER BY p.id;
    UPDATE selected_law m JOIN pack_law p ON m.pack_id=p.id
      JOIN regulation r ON r.title=p.title AND r.source_url=p.source_url
      SET m.target_id=r.id WHERE m.target_id IS NULL;
    INSERT INTO regulation_article ({columns(ARTICLE)})
      SELECT m.target_id,b.article_no,b.content FROM pack_article b
      JOIN selected_law m ON m.pack_id=b.regulation_id
      LEFT JOIN regulation_article a ON a.regulation_id=m.target_id AND a.article_no=b.article_no
      WHERE a.id IS NULL ORDER BY b.id;
    SET @articles=ROW_COUNT();
    SET @corrected=0;
    {repairs}
    -- Use indexed comparisons rather than a quadratic join over every pair of case texts.
    INSERT IGNORE INTO case_hashes SELECT UNHEX(SHA2(source,256)) FROM case_government
      WHERE source IS NOT NULL AND EXISTS(SELECT 1 FROM pack_case);
    INSERT IGNORE INTO case_hashes SELECT UNHEX(SHA2(full_text,256)) FROM case_government
      WHERE full_text IS NOT NULL AND EXISTS(SELECT 1 FROM pack_case);
    INSERT IGNORE INTO case_hashes SELECT UNHEX(SHA2(RIGHT(source,32),256)) FROM case_government
      WHERE source LIKE '%#%' AND EXISTS(SELECT 1 FROM pack_case);
    UPDATE pack_case p JOIN case_hashes h ON h.digest=UNHEX(SHA2(p.source,256)) SET p.matched=1;
    UPDATE pack_case p JOIN case_hashes h ON h.digest=UNHEX(SHA2(p.full_text,256)) SET p.matched=1;
    UPDATE pack_case p JOIN case_hashes h ON h.digest=UNHEX(SHA2(RIGHT(p.source,32),256))
      SET p.matched=1 WHERE p.source LIKE '%#%';
    {normalized}
    INSERT INTO case_government ({columns(CASE)},status)
      SELECT {columns(CASE, "p.")},1 FROM pack_case p WHERE matched=0;
    SET @cases=ROW_COUNT();
    SELECT COUNT(*) INTO @links FROM pack_item p LEFT JOIN library_sync_item s ON s.source_url=p.source_url
      WHERE p.state='listed' AND (s.source_url IS NULL OR s.state IN ('pending','review'));
    INSERT INTO library_sync_item ({columns(CATALOG_FIELDS)})
      SELECT {columns(CATALOG_FIELDS, "p.")} FROM pack_item p LEFT JOIN library_sync_item s
      ON s.source_url=p.source_url WHERE s.source_url IS NULL;
    UPDATE library_sync_item s JOIN pack_item p ON s.source_url=p.source_url
      SET s.state=p.state,s.checked_at=CURRENT_TIMESTAMP,s.feed=p.feed,s.title=p.title,
          s.published_on=p.published_on
      WHERE s.state='pending' OR (s.state='review' AND p.state<>'pending');
    {version_notices}
    UPDATE library_sync_item s JOIN pack_state p ON s.source_url=p.source_url
      SET s.state=p.state,s.checked_at=CURRENT_TIMESTAMP;
    COMMIT;
    SELECT @added,@upgraded,@articles,@cases,@links,@corrected;
    """


def import_library(db):
    laws, cases = snapshot()
    checked = json.loads((DATA / "manifest.json").read_text(encoding="utf-8"))["snapshot"]
    sql = "\n".join(statements(laws, cases, catalog(), snapshot_date=checked))
    added, upgraded, articles, inserted, listed, corrected = map(int, db.execute(sql).split())
    # Fresh bulk imports can leave a near-empty cardinality estimate for the article index.
    # Refresh after COMMIT so the first full-text filter does not scan all articles per law.
    if added or upgraded or articles:
        db.execute("ANALYZE TABLE regulation, regulation_article")
    print(f"资料库 {db.name} 新增 {added} 份法规，补齐 {upgraded} 份原始示例，"
          f"新增 {articles} 条条文、{inserted} 个公开案例、{listed} 条法院原文索引。"
          f"修正 {corrected} 个旧版分段，保留 {len(laws)-added-upgraded} 份法规、{len(cases)-inserted-corrected} 个案例。")
    return added, upgraded, articles, inserted
