"""Run against an isolated local database and gateway only."""
import hashlib
import unittest
from secrets import token_hex
from unittest.mock import patch

import research_data as pack

import research_sync as worker
from library_sync import laws, sources
from database import Database
from integration_test import ENV, TAG, call, isolated_admin, register


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated' and ENV.get('DB_HOST') == '127.0.0.1'
                     and ENV.get('DB_NAME', '').endswith('_test'), 'requires isolated local test schema')
class QualityTest(unittest.TestCase):
    def test_access_and_duplicate_detection(self):
        db = Database(ENV)
        path = '/case/library/quality'
        call(path, expected=401)
        call(path, register('USER', 'quality'), expected=403)
        admin = isolated_admin()
        original = call(path, admin)
        ids = db.execute("INSERT INTO case_government(abstract,full_text,status) "
                         "VALUES ('质检甲','模拟重复质检正文',1),('质检乙','模拟重复质检正文',1);"
                         "SELECT LAST_INSERT_ID()")
        try:
            result = call(path, admin)
            self.assertEqual(original['counts']['activeCases'] + 2, result['counts']['activeCases'])
            reasons = {row['reason'] for row in result['issues']}
            self.assertIn('在架案例正文完全相同', reasons)
            self.assertIn('在架案例缺来源或正文', reasons)
            self.assertNotIn('模拟重复质检正文', str(result))
        finally:
            db.execute(f"DELETE FROM case_government WHERE id IN ({int(ids)},{int(ids)+1}) "
                       "AND full_text='模拟重复质检正文'")

    def test_verified_case_directory_and_matching_records(self):
        path = '/case/links'
        # The public endpoint never retrieves a user-supplied link or a withdrawn source.
        call(path + '/records', sourceUrl='https://example.invalid', expected=404)
        call(path, feed='invalid', expected=400)
        if ENV.get('FZT_TEST_LIBRARY') != '1':
            self.skipTest('requires the bundled library')
        stats = call('/case/stats')['linkCounts']
        self.assertEqual(sum(stats.values()), call(path, size=1)['total'])
        for feed in ('court', 'guidance', 'spp', 'procuratorial'):
            data = call(path, feed=feed, size=50)
            self.assertEqual(data['total'], stats[feed])
            row = next(r for r in data['list'] if r['coverage'] == 'INDEXED')
            self.assertGreater(row['linkedCount'], 0)
            records = call(path + '/records', sourceUrl=row['sourceUrl'], size=2)
            self.assertEqual(records['total'], row['linkedCount'])
            for entry in records['list']:
                self.assertNotIn('fullText', entry)
                detail = call('/case/' + str(entry['id']))
                self.assertEqual(detail['source'].partition('#')[0], row['sourceUrl'])
            call(path + '/records', sourceUrl=row['sourceUrl'] + '#case-1', expected=404)
        original = call(path, keyword='司法改革 案例选编', feed='court', size=100)
        row = next(r for r in original['list'] if r['coverage'] == 'ORIGINAL')
        self.assertEqual(row['linkedCount'], 0)
        call(path + '/records', sourceUrl=row['sourceUrl'], expected=404)
        link = call(path, feed='ipc', size=1)['list'][0]
        self.assertEqual(link['coverage'], 'LINK')
        call(path + '/records', sourceUrl=link['sourceUrl'], expected=404)

    def test_bad_case_links_and_incomplete_dates_are_hidden(self):
        db = Database(ENV)
        url = 'https://www.court.gov.cn/zixun/xiangqing/' + str(int(token_hex(8), 16))
        urls = [url + suffix for suffix in ('.html', '1.html', '2.html', '3.html', '4.html?x', '5.html')]
        db.execute("INSERT INTO library_sync_item(source_url,feed,title,state,review_reason,published_on) VALUES "
                   + ','.join(f"('{u}','{f}','{TAG} 索引','{s}','{r}',{d})"
                              for u,f,s,r,d in zip(urls,['court']*5+['spp'],
                                ['retired','pending','review','ok','ok','ok'],['','','REDIRECT','','',''],
                                ["'2026-01-03'"]*3+['NULL']+["'2026-01-03'"]*2)))
        try:
            self.assertEqual(0,call('/case/links',keyword=TAG)['total'])
            for u in urls:
                call('/case/links/records',sourceUrl=u,expected=404)
        finally:
            db.execute(f"DELETE FROM library_sync_item WHERE title='{TAG} 索引'")

    def test_admin_review_facets_and_idempotent_request(self):
        db, admin = Database(ENV), isolated_admin()
        path = '/case/library/reviews/'
        urls = [laws.DETAIL + token_hex(16) for _ in range(5)]
        body = {'sourceUrl': urls[0]}
        call(path + 'recheck', body=body, expected=401)
        call(path + 'recheck', register('USER', 'review'), body, expected=403)
        for invalid in ('', 'https://example.invalid/', urls[0] + '&id=1', urls[0].upper()):
            call(path + 'recheck', admin, {'sourceUrl': invalid}, expected=400)
        call(path + 'recheck', admin, body, expected=409)
        query = {'page': 1, 'keyword': TAG}
        call(path + 'search', admin, dict(query, reason='not valid'), expected=400)
        rows = [('local', 'DOC', 'review'), ('local', 'TITLE', 'review'), ('national', 'DOC', 'review'),
                ('court', None, 'review'), ('local', None, 'ok')]
        records = ','.join(f"('{url}','{feed}','{TAG} {i}','{state}',{repr(reason) if reason else 'NULL'})"
                           for i, (url, (feed, reason, state)) in enumerate(zip(urls, rows)))
        db.execute("INSERT INTO library_sync_item(source_url,feed,title,state,review_reason) VALUES " + records)
        try:
            for url in urls[3:]:
                call(path + 'recheck', admin, {'sourceUrl': url}, expected=409)
            search = lambda **args: call(path + 'search', admin, dict(query, **args))
            self.assertEqual(search()['reasonCounts'], {'DOC': 2, 'TITLE': 1, 'UNKNOWN': 1})
            filtered = search(feed='local', reason='DOC', page=10)
            self.assertEqual(filtered['counts'], {'local': 1, 'national': 1})
            self.assertEqual(filtered['reasonCounts'], {'DOC': 1, 'TITLE': 1})
            self.assertEqual((filtered['total'], filtered['page'], filtered['items'][0]['sourceUrl']), (1, 1, urls[0]))
            self.assertEqual(search(queuedOnly=True)['total'], 0)
            first = call(path + 'recheck', admin, body)
            again = call(path + 'recheck', admin, body)
            self.assertTrue(first['queued'])
            self.assertFalse(again['queued'])
            self.assertEqual(first['requestedAt'], again['requestedAt'])
            queued = search(queuedOnly=True)
            self.assertEqual(queued['total'], 1)
            self.assertEqual(queued['items'][0]['requestedAt'], first['requestedAt'])
            self.assertEqual(queued['items'][0]['reason'], 'DOC')
            self.assertEqual(search(reason='UNKNOWN')['items'][0]['sourceUrl'], urls[3])
            self.assertIn((urls[0], TAG + ' 0'), worker.review_candidates(db, 'local'))
        finally:
            db.execute(f"DELETE FROM library_sync_item WHERE title LIKE '{TAG} %'")

    def test_offline_repair_matches_exact_original_and_keeps_queued_request(self):
        db = Database(ENV)
        url = laws.DETAIL + token_hex(16)
        prefix = 'https://www.court.gov.cn/zixun/xiangqing/1.html#case-'
        # All fields must match, even after a manual edit to a non-displayed field.
        previous, batch = [], []
        for n in range(3):
            row = {field: TAG + str(n) for field in pack.CASE}
            row.update(source=prefix + token_hex(16), case_year='2026', abstract='原始摘录')
            checksum = hashlib.sha256('\0'.join(row[k] for k in pack.CASE).encode()).hexdigest()
            batch.append(dict(row, abstract='已核对摘录', prior_sha256=checksum))
            previous.append(dict(row, status=0 if n == 2 else 1))
        previous[1]['keywords'] = '人工编辑'
        fields = pack.CASE + ('status',)
        keys = ','.join("'" + row['source'] + "'" for row in previous)
        sql = 'SELECT id,abstract,keywords,status FROM case_government WHERE source IN (' + keys + ') ORDER BY id'
        old = dict(source_url=url, feed='local', title=TAG, state='ok')
        try:
            db.execute('\n'.join(pack.inserts('case_government', fields, [[r[k] for k in fields] for r in previous])))
            db.execute(f"""INSERT INTO library_sync_item(source_url,feed,title,state,review_reason,review_requested_at)
                           VALUES ('{url}','local','{TAG}','review','DOC',UTC_TIMESTAMP())""")
            before = [r.split('\t') for r in db.execute(sql).splitlines()]
            self.assertEqual(len(before), 3)
            expected = [row[:] for row in before]
            expected[0][1] = '已核对摘录'
            for count in (1, 0):
                with patch.object(pack, 'original_samples', return_value=([], [])):
                    result = db.execute('\n'.join(pack.statements([], batch, [old])))
                self.assertEqual(list(map(int, result.split())), [0, 0, 0, 0, 0, count])
                self.assertEqual([r.split('\t') for r in db.execute(sql).splitlines()], expected)
                self.assertEqual(db.execute("SELECT state,review_reason,review_requested_at IS NOT NULL "
                                           f"FROM library_sync_item WHERE source_url='{url}'"), 'review\tDOC\t1')
        finally:
            db.execute(f"DELETE FROM case_government WHERE source IN ({keys});"
                       f"DELETE FROM library_sync_item WHERE source_url='{url}' AND title='{TAG}'")

    def test_offline_append_only_for_exact_untouched_truncated_edition(self):
        db = Database(ENV)
        values, catalog = [], []
        for i in range(8):
            url = laws.DETAIL + token_hex(16)
            title = TAG + '末条核对' + str(i)
            item = laws.record(title, '地方性法规', '模拟机关', '2024-03-06', '2024-05-01', url,
                               [title, '第一条 甲。', '第二条 乙。', '第三条 丙。', '第四条 丁。'])
            values.append(dict(item, prior_article_count=2))
            catalog.append(dict(source_url=url, feed='local', title=title, state='ok'))
        keys = ','.join("'" + row['source_url'] + "'" for row in values)
        try:
            def publish(laws, items=()):
                with patch.object(pack, 'original_samples', return_value=([], [])):
                    return list(map(int, db.execute_stream(pack.statements(laws, [], items)).split()))
            original = [dict({k: row[k] for k in pack.LAW}, articles=row['articles'][:2]) for row in values]
            self.assertEqual(publish(original, catalog)[:3], [8, 0, 16])
            ids = [int(x) for x in db.execute(
                f"SELECT id FROM regulation WHERE source_url IN ({keys}) ORDER BY title").splitlines()]
            self.assertEqual(len(ids), 8)
            first = db.execute(f"SELECT id FROM regulation_article WHERE regulation_id={ids[0]} ORDER BY id")
            db.execute(f"""
                UPDATE regulation SET revision=2 WHERE id={ids[1]};
                UPDATE regulation_article SET revision=2 WHERE regulation_id={ids[2]};
                UPDATE regulation_article SET content='另有编辑' WHERE regulation_id={ids[3]};
                UPDATE regulation SET issuing_authority='人工维护' WHERE id={ids[4]};
                UPDATE regulation_article SET article_no='第三条',content='丙。'
                  WHERE regulation_id={ids[5]} AND article_no='第二条';
                UPDATE library_sync_item SET state='changed' WHERE source_url='{values[6]['source_url']}';
                DELETE FROM regulation_article WHERE regulation_id={ids[7]} AND article_no='第二条';
            """)
            self.assertEqual(publish(values)[:3], [0, 0, 2])
            self.assertEqual(publish(values), [0] * 6)
            result = db.execute(f"""SELECT r.revision,COUNT(a.id) FROM regulation r
                LEFT JOIN regulation_article a ON a.regulation_id=r.id
                WHERE source_url IN ({keys}) GROUP BY r.id ORDER BY r.title""")
            self.assertEqual(result.splitlines(), ['2\t4', '2\t2'] + ['1\t2'] * 5 + ['1\t1'])
            self.assertEqual(first, db.execute(f"SELECT id FROM regulation_article "
                                               f"WHERE regulation_id={ids[0]} ORDER BY id LIMIT 2"))
            self.assertEqual(db.execute(f"SELECT content FROM regulation_article "
                                        f"WHERE regulation_id={ids[0]} ORDER BY id DESC LIMIT 1"), "丁。")
        finally:
            db.execute(f"""DELETE a FROM regulation_article a JOIN regulation r ON r.id=a.regulation_id
                            WHERE r.source_url IN ({keys});
                            DELETE FROM regulation WHERE source_url IN ({keys});
                            DELETE FROM library_sync_item WHERE source_url IN ({keys})""")

    def test_worker_queue_cooldown_lease_and_publication(self):
        db, admin = Database(ENV), isolated_admin()
        # The offline suite normally has no worker rows. Never take over a running worker.
        feeds = set(db.execute("SELECT feed FROM library_sync_job").split())
        feed = next((f for f in ('national', 'local') if f not in feeds), None)
        if not feed:
            self.skipTest('requires an isolated database without scheduled law workers')
        key, title = token_hex(16), TAG + ' 版次验证'
        url = laws.DETAIL + key
        path = '/case/library/reviews/recheck'
        db.execute(f"""INSERT INTO library_sync_job(feed,state,next_check)
            VALUES ('{feed}','success',DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 DAY));""")
        try:
            db.execute(f"""INSERT INTO library_sync_item(source_url,feed,title,state)
                        VALUES ('{url}','{feed}','{title}','review')""")
            self.assertNotIn(feed, worker.due(db))
            call(path, admin, {'sourceUrl': url})
            self.assertIn(feed, worker.due(db))
            for condition in ('last_attempt=UTC_TIMESTAMP()', 'last_attempt=NULL,failures=1',
                              'failures=0,lease_until=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)'):
                db.execute(f"UPDATE library_sync_job SET {condition} WHERE feed='{feed}'")
                self.assertNotIn(feed, worker.due(db))
                self.assertIsNone(worker.acquire(db, feed))
            db.execute(f"UPDATE library_sync_job SET lease_until=NULL WHERE feed='{feed}'")
            lease = worker.acquire(db, feed)
            self.assertTrue(lease)
            self.assertIsNone(worker.acquire(db, feed))
            changes = sources.Changes()
            changes.mark(feed, url, title, 'review', 'TITLE')
            self.assertEqual(worker.publish(db, feed, lease, changes), (0, 0))
            result = db.execute("SELECT review_reason,review_requested_at IS NULL FROM library_sync_item "
                                f"WHERE source_url='{url}'")
            self.assertEqual(result, 'TITLE\t1')
            call(path, admin, {'sourceUrl': url})
            old = sources.Changes()
            old.mark(feed, url, title, 'review')
            worker.publish(db, feed, lease, old)
            self.assertEqual(worker.review_candidates(db, feed)[0], (url, title))
            changes.laws.append(laws.record(title, '法律', '测试机关', '2026-01-02', '2026-01-03', url,
                                            [title, '第一条　模拟第一条。', '第二条　模拟第二条。']))
            changes.mark(feed, url, title)
            self.assertEqual(worker.publish(db, feed, lease, changes), (1, 2))
            self.assertEqual(worker.publish(db, feed, lease, changes), (0, 0))
            state = db.execute("SELECT state,review_reason IS NULL,review_requested_at IS NULL "
                               f"FROM library_sync_item WHERE source_url='{url}'")
            self.assertEqual(state, 'ok\t1\t1')
            call(path, admin, {'sourceUrl': url}, expected=409)
        finally:
            db.execute(f"""DELETE a FROM regulation_article a JOIN regulation r ON a.regulation_id=r.id
                         WHERE r.source_url='{url}' AND r.title='{title}';
                         DELETE FROM regulation WHERE source_url='{url}' AND title='{title}';
                         DELETE FROM library_sync_item WHERE source_url='{url}' AND title='{title}';
                         DELETE FROM library_sync_job WHERE feed='{feed}';""")


if __name__ == '__main__':
    unittest.main()
