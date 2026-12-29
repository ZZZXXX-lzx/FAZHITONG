"""Run via scripts/dev.py, or independently with 'python3 scripts/research_sync.py worker'."""
import argparse
import re
import secrets
import sys
import time

from config import environment
from database import Database
from library_sync.sources import CASE_FEEDS, Client, FEEDS, collect, recheck_reviews
from research_data import statements


def enabled(env):
    return env.get('LIBRARY_SYNC_ENABLED', 'true').lower() not in ('0', 'false', 'no', 'off')


def interval(env):
    try:
        return max(1, min(168, int(env.get('LIBRARY_SYNC_HOURS', '12'))))
    except ValueError:
        return 12


def init(db):
    values = ','.join(f"('{name}')" for name in FEEDS)
    db.execute(f"INSERT IGNORE INTO library_sync_job (feed) VALUES {values}")


def heartbeat(db, hours):
    db.execute(f"""
        INSERT INTO library_sync_heartbeat (id,last_seen,interval_hours)
        VALUES (1,UTC_TIMESTAMP(),{hours})
        ON DUPLICATE KEY UPDATE last_seen=UTC_TIMESTAMP(),interval_hours={hours}""")


# A manual run can start well before next_check. Recover it as soon as its lease expires.
DUE = """(lease_until IS NULL OR lease_until<=UTC_TIMESTAMP())
         AND (state='running' OR next_check IS NULL OR next_check<=UTC_TIMESTAMP() OR requested_at IS NOT NULL
              OR (feed IN ('local','national') AND failures=0
                  AND (last_attempt IS NULL OR last_attempt<=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 MINUTE))
                  AND EXISTS (SELECT 1 FROM library_sync_item i WHERE i.feed=library_sync_job.feed
                              AND i.state='review' AND i.review_requested_at IS NOT NULL)))"""


def due(db):
    return set(db.execute(f"""
        SELECT feed FROM library_sync_job
        WHERE {DUE}
        """).split())


def acquire(db, feed, force=False):
    if feed not in FEEDS:
        raise ValueError('未知来源')
    token = secrets.token_hex(16)
    cond = '(lease_until IS NULL OR lease_until<=UTC_TIMESTAMP())' if force else DUE
    rows = db.execute(f"""
        UPDATE library_sync_job SET lease_until=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 15 MINUTE),
          lease_token='{token}', state='running',last_attempt=UTC_TIMESTAMP(),requested_at=NULL
        WHERE feed='{feed}' AND {cond};
        SELECT ROW_COUNT();""")
    return token if rows == '1' else None


def catalogue_state(db, feed):
    # Lookahead URLs are markers, never download targets. Only freshly listed items are fetched.
    if feed not in FEEDS:
        raise ValueError('未知来源')
    rows = db.execute(f"""
        SELECT source_url,
               CASE WHEN state='pending' THEN 'pending'
                    WHEN state='review' AND checked_at<DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 'retry'
                    ELSE 'known' END
        FROM library_sync_item
        WHERE state<>'pending' OR (feed='{feed}' AND checked_at>=DATE_SUB(NOW(), INTERVAL 7 DAY))""")
    known, pending = set(), set()
    for line in rows.splitlines():
        url, flag = line.split('\t')
        if flag == 'pending':
            pending.add(url)
        elif flag == 'known':
            known.add(url)
    return known, pending


def guide_map(db):
    rows = db.execute("""SELECT source,keywords FROM case_government
        WHERE source LIKE 'https://www.court.gov.cn/shenpan/xiangqing/%'""")
    result = {}
    for line in rows.splitlines():
        url, keywords = line.split('\t', 1)
        match = re.match(r'指导性?案例(\d+)号,', keywords)
        if match and re.fullmatch(r'https://www\.court\.gov\.cn/shenpan/xiangqing/\d+\.html', url):
            result[int(match[1])] = url
    return result


def due_editions(db, feed):
    if feed not in ('national', 'local'):
        return []
    rows = db.execute(f"""
        SELECT source_url,HEX(title),state FROM library_sync_item WHERE feed='{feed}'
        AND state IN ('ok','changed') AND checked_at < DATE_SUB(NOW(), INTERVAL 3 DAY)
        ORDER BY checked_at,source_url LIMIT 12""")
    return [(url, bytes.fromhex(title).decode('utf-8'), state)
            for url, title, state in (row.split('\t') for row in rows.splitlines())]


def review_candidates(db, feed):
    # Keep the normal incremental scan moving. Revisit at most two more editions,
    # explicitly requested versions first, followed by previously unclassified items.
    if feed not in ('local', 'national'):
        return []
    rows = db.execute(f"""
        SELECT source_url,HEX(title) FROM library_sync_item WHERE feed='{feed}' AND state='review'
          AND (review_requested_at IS NOT NULL OR review_reason IS NULL)
          AND source_url REGEXP '^https://flk[.]npc[.]gov[.]cn/detail[?]id=[0-9a-f]{{32}}$'
        ORDER BY review_requested_at IS NULL,review_requested_at,checked_at,source_url LIMIT 2""")
    return [(url, bytes.fromhex(title).decode('utf-8'))
            for url, title in (row.split('\t') for row in rows.splitlines())]


def publish(db, feed, token, changes):
    if not changes.items and not changes.states and not changes.references:
        return 0, 0
    sql = statements(changes.laws, changes.cases, changes.items.values(),
                     upgrade=False, lease=(feed, token), status_changes=changes.states,
                     references=changes.references.values())
    laws, _, articles, cases, links, _ = map(int, db.execute('\n'.join(sql)).split())
    return laws + cases + links, articles


def sync(db, client, feed, hours, *, force=False, backfill=False):
    token = acquire(db, feed, force)
    if not token:
        return None
    added = articles = reviewed = failures = 0
    state = 'error'
    delay = hours * 60
    message = '检查中断，已保留原资料'
    progress = ''
    try:
        resume = int(db.execute(f"SELECT resume_page FROM library_sync_job WHERE feed='{feed}'"))
        known, pending = catalogue_state(db, feed)
        guidance = guide_map(db) if feed in ('guidance', 'notices') else {}
        changes = collect(client, feed, known, guidance, due_editions(db, feed), pending, resume)
        if feed in ('local', 'national') and not changes.failed:
            recheck_reviews(client, feed, review_candidates(db, feed), changes)
        if feed == 'guidance':
            changes.cases = [r for r in changes.cases if int(re.search(r'指导案例(\d+)号', r['keywords'])[1]) not in guidance]
        if feed in ('spp', 'procuratorial') and changes.cases:
            existing = set(db.execute("""SELECT SUBSTRING_INDEX(abstract,'：',1) FROM case_government
                WHERE source LIKE 'https://www.spp.gov.cn/%.shtml#procuratorial-%'""").splitlines())
            changes.cases = [r for r in changes.cases if '#procuratorial-' not in r['source']
                             or r['abstract'].partition('：')[0] not in existing]
        added, articles = publish(db, feed, token, changes)
        progress = f'resume_page={int(changes.resume_page)},'
        reviewed = sum(i['state'] == 'review' for i in changes.items.values())
        failures = changes.failed
        state = 'success'
        message = '已检查，有新资料' if added else '已检查，无新增'
        if feed == 'notices' and changes.states:
            message = '已核对官方停用通知'
        if changes.checked:
            message = f'已核对 {changes.checked} 个效力状态变动'
        if reviewed:
            message = '部分原文格式需核对，已列入待复核'
        if changes.more:
            delay = min(60, delay)
            message = '分批更新中，稍后继续'
        if failures:
            state = 'partial' if changes.items else 'error'
            delay = min(120, delay)
            message = '来源暂不可用或格式改变，稍后自动重试'
    except (Exception, SystemExit) as exc:
        # MySQL failures raise SystemExit in the project's CLI wrapper. Keep the daemon alive.
        failures = 1
        delay = min(30, delay)
        print(f'{feed} {type(exc).__name__}', file=sys.stderr, flush=True)
    encoded = message.encode().hex()
    rows = db.execute(f"""
        UPDATE library_sync_job SET state='{state}',message=X'{encoded}',lease_token=NULL,lease_until=NULL,
          {progress}added={added},articles={articles},reviewed={reviewed},failures={failures},
          last_success=IF('{state}'='success',UTC_TIMESTAMP(),last_success),
          next_check=DATE_ADD(UTC_TIMESTAMP(),INTERVAL {delay} MINUTE)
        WHERE feed='{feed}' AND lease_token='{token}';
        SELECT ROW_COUNT();""")
    if rows != '1':
        raise RuntimeError('租约已由其他进程接管')
    print(f'{feed} {state} 新增 {added}，条文 {articles}，待复核 {reviewed}。{message}', flush=True)
    if backfill and state == 'success' and not changes.more and changes.resume_page == 1:
        return 'complete'
    return state


def backfill_laws(db, hours, feeds=("national", "local")):
    init(db)
    client = Client()
    remaining = list(feeds)
    errors = {}
    while remaining:
        for name in remaining.copy():
            result = sync(db, client, name, hours, force=True, backfill=True)
            if result == 'complete':
                remaining.remove(name)
            elif result != 'success':
                errors[name] = min(5, errors.get(name, 0) + 1)
                time.sleep(30 * 2 ** errors[name])
            else:
                errors[name] = 0
            time.sleep(3)


def run(db, hours, *, once=False, feed=None):
    init(db)
    last = 0.0

    def pulse():
        nonlocal last
        if not once and time.monotonic() - last >= 8:
            heartbeat(db, hours)
            last = time.monotonic()

    client = Client(pulse)
    while True:
        try:
            pulse()
            tasks = FEEDS if once else due(db)
            ok = True
            for name in FEEDS:
                if name not in tasks or (feed and feed != name):
                    continue
                pulse()
                if sync(db, client, name, hours, force=once) in ('error', 'partial'):
                    ok = False
            if once:
                return ok
            time.sleep(12)
        except (Exception, SystemExit) as exc:
            if once:
                raise
            print('资料更新稍后重试', type(exc).__name__, file=sys.stderr, flush=True)
            time.sleep(60)


def main():
    parser = argparse.ArgumentParser(description='法智通官方资料增量更新')
    parser.add_argument('action', choices=('worker', 'once', 'backfill', 'backfill-cases'))
    parser.add_argument('--feed', choices=FEEDS)
    args = parser.parse_args()
    if args.feed and args.action != 'once':
        parser.error('--feed 仅适用于 once')
    env = environment()
    if args.action == 'worker' and not enabled(env):
        return
    db = Database(env)
    db.check()
    if args.action == 'backfill-cases':
        return backfill_laws(db, interval(env), CASE_FEEDS)
    if args.action == 'backfill':
        return backfill_laws(db, interval(env))
    if not run(db, interval(env), once=args.action == 'once', feed=args.feed):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
