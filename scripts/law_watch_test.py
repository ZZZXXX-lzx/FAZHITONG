"""Opt-in isolated database + gateway test. Run user-service with LAW_WATCH_INTERVAL=2000."""
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

from database import Database
from integration_test import ENV, TAG, call, register


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated' and ENV.get('DB_HOST') == '127.0.0.1'
                     and ENV.get('DB_NAME', '').endswith('_test'), 'requires isolated local test schema')
class WatchTest(unittest.TestCase):
    def test_account_isolation_and_notifications(self):
        db = Database(ENV)
        owner, other = register('USER', 'watch'), register('USER', 'other')
        path = '/user/law-watch'
        title = TAG + '模拟订阅'
        law = int(db.execute(f"INSERT INTO regulation(title,status) VALUES('{title}','测试');SELECT LAST_INSERT_ID()"))
        add = path + '/' + str(law)

        def notices():
            return call('/user/notification/list', owner, type='BIZ_LAW')['list']

        call(add, expected=401, body={})
        call(add, owner, {})
        call(add, owner, {})
        rows = call(path, owner)
        self.assertEqual(1, len(rows))
        self.assertEqual([], call(path, other))
        self.assertEqual([], notices())
        remove = path + '/' + str(rows[0]['id'])
        call(remove, other, method='DELETE', expected=404)
        db.execute(f"INSERT INTO regulation(title,status,effective_date) VALUES('{title}','新版','2027-01-01')")
        for _ in range(25):
            if notices():
                break
            time.sleep(0.5)
        self.assertEqual([rows[0]['id']], [x['refId'] for x in notices()])
        self.assertNotIn(title, str(notices()))
        updated = call(path, owner)[0]
        self.assertEqual(rows[0]['summary'], updated['previousSummary'])
        self.assertIn('新版', updated['summary'])
        db.execute(f"INSERT INTO regulation_article(regulation_id,article_no,content) VALUES({law},'第一条','测试')")
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda _: call(path + '/check', owner, {}), range(3)))
        self.assertEqual(2, len(notices()))
        db.execute(f"UPDATE regulation_article SET content='修订' WHERE regulation_id={law}")
        call(path + '/check', owner, {})
        self.assertEqual(3, len(notices()))
        call(remove, owner, method='DELETE')
        self.assertEqual([], call(path, owner))
        db.execute(f"UPDATE regulation SET status='再次修订' WHERE id={law}")
        self.assertEqual(0, call(path + '/check', owner, {}))
        self.assertEqual(3, len(notices()))


if __name__ == '__main__':
    unittest.main()
