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
        self.assertEqual([], call(endpoint, other))
        call(path, other, expected=404)
        self.assertEqual('FIRST', call(endpoint, first)[0]['stage'])
        step = dict(action='PASS',revision=1,note='已检查')
        for invalid in (second, owner, other):
            call(path,invalid,step,expected=409)
        call(path,first,step)
        call(path,first,step,expected=409)
        self.assertEqual('SECOND',call(endpoint,second)[0]['stage'])
        call(path,second,dict(step,revision=2))
        self.assertEqual('DONE',call(endpoint,owner)[0]['stage'])
        self.assertEqual(3,len(call(path,owner)['events']))
        call(path,owner,dict(step,revision=3,action='CANCEL'))
        call(path,first,expected=404)
        self.assertEqual([],call(endpoint,second))
        path=endpoint+'/'+call(endpoint,owner,dict(payload,second=None))
        call(path,first,dict(step,action='RETURN'))
        self.assertEqual('RETURN',call(path,owner)['events'][-1]['action'])


if __name__ == '__main__':
    unittest.main()
