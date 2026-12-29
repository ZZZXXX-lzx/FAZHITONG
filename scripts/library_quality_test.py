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
        practice = call(path, keyword='司法改革 案例选编', feed='court', size=100)
        topic_row = next(r for r in practice['list'] if r['coverage'] == 'TOPIC_PRACTICE')
        self.assertEqual(topic_row['linkedCount'], 0)
        call(path + '/records', sourceUrl=topic_row['sourceUrl'], expected=404)
        ip = call(path, keyword='知识产权 100件', feed='court', size=100)
        ip_row = next(r for r in ip['list'] if r['coverage'] == 'TOPIC_IP')
        self.assertEqual(ip_row['linkedCount'], 0)
        call(path + '/records', sourceUrl=ip_row['sourceUrl'], expected=404)
        original = call(path, keyword='消费者维权', feed='court', size=100)
        row = next(r for r in original['list'] if r['coverage'] == 'ORIGINAL')
        self.assertEqual(row['linkedCount'], 0)
        call(path + '/records', sourceUrl=row['sourceUrl'], expected=404)
        link = call(path, feed='ipc', size=1)['list'][0]
        self.assertEqual(link['coverage'], 'LINK')
        call(path + '/records', sourceUrl=link['sourceUrl'], expected=404)

    def test_index_coverage_filters_match_bundled_topics(self):
        path = '/case/links'
        call(path, coverage='invalid', expected=400)
        if ENV.get('FZT_TEST_LIBRARY') != '1':
            self.skipTest('requires the bundled library')
        for coverage, count in [('batch', 1151), ('practice', 16), ('ip', 6), ('original', 8), ('listed', 5786)]:
            subset = call(path, coverage=coverage, size=50)
            self.assertEqual(subset['total'], count)
            if coverage in ('ip', 'practice', 'original'):
                expected = 'ORIGINAL' if coverage == 'original' else 'TOPIC_' + coverage.upper()
                self.assertEqual({item['coverage'] for item in subset['list']}, {expected})
        self.assertEqual(0, call(path, coverage='ip', feed='spp')['total'])
        self.assertEqual(2, call(path, coverage='practice', feed='court', year='2024', keyword='金融借贷')['total'])
        for term, count in [('信息化技术助力', 5), ('加强侦查监督', 13), ('依法惩治危害国家安全犯罪', 4)]:
            rows = call(path, keyword=term, feed='spp', coverage='batch')['list']
            self.assertTrue(any(r['linkedCount'] == count for r in rows), term)

    def test_law_and_interpretation_are_separate_even_with_shorthand(self):
        if ENV.get('FZT_TEST_LIBRARY') != '1':
            self.skipTest('requires the bundled library')
        path = '/case/regulation/search'
        for name in ('刑事诉讼法第655条', '刑诉法第655条'):
            self.assertEqual(call(path, keyword=name, titleOnly='true')['total'], 0)
        for key, kind, count in [('刑诉法解释655', '刑事', 1), ('民诉法解释第47条', '民事', 3), ('行诉法解释第163条', '行政', 1)]:
            page = call(path, keyword=key, titleOnly='true')
            self.assertEqual(page['total'], count)
            self.assertEqual({r['title'] for r in page['list']}, {'最高人民法院关于适用《中华人民共和国' + kind + '诉讼法》的解释'})
            self.assertTrue(all(len(r['matchArticles']) == 1 for r in page['list']))
        self.assertEqual(call(path, keyword='刑事诉讼法解释', lawType='法律')['total'], 0)

    def test_article_substrings_keep_literal_wildcards_and_multi_term_matches(self):
        db = Database(ENV)
        prefix = '文内检索' + token_hex(5)
        base = int(db.execute(f"INSERT INTO regulation(title) VALUES ('{prefix}甲'),('{prefix}乙');SELECT LAST_INSERT_ID()"))
        try:
            db.execute(f"INSERT INTO regulation_article(regulation_id,article_no,content) VALUES "
                       f"({base},'第一条','{prefix}甲%_!乙'),({base},'第二条','分段命中'),"
                       f"({base+1},'第一条','{prefix}甲ZZ!乙分段命中')")
            key = prefix + '甲%_!乙 分段命中'
            page = call('/case/regulation/search', keyword=key)
            self.assertEqual([row['title'] for row in page['list']], [prefix + '甲'])
            self.assertEqual(len(page['list'][0]['matchArticles']), 2)
            self.assertEqual(call('/case/regulation/search', keyword=key, titleOnly='true')['total'], 0)
            view = call('/case/regulation/maintenance', isolated_admin(), keyword=key, issue='ALL')
            self.assertEqual(view['counts']['total'], 1)
            self.assertEqual(view['records']['list'][0]['title'], prefix + '甲')
        finally:
            db.execute(f"DELETE a FROM regulation_article a JOIN regulation r ON r.id=a.regulation_id "
                       f"WHERE r.id IN ({base},{base+1}) AND r.title LIKE '{prefix}%';"
                       f"DELETE FROM regulation WHERE id IN ({base},{base+1}) AND title LIKE '{prefix}%'")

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
        query = {'page': 1, 'keyword': TAG}
        call(path + 'export', body=query, expected=401)
        call(path + 'export', register('USER', 'reviewexp'), query, expected=403)
        call(path + 'recheck', body=body, expected=401)
        call(path + 'recheck', register('USER', 'review'), body, expected=403)
        for invalid in ('', 'https://example.invalid/', urls[0] + '&id=1', urls[0].upper()):
            call(path + 'recheck', admin, {'sourceUrl': invalid}, expected=400)
        call(path + 'recheck', admin, body, expected=409)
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
            exported = call(path + 'export', admin, dict(query, feed='local', reason='DOC'))
            self.assertEqual((exported['total'], exported['truncated']), (1, False))
            self.assertEqual(exported['items'][0]['sourceUrl'], urls[0])
            self.assertIn((urls[0], TAG + ' 0'), worker.review_candidates(db, 'local'))
            queued_export = call(path + 'export', admin, dict(query, queuedOnly=True))
            self.assertEqual(queued_export['items'], queued['items'])
            self.assertEqual(call(path + 'export', admin, dict(query, feed='court', reason='DOC'))['items'], [])
            call(path + 'export', admin, dict(query, reason='not valid'), expected=400)
        finally:
            db.execute(f"DELETE FROM library_sync_item WHERE title LIKE '{TAG} %'")

    def test_export_has_stable_order_and_explicit_truncation(self):
        db, admin = Database(ENV), isolated_admin()
        prefix = TAG + ' exportcap '
        query = {'keyword': prefix.strip(), 'reason': 'DOC', 'feed': 'national', 'page': 1}
        try:
            for n in range(0, 2001, 100):
                values = ','.join(f"('{laws.DETAIL + token_hex(16)}','national','{prefix}{i}','review','DOC')"
                                  for i in range(n, min(2001, n + 100)))
                db.execute("INSERT INTO library_sync_item(source_url,feed,title,state,review_reason) VALUES " + values)
            path = '/case/library/reviews/'
            page = call(path + 'search', admin, query)
            exported = call(path + 'export', admin, query)
            self.assertEqual((exported['total'], exported['truncated']), (2001, True))
            self.assertEqual(len({r['sourceUrl'] for r in exported['items']}), 2000)
            self.assertEqual(exported['items'][:page['size']], page['items'])
        finally:
            db.execute(f"DELETE FROM library_sync_item WHERE title LIKE '{prefix}%'")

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
