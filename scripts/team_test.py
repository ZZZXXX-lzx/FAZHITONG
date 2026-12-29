"""Cross-account checks for team workflows. Run only against isolated services."""
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4

from board_test import BOARD, notices, recipient
from integration_test import ENV, business_date, call, register

TEAM = BOARD + '/members'
ROSTER = BOARD + '/roster'
BATCH = BOARD + '/batch'
REPORT = BOARD + '/workload'


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated', 'requires isolated services')
class TeamTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.agent, cls.reviewer, cls.other = [register('USER', label) for label in ['agent', 'review', 'other']]
        cls.a = recipient(cls.agent, 'agent')
        cls.r = recipient(cls.reviewer, 'review')

    def setUp(self):
        self.owner = register('USER', 'o' + uuid4().hex[:7])
        self.invite = dict(member=self.a, label='发起人私人备注', duty='HANDLER')
        self.yesterday = (business_date() - timedelta(days=1)).isoformat()
        self.today = business_date().isoformat()

    def accept(self, account, invite):
        mid = call(TEAM, self.owner, invite)
        call(f'{TEAM}/{mid}', account, dict(action='ACCEPT', revision=1))
        return mid

    def task(self):
        task = call(BOARD, self.owner, dict(caseName='模拟分工', title='模拟任务', handler=self.a, reviewer=self.r,
                                             due=self.yesterday))
        return f'{BOARD}/{task}'

    def test_team_roles_visibility_and_withdrawals(self):
        call(TEAM, expected=401)
        call(ROSTER, expected=401)
        call(TEAM, self.owner, dict(self.invite, member=dict(self.a, account='wrong')), expected=400)
        mid = call(TEAM, self.owner, self.invite)
        path = f'{TEAM}/{mid}'
        call(TEAM, self.owner, self.invite, expected=409)
        incoming = call(TEAM, self.agent, incoming='true', state='INVITED')
        self.assertIn(mid, [i['id'] for i in incoming['items']])
        self.assertNotIn('label', str(incoming))
        self.assertTrue(call(TEAM, self.agent, focus=mid)['incoming'])
        self.assertFalse(call(TEAM, self.owner, focus=mid)['incoming'])
        call(TEAM, self.other, focus=mid, expected=404)
        self.assertGreaterEqual(call(BOARD, self.agent)['stats']['teamPending'], 1)
        self.assertNotIn('私人备注', str(notices(self.agent, 'TEAM')))
        self.assertTrue(any(i['refId'] == mid for i in notices(self.agent, 'TEAM')))
        self.assertEqual([], call(ROSTER, self.owner))
        call(path, self.owner, dict(action='ACCEPT', revision=1), expected=403)
        call(path, self.other, dict(action='ACCEPT', revision=1), expected=404)
        base = dict(caseName='未公开案件', title='未公开事项', handlerMember=mid)
        call(BOARD, self.owner, base, expected=400)
        call(path, self.agent, dict(action='ACCEPT', revision=1))
        call(path, self.owner, dict(action='REMOVE', revision=1), expected=409)
        roster = call(ROSTER, self.owner)
        self.assertEqual(self.invite['label'], roster[0]['label'])
        self.assertNotIn(self.a['account'], str(roster))
        self.assertEqual([], call(ROSTER, self.other))
        call(BOARD, self.other, base, expected=400)
        call(BOARD, self.owner, dict(base, handler=self.a), expected=400)
        call(BOARD, self.owner, dict(base, handlerMember=None, reviewerMember=mid), expected=400)
        existing = call(BOARD, self.owner, base)
        call(path, self.owner, dict(action='EDIT', revision=2, label='内部备注', duty='BOTH'))
        self.assertEqual([], call(ROSTER, self.owner))
        call(path, self.agent, dict(action='ACCEPT', revision=3))
        call(BOARD, self.owner, dict(base, reviewerMember=mid), expected=400)
        call(path, self.agent, dict(action='LEAVE', revision=4))
        call(BOARD, self.owner, base, expected=400)
        call(BOARD, self.owner, dict(base, handlerMember=None, handler=self.a), expected=400)
        self.assertEqual('OFFERED', call(f'{BOARD}/{existing}', self.agent)['stage'])
        self.assertEqual(mid, call(TEAM, self.owner, self.invite))
        call(path, self.agent, dict(action='ACCEPT', revision=1), expected=409)
        call(path, self.agent, dict(action='DECLINE', revision=6))
        self.assertEqual('DECLINED', call(TEAM, self.owner, state='PAST')['items'][0]['state'])

    def test_batch_rolls_back_case_tasks_and_messages(self):
        handler = self.accept(self.agent, self.invite)
        reviewer = self.accept(self.reviewer, dict(member=self.r, label='复核员', duty='REVIEWER'))
        first = dict(title='同一批事务', handlerMember=handler, reviewerMember=reviewer, brief='保密')
        batch = dict(requestId=str(uuid4()), caseName='整批回滚', items=[first, dict(first, due='错误')])
        prior = len(notices(self.agent))
        call(BATCH, self.owner, batch, expected=400)
        self.assertEqual(0, call(BOARD, self.owner)['stats']['total'])
        self.assertFalse(call(BOARD + '/cases', self.owner)['items'])
        self.assertEqual(prior, len(notices(self.agent)))
        batch['items'][1]['due'] = self.today
        result = call(BATCH, self.owner, batch)
        self.assertFalse(result['replayed'])
        self.assertEqual(2, len(result['taskIds']))
        self.assertEqual(1, call(BOARD, self.owner)['stats']['cases'])
        self.assertEqual(2, call(BOARD, self.agent, caseId=result['caseId'])['stats']['total'])
        self.assertEqual(0, call(BOARD, self.reviewer, caseId=result['caseId'])['stats']['total'])
        call(BATCH, self.other, dict(batch, caseId=result['caseId'], items=[dict(title='非法追加')]), expected=404)
        call(BATCH, self.owner, dict(batch, items=[first]), expected=409)
        call(BATCH, self.owner, dict(batch, requestId=str(uuid4()), items=[first] * 31), expected=400)
        call(f'{TEAM}/{handler}', self.owner, dict(revision=2, action='REMOVE'))
        self.assertTrue(call(BATCH, self.owner, batch)['replayed'])
        call(BATCH, self.owner, dict(batch, requestId=str(uuid4())), expected=400)

    def test_concurrent_duplicate_batch_only_creates_one_receipt(self):
        batch = dict(requestId=str(uuid4()), caseName='并发回执', items=[dict(title=f'待办{i}') for i in range(30)])
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: call(BATCH, self.owner, batch), range(4)))
        self.assertEqual(1, sum(not row['replayed'] for row in results))
        self.assertEqual(1, len(set(tuple(row['taskIds']) for row in results)))
        self.assertEqual(30, call(BOARD, self.owner)['stats']['total'])
        self.assertEqual(30, call(REPORT, self.owner)['totals']['pending'])
        self.assertEqual(30, call(REPORT, self.owner)['people'][0]['toHandle'])
        second = call(BATCH, self.owner, dict(batch, requestId=str(uuid4()), caseId=results[0]['caseId']))
        self.assertEqual(results[0]['caseId'], second['caseId'])
        self.assertEqual(60, call(REPORT, self.owner)['totals']['total'])

    def test_reply_confirmation_and_second_return(self):
        path = self.task()
        issues = path + '/issues'
        call(issues, self.agent, expected=404)
        call(path, self.agent, dict(revision=1, action='ACCEPT'))
        call(path, self.agent, dict(revision=2, action='SUBMIT', note='首轮'))
        call(path, self.reviewer, dict(revision=3, action='RETURN', note='补充', issues=['甲', '甲']), expected=400)
        call(path, self.reviewer, dict(revision=3, action='RETURN', note='补充', issues=['甲', '乙']))
        received = call(issues, self.agent)
        a, b = [f"{issues}/{row['id']}" for row in received['items']]
        self.assertEqual(2, received['counts']['unanswered'])
        self.assertEqual(1, len(call(BOARD, self.owner, view='ISSUES')['items']))
        call(a, self.owner, dict(revision=4, action='REPLY', note='冒答'), expected=403)
        call(a, self.agent, dict(revision=4, action='REPLY', note='已核对'))
        call(b, self.agent, dict(revision=4, action='REPLY', note='过时'), expected=409)
        call(path, self.agent, dict(revision=5, action='SUBMIT', note='漏了一条'), expected=409)
        call(b, self.agent, dict(revision=5, action='REPLY', note='已补充'))
        call(path, self.agent, dict(revision=6, action='SUBMIT', note='二轮'))
        call(path, self.reviewer, dict(revision=7, action='APPROVE', note='尚未确认'), expected=409)
        call(a, self.reviewer, dict(revision=7, action='RESOLVE'))
        call(b, self.reviewer, dict(revision=8, action='REVISE', note='请补页码'))
        self.assertEqual('RETURNED', call(path, self.agent)['stage'])
        self.assertEqual('请补页码', call(issues, self.agent)['items'][0]['feedback'])
        call(a, self.agent, dict(revision=9, action='REPLY', note='已确认'), expected=403)
        call(b, self.agent, dict(revision=9, action='REPLY', note='第3页'))
        call(path, self.agent, dict(revision=10, action='SUBMIT', note='三轮'))
        call(b, self.reviewer, dict(revision=11, action='RESOLVE', note='通过'))
        call(path, self.reviewer, dict(revision=12, action='APPROVE', note='完成'))
        self.assertEqual(2, len(call(issues, self.owner, resolved='true')['items']))
        self.assertEqual(0, len(call(BOARD, self.owner, view='ISSUES')['items']))
        self.assertEqual(2, call(REPORT, self.owner)['totals']['returnCount'])
        self.assertIn('已补充', str(call(path, self.owner)['history']))
        call(path, self.owner, dict(revision=13, action='CANCEL', note='停止访问'))
        call(issues, self.agent, expected=404)
        call(issues, self.reviewer, expected=404)


    def test_time_privacy_aggregation_and_correction(self):
        path = self.task()
        case_id = call(path, self.owner)['caseId']
        log = path + '/effort'
        call(REPORT, self.other, caseId=case_id, expected=404)
        call(REPORT, self.owner, expected=400, **{'from': self.today, 'to': self.yesterday})
        call(log, self.agent, expected=404)
        call(path, self.agent, dict(revision=1, action='ACCEPT'))
        call(log, self.agent, dict(revision=2, date=self.today, minutes=-1), expected=400)
        call(log, self.agent, dict(revision=2, date=(business_date() + timedelta(days=1)).isoformat(),
                                   minutes=1), expected=400)
        first = call(log, self.agent, dict(revision=2, date=self.yesterday, minutes=33, note='仅发起人与本人可见'))
        call(log, self.agent, dict(revision=2, date=self.yesterday, minutes=33), expected=409)
        call(path, self.agent, dict(revision=3, action='SUBMIT', note='首轮'))
        call(log, self.reviewer, dict(revision=4, date=self.today, minutes=12, note='私有复核记录'))
        call(log, self.owner, dict(revision=5, date=self.today, minutes=10))
        call(REPORT, self.reviewer, caseId=case_id, expected=404)
        call(REPORT, self.agent, caseId=case_id, expected=404)
        self.assertEqual(0, call(REPORT, self.agent)['totals']['total'])
        self.assertNotIn('仅发起人', str(call(path, self.reviewer)))
        self.assertNotIn('私有复核', str(call(path, self.agent)))
        self.assertEqual(33, call(log, self.agent)['minutes'])
        self.assertEqual(55, call(log, self.owner)['minutes'])
        call(f'{log}/{first}', self.owner, method='DELETE', revision=6, expected=404)
        call(f'{log}/{first}', self.reviewer, method='DELETE', revision=6, expected=404)
        call(path, self.reviewer, dict(revision=6, action='RETURN', note='补证', issues=['甲','乙','丙']))
        report = call(REPORT, self.owner, caseId=case_id)
        self.assertEqual(1, report['totals']['pending'])
        self.assertEqual(3, report['totals']['unanswered'])
        self.assertEqual(55, report['totals']['minutes'])
        self.assertEqual(3, report['totals']['entries'])
        self.assertEqual(55, sum(row['minutes'] for row in report['people']))
        self.assertEqual(1, sum(row['late'] for row in report['people']))
        self.assertEqual(3, sum(row['unanswered'] for row in report['people']))
        self.assertNotIn('私有复核', str(report))
        self.assertNotIn('补证', str(report))
        recent = call(REPORT, self.owner, **{'from': self.today, 'to': self.today})
        self.assertEqual(22, recent['cases']['items'][0]['minutes'])
        self.assertEqual(22, recent['totals']['minutes'])
        self.assertEqual(1, recent['totals']['late'])
        self.assertEqual(33, call(REPORT, self.owner, to=self.yesterday)['totals']['minutes'])
        call(f'{log}/{first}', self.agent, method='DELETE', revision=7)
        call(f'{log}/{first}', self.agent, method='DELETE', revision=8, expected=404)
        self.assertTrue(call(log, self.agent)['items'][0]['voided'])
        self.assertEqual(22, call(REPORT, self.owner)['totals']['minutes'])
        call(path, self.owner, dict(revision=8, action='CANCEL', note='撤回'))
        call(log, self.reviewer, expected=404)
        ended = call(REPORT, self.owner)['totals']
        self.assertEqual((0, 0, 1, 22), (ended['pending'], ended['unanswered'], ended['closed'], ended['minutes']))

    def test_daily_limit_across_concurrent_tasks(self):
        receipt = call(BATCH, self.owner, dict(requestId=str(uuid4()), caseName='时间上限',
                                               items=[dict(title='一'), dict(title='二')]))
        paths = [f'{BOARD}/{n}/effort' for n in receipt['taskIds']]
        def write(path):
            return call(path, self.owner, dict(revision=1, date=self.today, minutes=800), expected=(200,400))
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(write, paths))
        self.assertIn(400, results)
        self.assertEqual(800, call(REPORT, self.owner)['totals']['minutes'])

    def test_person_worklist_is_scoped_to_the_case_owner(self):
        path = self.task()
        owned = call(path, self.owner)['caseId']
        other = call(BOARD, self.other, dict(caseName='不可交叉', title='相同经办', handler=self.a))
        call(BOARD, self.owner, dict(caseName='独立案件', title='另一项', handler=self.a))
        def work(user, who, pending=True, case=None):
            return call(BOARD + '/search', user, dict(memberId=who['userId'], pendingOnly=pending,
                                                       caseId=case, page=1))['items']
        self.assertEqual(2, len(work(self.owner, self.agent)))
        self.assertEqual(1, len(work(self.owner, self.agent, case=owned)))
        self.assertEqual([], work(self.agent, self.agent))
        self.assertEqual([other], [row['id'] for row in work(self.other, self.agent)])
        call(path, self.agent, dict(revision=1, action='ACCEPT'))
        call(path, self.agent, dict(revision=2, action='SUBMIT', note='经办结果'))
        self.assertEqual(1, len(work(self.owner, self.agent)))
        self.assertEqual(2, len(work(self.owner, self.agent, False)))
        self.assertEqual(1, len(work(self.owner, self.reviewer)))
        self.assertEqual([], work(self.other, self.reviewer))
        call(BOARD + '/search', self.owner, dict(pendingOnly=True, page=1), expected=400)

    def test_workload_and_detail_page_boundaries(self):
        for n in range(21):
            call(BOARD, self.owner, dict(title=f'办案事项{n}', caseName=f'工作量分组{n}'))
        result = call(REPORT, self.owner)
        self.assertEqual((21, 21), (result['totals']['total'], result['totals']['cases']))
        self.assertTrue(result['cases']['more'])
        self.assertEqual(20, len(result['cases']['items']))
        self.assertEqual(1, len(call(REPORT, self.owner, page=2)['cases']['items']))
        task = call(BOARD, self.owner)['items'][0]['id']
        log = f'{BOARD}/{task}/effort'
        for rev in range(1,22):
            call(log, self.owner, dict(revision=rev, date=self.today, minutes=2))
        self.assertEqual(42, call(log, self.owner, page=2)['minutes'])
        self.assertEqual(1, len(call(log, self.owner, page=2)['items']))
        self.assertEqual(42, call(REPORT, self.owner)['totals']['minutes'])


if __name__ == '__main__':
    unittest.main()
