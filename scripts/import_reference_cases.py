"""Local reference material only. See docs/CaseReaderCN-LICENSE.txt for attribution."""
import argparse
import hashlib
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

from config import environment
from database import Database
from research_data import statements

DIGEST = '9db9a12a513f9233592393a7fa117ee2bef5f79e87ca586d949b10fe6ff932ba'
PREFIX = '人民法院案例库参考案例（CaseReaderCN 整理版，待对照官方原文）'
PRIVATE = re.compile(r'(?<!\d)(?:1[3-9]\d{9}|[1-9]\d{5}(?:19|20)\d{9}[\dXx])(?!\d)')


def normalized(s):
    return re.sub(r'[\s()（）]', '', s or '')


def records(path, existing, stats):
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError('待核验的数据版本')
    con = sqlite3.connect(path.resolve().as_uri() + '?mode=ro&immutable=1', uri=True)
    con.row_factory = sqlite3.Row
    seen = set()
    numbers = set(re.findall(r'\d{4}-\d{2}-\d-\d{3}-\d{3}', existing))
    for d in con.execute('SELECT * FROM docs WHERE is_guiding=0 ORDER BY ref_no'):
        ref, title = d['ref_no'], d['title']
        no = normalized(d['case_no'])
        if not re.fullmatch(r'\d{4}-\d{2}-\d-\d{3}-\d{3}', ref):
            stats['编号待核'] += 1
            continue
        parts = defaultdict(list)
        section = ''
        lines = []
        for kind, text in con.execute('SELECT kind,text FROM paras WHERE doc_id=? ORDER BY idx', (d['id'],)):
            lines.append(text)
            if kind == 'h2':
                section = text
            else:
                parts[section].append(text)
        facts = '\n'.join(parts['基本案情'])
        holding = '\n'.join(parts['裁判要旨'])
        if not facts or not holding or not re.match(r'^\d{4}-', d['judge_date'] or ''):
            stats['字段待核'] += 1
            continue
        key = normalized(facts)[:120]
        if ref in numbers or (len(no) >= 10 and no.endswith('号') and no in existing) or key in existing or key in seen:
            stats['疑似重复'] += 1
            continue
        full = '\n'.join([title, '入库编号 ' + ref, *lines])
        if PRIVATE.search(full):
            stats['数字串待核'] += 1
            continue
        seen.add(key)
        stats[d['category']] += 1
        yield dict(source=PREFIX+' '+ref, cause_name=d['cause'], court_name=d['court'] or '',
                   case_year=d['judge_date'][:4], abstract=title+'\n'+facts, focus_points=holding,
                   judgment_result='\n'.join(parts['裁判结果']), full_text=full,
                   judgment_basis='\n'.join(x for x in parts['关联索引'] if '《' in x),
                   keywords=','.join(['参考案例', ref, d['keywords'] or '', d['case_no'] or '', title])[:256])
    con.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('database', type=Path)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    db = Database(environment())
    existing = normalized(db.execute("SELECT source,full_text FROM case_government"))
    stats = Counter()
    rows = list(records(args.database, existing, stats))
    print(len(rows), stats, flush=True)
    if args.apply:
        total = 0
        for i in range(0, len(rows), 300):
            result = db.execute('\n'.join(statements([], rows[i:i+300], upgrade=False)))
            total += int(result.split()[3])
            print('已新增', total, flush=True)


if __name__ == '__main__':
    main()
