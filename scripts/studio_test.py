"""Opt-in collaboration checks on a disposable local install."""
import unittest
from integration_test import register, call, ENV, TAG


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated', 'requires isolated services')
class StudioTest(unittest.TestCase):
    def test_participants_only_and_ordered_review(self):
        owner, first, second, other = [register("USER", suffix) for suffix in ('owner','first','second','other')]
        endpoint = '/user/studio'
        payload = dict(kind='CONTRACT', title='测试版本', brief='无业务数据的模拟审批',
                       first=dict(id=first['userId'], account=TAG+'first'),
                       second=dict(id=second['userId'], account=TAG+'second'))
        call(endpoint, owner, dict(payload, second=payload['first']), expected=400)
        call(endpoint, owner, dict(payload, first=dict(id=first['userId'],account='incorrect')),expected=400)
        flow = call(endpoint, owner, payload)
        path = endpoint+'/'+flow

        def notices(user, kind='BIZ_STUDIO'):
            return call('/user/notification/list', user, type=kind)['list']

        self.assertEqual([], notices(second))
        self.assertEqual([], notices(other))
        self.assertEqual(1, len(notices(first)))
        notice = notices(first)[0]
        self.assertNotIn(payload['title'], str(notice))
        self.assertNotIn(payload['brief'], str(notice))
        ref = notice['refId']
        self.assertEqual([], call(endpoint, other, ref=ref))
        self.assertEqual([], call(endpoint, second, view='TODO'))
        self.assertEqual([], call(endpoint, first, keyword='%'))
        self.assertEqual(flow, call(endpoint, first, view='TODO', ref=ref, keyword='版本')[0]['id'])
        self.assertEqual(flow, call(endpoint, owner, view='MINE')[0]['id'])
        call(endpoint, owner, view='invalid', expected=400)
        self.assertEqual([], call(endpoint, other))
        call(path, other, expected=404)
        self.assertEqual('FIRST', call(endpoint, first)[0]['stage'])
        step = dict(action='PASS',revision=1,note='已检查')
        for invalid in (second, owner, other):
            call(path,invalid,step,expected=409)
        call(path,first,step)
        call(path,first,step,expected=409)
        self.assertEqual([], call(endpoint, first, view='TODO'))
        self.assertEqual([ref], [m['refId'] for m in notices(second)])
        self.assertEqual(flow, call(endpoint, second, view='TODO')[0]['id'])
        self.assertEqual('SECOND',call(endpoint,second)[0]['stage'])
        call(path,second,dict(step,revision=2))
        self.assertEqual('DONE',call(endpoint,owner)[0]['stage'])
        self.assertEqual(2, len(notices(owner)))
        self.assertEqual(flow, call(endpoint, first, view='DONE')[0]['id'])
        self.assertEqual(3,len(call(path,owner)['events']))
        call(path,owner,dict(step,revision=3,action='CANCEL'))
        self.assertEqual([], call(endpoint, first, ref=ref))
        self.assertEqual(1, len(notices(second, 'BIZ_STUDIO_CLOSED')))
        self.assertEqual(1, len(notices(first, 'BIZ_STUDIO_CLOSED')))
        call(path,first,expected=404)
        self.assertEqual([],call(endpoint,second))
        path=endpoint+'/'+call(endpoint,owner,dict(payload,second=None))
        call(path,first,dict(step,action='RETURN'))
        self.assertEqual(1, len(call(endpoint, owner, view='RETURNED')))
        self.assertEqual(3, len(notices(owner)))
        self.assertEqual('RETURN',call(path,owner)['events'][-1]['action'])


if __name__ == '__main__':
    unittest.main()
