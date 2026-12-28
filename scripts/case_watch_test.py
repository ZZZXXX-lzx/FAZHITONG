"""Isolated gateway test. Set CASE_WATCH_DELAY and CASE_WATCH_INTERVAL to 2000 on case-service."""
from concurrent.futures import ThreadPoolExecutor
import time
import unittest

from database import Database
from integration_test import ENV, TAG, call, register


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated' and ENV.get('DB_HOST') == '127.0.0.1'
                     and ENV.get('DB_NAME', '').endswith('_test'), 'requires isolated local test schema')
class CaseWatchTest(unittest.TestCase):
    def test_personal_matches(self):
        db = Database(ENV)
        user, other = register('USER', 'casewatch'), register('USER', 'othercase')
        path, saved = '/case/watch', '/user/saved-searches'

        def seed(year='2026', text='模拟借款'):
            return int(db.execute("INSERT INTO case_government(case_year,abstract,status) "
                                  f"VALUES('{year}','{TAG}{text}',1);SELECT LAST_INSERT_ID()"))

        def messages():
            return call('/user/notification/list', user, type='BIZ_CASE_MATCH')['list']

        seed()
        call(path, expected=401)
        call(saved, user, dict(name='模拟追踪', kind='cases', filters=dict(keyword=TAG, caseYear='2026')))
        sid = call(saved, user, kind='cases')[0]['id']
        start = path + '/search/' + str(sid)
        call(start, other, {}, expected=404)
        wid = call(start, user, {})
        self.assertEqual(wid, call(start, user, {}))
        watch = path + '/' + str(wid)
        call(watch, other, expected=404)
        call(watch + '/check', other, {}, expected=404)
        call(watch, other, method='DELETE', expected=404)
        self.assertEqual([], call(path, other))
        seed('2021')
        self.assertEqual(0, call(watch + '/check', user, {}))
        self.assertEqual([], messages())
        first = seed()
        for _ in range(30):
            if messages():
                break
            time.sleep(.5)
        self.assertEqual([wid], [n['refId'] for n in messages()])
        self.assertNotIn(TAG, str(messages()))
        self.assertEqual([first], [r['id'] for r in call(watch, user)])
        call(watch + '/read', other, [first])
        self.assertEqual(1, call(path, user)[0]['unread'])
        call(watch + '/read', user, [first])
        self.assertEqual([], call(watch, user, unread='true'))
        second = seed()
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda _: call(watch + '/check', user, {}), range(3)))
        self.assertEqual(2, len(messages()))
        db.execute(f'UPDATE case_government SET status=0 WHERE id={first}')
        self.assertEqual([second], [r['id'] for r in call(watch, user)])
        self.assertEqual(1, call(path, user)[0]['total'])
        call(watch, user, method='DELETE')
        call(watch, user, expected=404)
        self.assertNotEqual(wid, call(start, user, {}))
        call(saved + '/' + str(sid), user, method='DELETE')
        self.assertEqual([], call(path, user))


if __name__ == '__main__':
    unittest.main()
