"""Owner-controlled task handover, permissions and receipts on an isolated gateway and database."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import unittest
from uuid import uuid4

from board_test import BOARD, notices, recipient
from integration_test import ENV, business_date, call, register

BASE = BOARD + '/handover'
PEOPLE = BASE + '/people'
TASKS = BASE + '/tasks'
RECEIPTS = BASE + '/receipts'


def search(endpoint, account=None, *, expected=200, **params):
    return call(endpoint, account, params, expected=expected)


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated', 'requires isolated services')
class HandoverTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.agent, cls.checker, cls.next, cls.outside = [
            register('USER', key) for key in ('agent', 'check', 'next', 'out')
        ]
        cls.a = recipient(cls.agent, 'agent')
        cls.r = recipient(cls.checker, 'check')
        cls.n = recipient(cls.next, 'next')
        cls.today = business_date().isoformat()

    def setUp(self):
        self.owner = register('USER', 'o' + uuid4().hex[:7])

    def join(self, account, record, duty='BOTH', accept=True):
        path = BOARD + '/members'
        mid = call(path, self.owner, dict(member=record, label='仅发起人备注' + str(record['id']), duty=duty))
        if accept:
            call(f'{path}/{mid}', account, dict(action='ACCEPT', revision=1))
        return f'{path}/{mid}'

    def assign(self, **kwargs):
        payload = dict(caseName='交接模拟案件', title='核对材料', handler=self.a, reviewer=self.r,
                       brief='未接收不能读这段', due=self.today)
        payload.update(kwargs)
        return call(BOARD, self.owner, payload)

    def detail(self, task, actor=None):
        return call(f'{BOARD}/{task}', actor or self.owner)

    def act(self, task, actor, action, **extra):
        body = dict(action=action, revision=self.detail(task)['revision'], note='原任务记录')
        call(f'{BOARD}/{task}', actor, dict(body, **extra))

    def share(self, task, audience='BOTH'):
        mid = call(f'{BOARD}/{task}/materials', self.owner, dict(name='受限文件名称', body='保密的材料正文',
                   audience=audience, revision=self.detail(task)['revision']))
        return f'{BOARD}/{task}/materials/{mid}/read'

    def request(self, tasks, mode='FILES', source=None, target=None):
        body = dict(requestId=str(uuid4()), sourceId=(source or self.agent)['userId'], operation=mode,
                    confirmed=True, reason='内部交接原因', items=[
                        dict(taskId=task, revision=self.detail(task)['revision']) for task in tasks])
        if target:
            body['targetId'] = target['userId']
        return body

    def test_direct_collaborators_list_and_file_recall(self):
        task = self.assign()
        shared = self.share(task)
        single = self.share(task, 'HANDLER')
        private = self.share(task, 'OWNER')
        people = search(PEOPLE, self.owner)
        self.assertEqual((2, 1, 3), tuple(people['summary'][k] for k in ('people', 'tasks', 'grants')))
        self.assertEqual({'DIRECT'}, {entry['memberState'] for entry in people['items']})
        self.assertEqual([], search(PEOPLE, self.agent)['items'])
        query = dict(sourceId=self.a['id'], duty='HANDLER', operation='FILES', keyword='模拟')
        result = search(TASKS, self.owner, **query)
        self.assertEqual((1, 2, 0), tuple(result['summary'][k] for k in ('total', 'files', 'admittedFiles')))
        self.assertNotIn('受限文件名称', str(result))
        self.assertNotIn('保密的材料正文', str(result))
        self.assertFalse(search(TASKS, self.outside, **query)['items'])
        self.act(task, self.agent, 'ACCEPT')
        self.act(task, self.agent, 'SUBMIT')
        for person in (self.agent, self.checker):
            call(shared, person, {})
        self.assertEqual(2, search(TASKS, self.owner, **query)['summary']['admittedFiles'])
        body = self.request([task])
        receipt = call(BASE, self.owner, body)
        self.assertEqual(2, receipt['files'])
        for path in (shared, single, private):
            call(path, self.agent, {}, expected=404)
        call(shared, self.checker, {})
        call(single, self.checker, {}, expected=404)
        self.assertEqual(['OWNER', 'OWNER', 'REVIEWER'], [x['audience'] for x in self.detail(task)['files']])
        self.assertFalse(self.detail(task, self.agent)['files'])
        self.assertFalse(search(TASKS, self.owner, **query)['items'])
        self.assertNotIn(body['reason'], str(self.detail(task, self.agent)))
        self.assertNotIn(body['reason'], str(notices(self.agent)))
        call(BASE, self.owner, self.request([task]), expected=409)
        call(f"{RECEIPTS}/{receipt['id']}", self.agent, expected=404)
        self.assertEqual([], call(RECEIPTS, self.agent)['items'])
        self.assertEqual(body['reason'], call(f"{RECEIPTS}/{receipt['id']}", self.owner)['reason'])

    def test_transfer_returned_task_preserves_issues_but_not_file_grants(self):
        old = self.join(self.agent, self.a)
        self.join(self.next, self.n, duty='HANDLER')
        task = self.assign()
        read = self.share(task)
        self.act(task, self.agent, 'ACCEPT')
        call(f'{BOARD}/{task}/effort', self.agent, dict(revision=3, date=self.today, minutes=27, note='私人工时'))
        self.act(task, self.agent, 'SUBMIT')
        self.act(task, self.checker, 'RETURN', issues=['请核对第三页'])
        call(old, self.agent, dict(revision=2, action='LEAVE'))
        self.assertEqual('LEFT', search(TASKS, self.owner, sourceId=self.a['id'])['person']['memberState'])
        before = self.detail(task)
        body = self.request([task], 'TRANSFER', target=self.next)
        r = call(BASE, self.owner, body)
        self.assertEqual(('OFFERED', 1), (r['items'][0]['afterStage'], r['files']))
        self.assertFalse(r['replayed'])
        for path in ('', '/issues', '/effort'):
            call(f'{BOARD}/{task}{path}', self.agent, expected=404)
        self.assertFalse(call(f'{BOARD}/{task}/history', self.agent)['items'])
        call(read, self.agent, {}, expected=404)
        self.assertEqual([], call(BOARD, self.agent, caseId=before['caseId'])['items'])
        invitation = self.detail(task, self.next)
        self.assertNotIn('brief', invitation)
        self.assertFalse(invitation['history']['items'])
        self.assertEqual(0, invitation['pendingReviews'])
        self.assertTrue(self.detail(task, self.checker)['history']['items'])
        self.assertEqual(1, self.detail(task, self.checker)['pendingReviews'])
        for actor, count in [(self.next, 0), (self.owner, 1), (self.checker, 1)]:
            filtered = call(BOARD, actor, caseId=before['caseId'], view='ISSUES')['items']
            self.assertEqual(count, len(filtered))
        self.assertNotIn('私人工时', str(r))
        self.act(task, self.next, 'ACCEPT')
        after = self.detail(task, self.next)
        self.assertEqual(('RETURNED', before['caseId'], self.today), (after['stage'], after['caseId'], after['due']))
        self.assertNotIn('私人工时', str(after))
        self.assertNotIn('内部交接原因', str(after))
        self.assertNotIn('受限文件名称', str(after))
        call(read, self.next, {}, expected=404)
        call(read, self.checker, {})
        call(f'{BOARD}/{task}', self.next, dict(revision=after['revision'], action='SUBMIT', note='跳过'), expected=409)
        issue = after['issues']['items'][0]['id']
        url = f'{BOARD}/{task}/issues/{issue}'
        call(url, self.next, dict(revision=after['revision'], action='REPLY', note='已复查'))
        self.act(task, self.next, 'SUBMIT')
        call(url, self.checker, dict(revision=self.detail(task)['revision'], action='RESOLVE'))
        self.act(task, self.checker, 'APPROVE')
        stats = call(BOARD + '/workload', self.owner)['people']
        self.assertEqual(27, next(p['minutes'] for p in stats if p['userId'] == self.a['id']))
        self.assertEqual(1, next(p['handled'] for p in stats if p['userId'] == self.n['id']))
        self.assertTrue(call(BASE, self.owner, body)['replayed'])
        self.assertEqual('DONE', self.detail(task)['stage'])

    def test_reviewer_transfer_waits_for_submission_then_moves_agenda(self):
        self.join(self.next, self.n, duty='REVIEWER')
        task = self.assign()
        one = self.share(task, 'REVIEWER')
        both = self.share(task, 'BOTH')
        self.act(task, self.agent, 'ACCEPT')
        r = call(BASE, self.owner, self.request([task], 'TRANSFER', self.checker, self.next))
        self.assertEqual(2, r['files'])
        self.assertEqual('ACTIVE', r['items'][0]['afterStage'])
        for acct in (self.checker, self.next):
            call(f'{BOARD}/{task}', acct, expected=404)
        call(both, self.agent, {})
        self.act(task, self.agent, 'SUBMIT')
        self.assertEqual('REVIEW', self.detail(task, self.next)['stage'])
        for url in (one, both):
            call(url, self.next, {}, expected=404)

        def pending(acct):
            return [x for x in call('/user/agenda', acct, kind='BOARD', view='WEEK')['records']['list']
                    if x['id'] == task]

        self.assertTrue(pending(self.next))
        self.assertFalse(pending(self.checker))
        second = call(BASE, self.owner, self.request([task], 'TRANSFER', self.next, self.owner))
        self.assertEqual('REVIEW', second['items'][0]['afterStage'])
        self.assertTrue(pending(self.owner))
        self.assertFalse(pending(self.next))
        call(f'{BOARD}/{task}', self.next, dict(revision=self.detail(task)['revision'], action='APPROVE',
                                               note='旧链接'), expected=404)
        self.act(task, self.owner, 'APPROVE')
        self.assertEqual('DONE', self.detail(task)['stage'])
        self.assertEqual(2, len(call(RECEIPTS, self.owner, sourceId=self.n['id'])['items']))

    def test_close_completed_access_only_for_chosen_account(self):
        task = self.assign()
        shared = self.share(task)
        self.act(task, self.agent, 'ACCEPT')
        self.act(task, self.agent, 'SUBMIT')
        self.act(task, self.checker, 'APPROVE')
        self.assertEqual(1, search(TASKS, self.owner, sourceId=self.a['id'], operation='SEAL')['summary']['done'])
        request = self.request([task], 'SEAL')
        receipt = call(BASE, self.owner, request)
        self.assertEqual(1, receipt['files'])
        self.assertTrue(self.detail(task)['handlerSealed'])
        self.assertFalse(self.detail(task)['reviewerSealed'])
        self.assertEqual([], search(TASKS, self.owner, sourceId=self.a['id'])['items'])
        self.assertEqual('DONE', self.detail(task, self.checker)['stage'])
        call(shared, self.checker, {})
        call(shared, self.agent, {}, expected=404)
        path = f'{BOARD}/{task}'
        call(path, self.agent, expected=404)
        call(path + '/effort', self.agent, dict(date=self.today, minutes=20, revision=6), expected=404)
        self.assertFalse(call(path + '/history', self.agent)['items'])
        call(path, self.owner, dict(revision=6, action='REOPEN', note='重新开放'), expected=409)
        call(path + '/materials', self.owner, dict(revision=6, name='新材料', body='内容', audience='BOTH'), expected=400)
        call(BASE, self.owner, self.request([task], 'SEAL', self.checker))
        self.assertFalse(search(PEOPLE, self.owner)['items'])
        self.assertEqual('OWNER', self.detail(task)['files'][0]['audience'])
        self.assertEqual('DONE', self.detail(task)['stage'])
        self.assertEqual(1, call(BOARD + '/workload', self.owner)['totals']['done'])
        self.assertTrue(call(BASE, self.owner, request)['replayed'])
        call(path, self.checker, expected=404)

    def test_batch_rollback_on_conflicts_and_foreign_tasks(self):
        first = self.assign()
        second = self.assign()
        shared = self.share(first, 'HANDLER')
        self.act(first, self.agent, 'ACCEPT')
        self.share(second)
        request = self.request([first, second])
        self.act(second, self.agent, 'ACCEPT')
        call(BASE, self.owner, request, expected=409)
        call(shared, self.agent, {})
        self.assertEqual(3, self.detail(first)['revision'])
        foreign = call(BOARD, self.outside, dict(caseName='他人', title='他人', handler=self.a))
        mixed = self.request([first])
        mixed['items'].append(dict(taskId=foreign, revision=1))
        call(BASE, self.owner, mixed, expected=404)
        self.assertEqual(3, self.detail(first)['revision'])
        self.assertFalse(call(RECEIPTS, self.owner)['items'])
        call(shared, self.agent, {})
        self.assertFalse(search(PEOPLE, self.next)['items'])
        valid = self.request([first, second])
        valid['requestId'] = request['requestId']
        self.assertEqual(2, call(BASE, self.owner, valid)['files'])

    def test_concurrent_retry_and_changed_request(self):
        second = self.assign()
        self.share(second)
        request = self.request([second])
        with ThreadPoolExecutor(max_workers=2) as pool:
            pair = list(pool.map(lambda _: call(BASE, self.owner, request), range(2)))
        self.assertEqual([False, True], sorted(r['replayed'] for r in pair))
        self.assertEqual(pair[0]['id'], pair[1]['id'])
        self.assertEqual(1, len(call(RECEIPTS, self.owner)['items']))
        self.assertEqual(3, self.detail(second)['revision'])
        call(BASE, self.owner, dict(request, reason='另一个原因'), expected=409)
        other = self.assign()
        self.share(other)
        requests = [self.request([other]) for _ in range(2)]
        with ThreadPoolExecutor(max_workers=2) as pool:
            pair = list(pool.map(lambda r: call(BASE, self.owner, r, expected=(200,409)), requests))
        self.assertEqual(1, pair.count(409))
        self.assertEqual(2, len(call(RECEIPTS, self.owner)['items']))

    def test_filters_and_cross_page_selection_limit(self):
        mid = self.join(self.agent, self.a)
        previous = (business_date() - timedelta(days=1)).isoformat()
        payload = dict(caseName='跨页案件', requestId=str(uuid4()), items=[
            dict(title='第' + str(i) + '项', handlerMember=int(mid.rsplit('/', 1)[1]), due=previous) for i in range(30)])
        created = call(BOARD + '/batch', self.owner, payload)
        ids = created['taskIds']
        self.assertFalse(search(PEOPLE, self.owner, attention=True)['items'])
        self.assertEqual(30, search(PEOPLE, self.owner, keyword='发起人')['items'][0]['late'])
        call(mid, self.owner, dict(action='REMOVE', revision=2))
        rs = search(PEOPLE, self.owner, attention=True, keyword=str(self.a['id']))
        self.assertEqual((1, 30), (rs['summary']['attention'], rs['items'][0]['checkCount']))
        self.assertEqual(0, search(PEOPLE, self.owner, keyword='其他账号')['summary']['people'])
        query = dict(sourceId=self.a['id'], operation='TRANSFER', caseId=created['caseId'])
        first = search(TASKS, self.owner, **query)
        second = search(TASKS, self.owner, page=2, **query)
        self.assertTrue(first['more'])
        self.assertFalse(second['more'])
        self.assertEqual(ids, [row['id'] for row in first['items'] + second['items']])
        self.assertEqual(1, len(search(TASKS, self.owner, **query, keyword='第29项')['items']))
        for op in ['ALL', 'FILES', 'TRANSFER', 'SEAL']:
            for duty in ['ALL', 'HANDLER', 'REVIEWER']:
                rows = search(TASKS, self.owner, **dict(query, operation=op, duty=duty))
                count = 20 if op in ('ALL','TRANSFER') and duty != 'REVIEWER' else 0
                self.assertEqual(count, len(rows['items']))
        self.join(self.next, self.n)
        req = dict(requestId=str(uuid4()), confirmed=True, reason='跨页交接', sourceId=self.a['id'],
                   targetId=self.n['id'], operation='TRANSFER', items=[dict(taskId=i, revision=1) for i in ids])
        call(BASE, self.owner, dict(req, items=req['items']+[dict(taskId=5000000, revision=1)]), expected=400)
        result = call(BASE, self.owner, req)
        self.assertEqual(30, result['total'])
        self.assertEqual(ids, [r['taskId'] for r in result['items']])
        self.assertEqual(30, call(BOARD, self.next, caseId=created['caseId'])['stats']['todo'])
        self.assertFalse(search(TASKS, self.owner, **query)['items'])
        self.assertFalse(search(PEOPLE, self.owner, attention=True)['items'])

    def test_offered_replacement_after_review_requires_new_submission(self):
        self.join(self.next, self.n)
        task = self.assign()
        self.act(task, self.agent, 'ACCEPT')
        self.act(task, self.agent, 'SUBMIT')
        call(BASE, self.owner, self.request([task], 'TRANSFER', target=self.next))
        old = f'{BOARD}/{task}'
        call(old, self.checker, dict(action='APPROVE', revision=4, note='尚未重新提交'), expected=403)
        self.assertFalse(call(old, self.next)['history']['items'])
        self.act(task, self.next, 'ACCEPT')
        self.assertEqual('ACTIVE', self.detail(task)['stage'])
        self.act(task, self.next, 'SUBMIT')
        self.act(task, self.checker, 'APPROVE')
        self.assertEqual('DONE', self.detail(task)['stage'])
        self.assertTrue(any(n['refId']==task for n in notices(self.agent, 'TASK_CLOSED')))

    def test_validation_eligibility_isolation_and_owner_takeover(self):
        task = self.assign()
        request = self.request([task], 'TRANSFER', target=self.next)
        search(PEOPLE, expected=401)
        search(TASKS, sourceId=1, expected=401)
        call(RECEIPTS, expected=401)
        search(TASKS, self.owner, expected=400)
        call(BASE, body=request, expected=401)
        for override in [dict(confirmed=False), dict(reason=' '), dict(reason='字'*301), dict(items=[]),
                         dict(items=request['items']*2), dict(items=[None]), dict(requestId='bad'),
                         dict(items=[dict(taskId=task,revision=0)]), dict(targetId=None), dict(targetId=self.a['id']),
                         dict(sourceId=self.owner['userId']), dict(operation='SEAL'), dict(operation='OTHER')]:
            call(BASE, self.owner, dict(request, **override), expected=400)
        for key, value in [('page', 0), ('duty','MISSING'), ('operation','MISSING'), ('sourceId',0)]:
            search(TASKS, self.owner, **dict(dict(sourceId=self.a['id']), **{key:value}), expected=400)
        call(BASE, self.owner, request, expected=409)
        mid = self.join(self.next, self.n, duty='REVIEWER', accept=False)
        call(BASE, self.owner, request, expected=409)
        call(mid, self.next, dict(action='ACCEPT',revision=1))
        call(BASE, self.owner, request, expected=400)
        call(mid, self.next, dict(action='LEAVE',revision=2))
        call(BASE, self.owner, request, expected=409)
        self.join(self.checker, self.r)
        call(BASE, self.owner, dict(request,targetId=self.r['id']), expected=400)
        self.assertEqual([], call(RECEIPTS, self.owner)['items'])
        call(BASE, self.owner, dict(request,targetId=self.owner['userId']))
        self.assertEqual('ACTIVE', self.detail(task)['stage'])
        self.assertEqual(self.owner['userId'], self.detail(task)['handlerId'])
        self.assertEqual(self.r['id'], self.detail(task)['reviewerId'])
        self.act(task, self.owner, 'SUBMIT')
        self.act(task, self.checker, 'APPROVE')
        alone = self.assign(reviewer=None)
        call(BASE, self.owner, self.request([alone], 'TRANSFER', target=self.owner), expected=400)
        call(BASE, self.owner, self.request([alone], 'SEAL'), expected=409)
        self.act(alone, self.agent, 'DECLINE')
        call(BASE, self.owner, self.request([alone], 'TRANSFER', target=self.owner), expected=404)


if __name__ == '__main__':
    unittest.main()
