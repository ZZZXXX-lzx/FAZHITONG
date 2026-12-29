"""Run through the gateway in an isolated installation. Do not run against user data."""
import base64
import json
import secrets
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from integration_test import ENV, TAG, URL, business_date, call, register

BOARD = '/user/board'
ARCHIVE = '/user/studio-archives'


def recipient(user, label):
    return dict(id=user['userId'], account=TAG + label)


def notices(user, kind='TASK'):
    return call('/user/notification/list', user, type='BIZ_' + kind, size=100)['list']


def upload(account, payload, path=ARCHIVE, expected=200):
    headers = {'Content-Type': 'application/octet-stream', 'Authorization': 'Bearer ' + account['token']}
    request = Request(URL + path, payload, headers, method='POST' if path == ARCHIVE else 'PUT')
    try:
        response = urlopen(request, timeout=20)
    except HTTPError as error:
        response = error
    with response:
        if response.status != expected:
            raise AssertionError(f'unexpected archive upload HTTP {response.status}')
        return json.load(response).get('data')


@unittest.skipUnless(ENV.get('FZT_TEST_MODE') == 'isolated', 'requires isolated services')
class BoardTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.owner, cls.agent, cls.reviewer, cls.outsider = [
            register('USER', label) for label in ['lead', 'agent', 'reviewer', 'other']
        ]
        cls.payload = dict(caseName='模拟项目', title='复核用任务', brief='仅在确认后可见的说明',
                           handler=recipient(cls.agent, 'agent'), reviewer=recipient(cls.reviewer, 'reviewer'))

    def test_assignment_and_access_checks(self):
        call(BOARD, expected=401)
        for fields in [dict(reviewer=self.payload['handler']), dict(title=' '), dict(due='2025-02-29'),
                       dict(handler=recipient(self.agent, 'reviewer')), dict(brief='字' * 10001)]:
            call(BOARD, self.owner, dict(self.payload, **fields), expected=400)
        call(BOARD, self.owner, view='BAD', expected=400)
        call(BOARD, self.owner, page=0, expected=400)
        task = call(BOARD, self.owner, self.payload)
        url = f'{BOARD}/{task}'
        owner = call(url, self.owner)
        case = owner['caseId']
        history = f'{BOARD}/cases/{case}/history'
        call(BOARD, self.agent, dict(title='无权追加', caseId=case), expected=404)
        call(BOARD, self.owner, dict(caseId=case, title='私人事项'))
        self.assertEqual(2, call(BOARD, self.owner, caseId=case)['stats']['total'])
        self.assertEqual(1, call(BOARD, self.agent, caseId=case)['stats']['total'])
        for user in [self.reviewer, self.outsider]:
            call(url, user, expected=404)
            self.assertFalse(call(BOARD, user, caseId=case)['items'])
            self.assertFalse(call(history, user)['items'])
        offer = call(url, self.agent)
        self.assertEqual('OFFERED', offer['stage'])
        self.assertNotIn('brief', offer)
        self.assertFalse(call(history, self.agent)['items'])
        self.assertFalse(offer['history']['items'])
        self.assertNotIn(self.payload['title'], str(notices(self.agent)))
        self.assertNotIn(self.payload['brief'], str(notices(self.agent)))
        call(url, self.owner, dict(action='ACCEPT', revision=1), expected=403)
        call(url, self.agent, dict(action='SUBMIT', note='抢先', revision=1), expected=403)
        call(url, self.agent, dict(action='ACCEPT', revision=1))
        self.assertEqual(self.payload['brief'], call(url, self.agent)['brief'])
        call(url, self.agent, dict(action='ACCEPT', revision=1), expected=409)
        call(url, self.owner, dict(action='SUBMIT', note='代办', revision=2), expected=403)
        call(url, self.agent, dict(action='SUBMIT', note='办理记录', revision=2))
        self.assertEqual('REVIEW', call(url, self.reviewer)['stage'])
        self.assertEqual(1, call(BOARD, self.reviewer, view='TODO', caseId=case)['stats']['todo'])
        for user in [self.owner, self.agent]:
            call(url, user, dict(action='APPROVE', note='代审', revision=3), expected=403)
        call(url, self.reviewer, dict(action='RETURN', note='补查', revision=3))
        call(url, self.agent, dict(action='SUBMIT', note='已补查', revision=4))
        call(url, self.reviewer, dict(action='APPROVE', note='完成', revision=5))
        self.assertEqual('DONE', call(url, self.agent)['stage'])
        self.assertEqual(['APPROVE', 'SUBMIT', 'RETURN', 'SUBMIT', 'ACCEPT', 'CREATE'],
                         [e['action'] for e in call(history, self.reviewer)['items']])
        call(url, self.owner, dict(action='REOPEN', note='需要再办', revision=6))
        call(url, self.owner, dict(action='CANCEL', note='停止共享', revision=7))
        for user in [self.reviewer, self.agent]:
            call(url, user, expected=404)
            self.assertFalse(call(history, user)['items'])
            self.assertFalse(call(BOARD, user, caseId=case)['items'])
            self.assertIn(task, [n['refId'] for n in notices(user, 'TASK_CLOSED')])
        self.assertEqual('CANCELLED', call(url, self.owner)['stage'])

    def test_material_access_is_task_specific_and_revocable(self):
        task = call(BOARD, self.owner, self.payload)
        url = f'{BOARD}/{task}'
        base = url + '/materials'
        data = dict(name='模拟材料', body='正文仅授权后可见', audience='HANDLER', revision=1)
        call(base, self.agent, data, expected=403)
        call(base, self.owner, dict(data, audience='ALL'), expected=400)
        mid = call(base, self.owner, data)
        material = f'{base}/{mid}'
        read = material + '/read'
        call(read, self.agent, {}, expected=404)
        self.assertFalse(call(url, self.agent)['files'])
        call(url, self.agent, dict(action='ACCEPT', revision=2))
        self.assertNotIn(data['body'], str(call(url, self.owner)))
        self.assertEqual(data['body'], call(read, self.agent, {})['body'])
        self.assertTrue(call(url, self.agent)['files'])
        call(url, self.agent, dict(action='SUBMIT', revision=3, note='处理'))
        call(read, self.reviewer, {}, expected=404)
        self.assertNotIn(data['name'], str(call(url, self.reviewer)))
        call(material, self.agent, dict(revision=4, audience='BOTH'), expected=403)
        call(material, self.owner, dict(revision=4, audience='REVIEWER'))
        call(read, self.agent, {}, expected=404)
        self.assertNotIn(data['name'], str(call(url, self.agent)))
        self.assertEqual(data['body'], call(read, self.reviewer, {})['body'])
        other = call(BOARD, self.owner, dict(caseName='另一组', title='独立事项'))
        call(f'{BOARD}/{other}/materials/{mid}/read', self.owner, {}, expected=404)
        call(material, self.owner, dict(revision=5, audience='OWNER'))
        call(read, self.reviewer, {}, expected=404)
        call(read, self.outsider, {}, expected=404)
        self.assertEqual(2, sum(e['action'] == 'READ_FILE' for e in call(url, self.owner)['history']['items']))
        self.assertNotIn('READ_FILE', str(call(url, self.agent)))
        call(material, self.owner, method='DELETE', revision=4, expected=409)
        call(material, self.owner, method='DELETE', revision=6)
        call(read, self.owner, {}, expected=404)

    def test_only_one_device_wins_and_cursor_history_is_complete(self):
        task = call(BOARD, self.owner, dict(caseName='并行测试', title='任务%'))
        url = f'{BOARD}/{task}'

        def update(n):
            return call(url, self.owner, dict(revision=1, action='NOTE', note=str(n)), expected=(200, 409))
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(3, list(pool.map(update, range(4))).count(409))
        for n in range(2, 23):
            call(url, self.owner, dict(revision=n, action='NOTE', note='记录' + str(n)))
        latest = call(url, self.owner)['history']
        self.assertTrue(latest['more'])
        older = call(url + '/history', self.owner, before=latest['items'][-1]['id'])
        self.assertEqual(list(range(23, 0, -1)), [row['revision'] for row in latest['items'] + older['items']])
        self.assertEqual([task], [t['id'] for t in call(BOARD, self.owner, keyword='%')['items']])
        call(url, self.owner, dict(revision=23, action='SUBMIT', note='已完成'))
        self.assertEqual('DONE', call(url, self.owner)['stage'])

    def test_agenda_follows_current_handler_and_reviewer_without_copying_content(self):
        agenda = '/user/agenda'
        reminders = agenda + '/reminders'
        today = business_date()
        due = (today + timedelta(days=3)).isoformat()
        task = call(BOARD, self.owner, dict(self.payload, title='四方日程联动测试', due=due))
        url = f'{BOARD}/{task}'

        def rows(user, view='WEEK'):
            return [entry for entry in call(agenda, user, kind='BOARD', view=view)['records']['list']
                    if entry['id'] == task]

        for user in [self.owner, self.reviewer, self.outsider]:
            self.assertFalse(rows(user))
        current, = rows(self.agent)
        self.assertEqual('OFFERED', current['category'])
        self.assertIsNone(current.get('caseId'))
        self.assertNotIn(self.payload['brief'], str(current))
        self.assertIn('四方日程联动测试', str(call(agenda + '/search', self.agent,
                                                       dict(view='WEEK', keyword='模拟项目'))))
        exported = call(agenda + '/export', self.agent, dict(kind='BOARD', view='WEEK'))
        self.assertIn('法务日程', exported['calendar'])
        self.assertNotIn('四方日程联动测试', exported['calendar'])
        self.assertNotIn(self.payload['caseName'], exported['calendar'])
        preference = dict(kind='BOARD', id=task, itemDate=due, revision=1,
                          remindOn=(today + timedelta(days=1)).isoformat())
        call(reminders + '/snooze', self.outsider, preference, expected=404)
        call(reminders + '/snooze', self.agent, preference)
        self.assertEqual(1, call(reminders, self.agent, kind='BOARD', view='LATER')['records']['total'])
        call(url, self.agent, dict(revision=1, action='ACCEPT'))
        self.assertEqual(0, call(reminders, self.agent, kind='BOARD', view='LATER')['records']['total'])
        call(url, self.agent, dict(revision=2, action='SUBMIT', note='本项提交'))
        self.assertFalse(rows(self.agent))
        self.assertEqual('REVIEW', rows(self.reviewer)[0]['category'])
        self.assertFalse(rows(self.owner))
        call(url, self.owner, dict(revision=3, action='RESCHEDULE', note='待定'))
        self.assertEqual('REVIEW', rows(self.reviewer, 'UNDATED')[0]['category'])
        call(url, self.reviewer, dict(revision=4, action='RETURN', note='重新查验'))
        self.assertFalse(rows(self.reviewer, 'UNDATED'))
        call(url, self.owner, dict(revision=5, action='RESCHEDULE', note='补录', due=(today - timedelta(days=1)).isoformat()))
        self.assertEqual('RETURNED', rows(self.agent, 'OVERDUE')[0]['category'])
        call(url, self.owner, dict(revision=6, action='CANCEL', note='撤回'))
        self.assertFalse(rows(self.agent, 'OVERDUE'))
        self.assertFalse(call(reminders, self.agent, kind='BOARD', view='OVERDUE')['records']['total'])

    def test_progress_only_for_owner_has_all_pages_and_no_private_material(self):
        first = call(BOARD, self.owner, dict(self.payload, title='进度汇总第1项'))
        case_id = call(f'{BOARD}/{first}', self.owner)['caseId']
        for n in range(2, 23):
            call(BOARD, self.owner, dict(caseId=case_id, title=f'进度汇总第{n}项', brief='案情细节'))
        call(f'{BOARD}/{first}', self.agent, dict(revision=1, action='ACCEPT'))
        call(f'{BOARD}/{first}', self.agent, dict(revision=2, action='NOTE', note='不应出现在进度表'))
        call(f'{BOARD}/{first}/materials', self.owner,
             dict(name='内部证据', body='材料内容', revision=3, audience='BOTH'))
        path = f'{BOARD}/cases/{case_id}/progress'
        for user in (self.agent, self.reviewer, self.outsider):
            call(path, user, expected=404)
            call(path, user, titles='true', expected=404)
        minimal = call(path, self.owner)
        self.assertEqual(22, len(minimal['items']))
        self.assertFalse(any('title' in item for item in minimal['items']))
        self.assertEqual(case_id, minimal['caseId'])
        titled = call(path, self.owner, titles='true')
        self.assertIn('进度汇总第22项', str(titled))
        for text in ('案情细节', self.payload['brief'], '不应出现在进度表', '内部证据', '材料内容',
                     self.payload['handler']['account'], self.payload['caseName']):
            self.assertNotIn(text, str(titled))
        result = call(BOARD + '/search', self.owner, dict(page=2, caseId=case_id, keyword='进度汇总'))
        self.assertEqual(2, len(result['items']))
        self.assertEqual(22, result['stats']['total'])
        self.assertEqual(1, call(BOARD + '/search', self.agent, dict(page=1, caseId=case_id))['stats']['total'])
        self.assertFalse(call(BOARD + '/search', self.agent, dict(page=1, cases=True, mine=True))['items'])

    def test_archive_quota_and_payload_boundary(self):
        user = register('USER', 'archive_limit')
        big = b'FZT1' + secrets.token_bytes(8 * 1024 * 1024 - 4)
        identifier = upload(user, big)
        self.assertEqual(big, base64.b64decode(call(f'{ARCHIVE}/{identifier}', user)['payload']))
        upload(user, big + b'1', expected=413)
        sample = b'FZT1' + secrets.token_bytes(64)
        for _ in range(18):
            upload(user, sample)

        def save(_):
            try:
                return upload(user, sample) is not None
            except AssertionError as error:
                if 'HTTP 409' not in str(error):
                    raise
                return False

        with ThreadPoolExecutor(max_workers=3) as pool:
            self.assertEqual(1, sum(pool.map(save, range(3))))
        self.assertEqual(20, len(call(ARCHIVE, user)))
        upload(user, sample, f'{ARCHIVE}/{identifier}?revision=1')
        call(f'{ARCHIVE}/{identifier}', user, method='DELETE', revision=2)
        upload(user, sample)
        self.assertEqual(20, len(call(ARCHIVE, user)))

    def test_decline_and_default_reviewer(self):
        task = call(BOARD, self.owner, dict(self.payload, reviewer=None))
        url = f'{BOARD}/{task}'
        self.assertEqual(self.owner['userId'], call(url, self.owner)['reviewerId'])
        call(url, self.agent, dict(revision=1, action='DECLINE', note='时间冲突'))
        call(url, self.agent, expected=404)
        self.assertEqual('DECLINED', call(url, self.owner)['stage'])

    @unittest.skipUnless(ENV.get('FZT_TEST_BOARD_REMINDERS') == '1', 'requires fast test interval')
    def test_reminders_run_without_an_open_browser(self):
        def day(offset):
            return (business_date() + timedelta(days=offset)).isoformat()

        def wait_for(user, task, expected):
            for _ in range(35):
                rows = [r for r in notices(user, 'TASK_DUE') if r['refId'] == task]
                if len(rows) >= expected:
                    self.assertEqual(expected, len(rows))
                    return rows
                time.sleep(.25)
            self.fail('No scheduled reminder, use board.reminder.interval=1200 in the isolated instance')

        task = call(BOARD, self.owner, dict(self.payload, due=day(3)))
        url = f'{BOARD}/{task}'
        self.assertIn('三天内', wait_for(self.agent, task, 1)[0]['title'])
        self.assertEqual(task, wait_for(self.owner, task, 1)[0]['refId'])
        call(url, self.agent, dict(revision=1, action='ACCEPT'))
        call(url, self.owner, dict(revision=2, action='RESCHEDULE', due=day(0), note='模拟变更'))
        self.assertIn('今日', wait_for(self.agent, task, 2)[0]['title'])
        call(url, self.agent, dict(revision=3, action='SUBMIT', note='提交'))
        self.assertIn('今日', wait_for(self.reviewer, task, 1)[0]['title'])
        call(url, self.owner, dict(revision=4, action='RESCHEDULE', due=day(-1), note='模拟变更'))
        self.assertIn('逾期', wait_for(self.reviewer, task, 2)[0]['title'])
        call(url, self.reviewer, dict(revision=5, action='APPROVE', note='通过'))
        time.sleep(2.7)
        for user, count in [(self.agent, 2), (self.reviewer, 2), (self.owner, 3)]:
            rows = wait_for(user, task, count)
            self.assertNotIn(self.payload['title'], str(rows))
        self.assertEqual('DONE', call(url, self.owner)['stage'])

    def test_private_archives_cannot_be_overwritten_from_a_stale_device(self):
        # Opaque fixtures test transport and version checks. Browser tests cover actual encrypted files.
        first = b'FZT1' + secrets.token_bytes(1500)
        second = b'FZT1' + secrets.token_bytes(1600)
        upload(self.owner, b'plain text', expected=400)
        identifier = upload(self.owner, first)
        path = f'{ARCHIVE}/{identifier}'
        self.assertNotIn('payload', str(call(ARCHIVE, self.owner)))
        self.assertFalse(call(ARCHIVE, self.agent))
        call(path, self.agent, expected=404)
        upload(self.agent, second, path + '?revision=1', expected=409)
        call(path, self.agent, method='DELETE', revision=1, expected=409)
        self.assertEqual(first, base64.b64decode(call(path, self.owner)['payload']))
        upload(self.owner, second, path + '?revision=1')
        upload(self.owner, first, path + '?revision=1', expected=409)
        self.assertEqual(second, base64.b64decode(call(path, self.owner)['payload']))
        call(path, self.owner, method='DELETE', revision=1, expected=409)
        call(path, self.owner, method='DELETE', revision=2)
        call(path, self.owner, expected=404)


if __name__ == '__main__':
    unittest.main()
