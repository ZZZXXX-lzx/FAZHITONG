"""Isolated gateway test. Set CASE_FOLLOW_DELAY and CASE_FOLLOW_INTERVAL to 2000 on case-service."""
from concurrent.futures import ThreadPoolExecutor
import time
import unittest

from database import Database
from integration_test import ENV, TAG, call, register


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated' and ENV.get('DB_HOST') == '127.0.0.1'
                     and ENV.get('DB_NAME', '').endswith('_test'), 'requires isolated local test schema')
class FollowTest(unittest.TestCase):
    def test_changes(self):
        db = Database(ENV)
        user, other = register('USER', 'follow'), register('USER', 'observer')
        path = '/case/follow'
        call(path, expected=401)
        cid = db.execute("INSERT INTO case_government(abstract,status) VALUES('模拟单篇案例',1);SELECT LAST_INSERT_ID()")
        start = path + '/case/' + str(cid)
        fid = call(start, user, {})
        target = path + '/' + str(fid)
        self.assertEqual([], call(path, other))
        self.assertFalse(call(target, other, method='DELETE'))
        self.assertFalse(call(target + '/check', user, {}))
        db.execute(f"UPDATE case_government SET full_text='模拟修订',judgment_result='模拟结果',source='模拟来源' WHERE id={cid}")
        self.assertEqual(fid, call(start, user, {}))
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(lambda _: call(target + '/check', user, {}), range(4)))
        self.assertEqual([], call(target, other))
        event, = call(target, user)
        self.assertEqual('CHANGED', event['kind'])
        self.assertEqual('source,full_text,judgment_result', event['changedFields'])
        self.assertEqual([], call(path + '/timeline', other))
        self.assertEqual(0, call(path + '/check-all', other, {}))
        change, = call(path + '/timeline', user)
        self.assertEqual(fid, change['followId'])
        self.assertEqual(event['changedFields'], change['changedFields'])
        self.assertNotIn('模拟修订', str(change))
        read = target + '/read/' + str(event['id'])
        self.assertEqual(0, call(read, other, {}))
        self.assertEqual(1, call(read, user, {}))
        db.execute(f'UPDATE case_government SET status=0 WHERE id={cid}')
        self.assertIsNone(call(path, user)[0]['summary'])
        call(start, other, {}, expected=404)
        for _ in range(25):
            if call(path, user)[0]['unread']:
                break
            time.sleep(.4)
        db.execute(f'UPDATE case_government SET status=1 WHERE id={cid}')
        call(path + '/check-all', user, {})
        self.assertEqual(['RESTORED','REMOVED','CHANGED'], [e['kind'] for e in call(target, user)])
        self.assertEqual(3, len(call('/user/notification/list', user, type='BIZ_CASE_UPDATE')['list']))
        db.execute(f'UPDATE case_follow SET field_stamps=NULL WHERE id={fid}')
        self.assertEqual(0, call(path + '/check-all', user, {}))
        self.assertEqual(3, len(call(path + '/timeline', user)))
        db.execute(f"UPDATE case_government SET abstract='模拟摘要' WHERE id={cid}")
        call(path + '/check-all', user, {})
        self.assertEqual('abstract', call(path + '/timeline', user)[0]['changedFields'])
        self.assertEqual(1, call(target, user, method='DELETE'))
        self.assertEqual([], call(path + '/timeline', user))
        self.assertEqual([], call(path, user))
        self.assertEqual('0', str(db.execute(f'SELECT COUNT(*) FROM case_follow_event WHERE follow_id={fid}')))
        db.execute(f"INSERT INTO case_government(abstract,status) VALUES('模拟追踪样本',1);SELECT LAST_INSERT_ID()")


if __name__ == '__main__':
    unittest.main()
