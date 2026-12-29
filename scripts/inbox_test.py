"""v1.0.3 gateway checks. Only run against the same disposable fixture as integration_test.py."""
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from integration_test import TAG, business_date, call, isolated_admin, register, setup_lawyer

NOTICES = "/user/notification"
AGENDA = "/user/agenda"
REMINDERS = AGENDA + "/reminders"


def day(offset):
    return (business_date() + timedelta(days=offset)).isoformat()


def parallel(run):
    with ThreadPoolExecutor(max_workers=2) as pool:
        return list(pool.map(run, range(2)))


def notices(account, kind):
    return call(NOTICES + "/list", account, type="BIZ_" + kind)["list"]


class Inbox(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.admin = isolated_admin()
        cls.lawyer = setup_lawyer(cls.admin, "agent")
        cls.other = register("USER", "other")

    def test_filter_consultations_before_paging(self):
        owner = register("USER", "filter")
        url = "/consultation/my"
        earlier = call("/consultation", owner, {"title": TAG, "question": "归档咨询", "type": "AI"})
        for i in range(11):
            call("/consultation", owner, {"title": f"{TAG}-{i}", "question": "测试材料", "type": "LAWYER"})
        first = call(url, owner, page=1, size=10)
        self.assertEqual(first["total"], 12)
        self.assertNotIn(earlier["id"], [row["id"] for row in first["list"]])
        for params in ({"type": "AI"}, {"status": 1}, {"type": "AI", "status": 1}):
            matches = call(url, owner, **params)
            self.assertEqual(matches["total"], 1)
            self.assertEqual(matches["list"][0]["id"], earlier["id"])
        pending = call(url, owner, page=2, size=10, status=0, type="LAWYER")
        self.assertEqual((pending["total"], len(pending["list"])), (11, 1))
        self.assertEqual(call(url, owner, type="AI", status=0)["total"], 0)
        self.assertEqual(call(url, self.other, type="AI", userId=owner["userId"])["total"], 0)
        call(url, owner, type="INVALID", expected=400)
        call(url, owner, status=2, expected=400)

    def test_consultation_and_atomic_selection(self):
        owner = register("USER", "consult")
        entry = call("/consultation", owner, {"title": TAG, "question": "内部资料", "type": "LAWYER"})
        url = f"/consultation/{entry['id']}/answer"
        results = parallel(lambda _: call(url, self.lawyer, {"answer": TAG}, expected=(200, 409)))
        self.assertEqual(results.count(409), 1)
        rows = notices(owner, "CONSULT")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["refId"], entry["id"])
        self.assertNotIn(TAG, str(rows))
        msg = rows[0]["id"]
        overview = NOTICES + "/overview"
        call(overview, expected=401)
        self.assertEqual(call(overview, self.other, userId=owner["userId"]), {"due": 0, "unread": 0})
        call(NOTICES + "/read/" + str(msg), self.other, {}, expected=404)
        call(NOTICES + "/" + str(msg), self.other, method="DELETE", expected=404)
        body = {"title": "平台通知", "isRead": 1, "userId": self.other["userId"]}
        call(NOTICES, owner, body, expected=403)
        call(NOTICES, self.admin, dict(body, type="BIZ_AID"), expected=400)
        peer = call(NOTICES, self.admin, body)
        self.assertEqual(peer["isRead"], 0)
        mark = NOTICES + "/mark"
        call(mark, owner, {"ids": [msg, peer["id"]], "read": True}, expected=404)
        self.assertEqual(call(overview, owner)["unread"], 1)
        for ids in ([], [None], [-1], [msg] * 101):
            call(mark, owner, {"ids": ids, "read": True}, expected=400)
        # A message that arrives after selection must stay unread.
        second = call(NOTICES, self.admin, dict(body, userId=owner["userId"]))
        call(mark, owner, {"ids": [msg, msg], "read": True})
        self.assertEqual(call(NOTICES + "/list", owner, isRead=0)["list"][0]["id"], second["id"])
        self.assertEqual(call(overview, owner)["unread"], 1)
        call(mark, owner, {"ids": [msg], "read": False})
        self.assertEqual(call(overview, owner)["unread"], 2)
        call(NOTICES + "/read-all", owner, {})
        self.assertEqual(call(NOTICES + "/unread-count", owner), 0)
        call(NOTICES + "/" + str(peer["id"]), self.other, method="DELETE")

    def test_entrustment_and_cancellation(self):
        base = "/consultation/lawyer-service"
        owner = register("USER", "client")
        payload = {"title": TAG, "lawyerId": self.lawyer["userId"], "serviceType": "DRAFT", "description": TAG}
        entry = call(base, owner, payload)["id"]
        path = base + "/" + str(entry)
        self.assertEqual(notices(self.lawyer, "RECEIVED")[0]["refId"], entry)
        call(path + "/start", self.lawyer, {}, expected=409)
        self.assertEqual(notices(owner, "ENTRUST"), [])
        for action in ("accept", "start", "finish"):
            attempts = parallel(lambda _: call(path + "/" + action, self.lawyer, {}, expected=(200, 409)))
            self.assertEqual(attempts.count(409), 1)
        messages = notices(owner, "ENTRUST")
        self.assertEqual([item["refId"] for item in messages], [entry] * 3)
        self.assertEqual([item["id"] for item in messages], sorted([item["id"] for item in messages], reverse=True))
        self.assertNotIn(TAG, str(messages))
        cancel = call(base, owner, payload)["id"]
        call(f"{base}/{cancel}/cancel", owner, {})
        self.assertEqual([n["refId"] for n in notices(self.lawyer, "RECEIVED")][:3], [cancel, cancel, entry])
        self.assertEqual(notices(self.other, "ENTRUST"), [])

    def test_old_assignment_notice_respects_current_approval(self):
        owner = register("USER", "reviewOwner")
        agent = setup_lawyer(self.admin, "priorAgent")
        base = "/consultation/lawyer-service"
        entry = call(base, owner, {"title": TAG, "lawyerId": agent["userId"], "serviceType": "DRAFT",
                                   "description": "委托材料"})
        path = base + "/" + str(entry["id"])
        self.assertEqual(call(path, agent)["id"], entry["id"])
        changed = call("/user/lawyer/submit", agent, {"lawFirm": "新事务所", "practiceCertNo": TAG + "priorAgent",
                                                     "specialty": "合同", "yearsExp": 3, "revision": 1})
        self.assertEqual(changed["status"], 0)
        self.assertNotIn("委托材料", str(notices(agent, "RECEIVED")))
        call(path, agent, expected=404)
        call(path, self.other, expected=404)
        self.assertEqual(call(path, owner)["id"], entry["id"])
        call("/user/lawyer/audit/" + str(changed["id"]), self.admin, {}, status=1, revision=2)
        self.assertEqual(call(path, agent)["id"], entry["id"])

    def test_profile_review_history_and_rollback(self):
        for kind in ("LAWYER", "ENTERPRISE"):
            owner = register(kind, "review" + kind)
            other = register(kind, "review2" + kind)
            base = "/user/" + kind.lower()
            history = "/user/profile-reviews/" + kind
            form = {"lawFirm": TAG, "practiceCertNo": TAG, "specialty": "合同", "yearsExp": 1} if kind == "LAWYER" else {
                "enterpriseName": TAG, "creditCode": TAG}
            profile = call(base + "/submit", owner, form)
            pid = profile["id"]
            audit = base + "/audit/" + str(pid)
            for reason in ("  ", "甲" * 513):
                call(audit, self.admin, {"remark": reason}, status=-1, revision=1, expected=400)
            self.assertEqual(call(base + "/info/" + str(owner["userId"]), owner)["status"], 0)
            self.assertEqual(call(history, owner, profileId=pid)["total"], 0)
            self.assertEqual(notices(owner, kind), [])
            results = parallel(lambda _: call(audit, self.admin, {"remark": "  " + TAG + "  "},
                                              status=-1, revision=1, expected=(200, 409)))
            self.assertEqual(results.count(409), 1)
            review_id = notices(owner, kind)[0]["refId"]
            self.assertNotIn(TAG, str(notices(owner, kind)))
            target = history + "/" + str(review_id)
            self.assertEqual(call(target, owner)["remark"], TAG)
            self.assertEqual(call(history, other, profileId=pid)["total"], 0)
            call(target, other, expected=404)
            call(target, self.other, expected=403)
            call(base + "/submit", owner, form, expected=409)
            call(base + "/submit", owner, dict(form, revision=1))
            call(base + "/submit", owner, dict(form, revision=1), expected=409)
            call(audit, self.admin, {}, status=1, revision=1, expected=409)
            call(audit, self.admin, {}, status=1, revision=2)
            self.assertEqual(call(target, owner)["decision"], -1)
            self.assertEqual(len(notices(owner, kind)), 2)
            for account in (self.admin, owner):
                result = call(history, account, profileId=pid)
                self.assertEqual([r["revision"] for r in result["list"]], [2, 1])
                self.assertEqual([r["decision"] for r in result["list"]], [1, -1])

    def test_feedback_paging_in_creation_order(self):
        user = register("ENTERPRISE", "rapid")
        feedback = "/user/feedback"
        ids = [call(feedback, user, {"type": "BUG", "title": f"{TAG}-{i}", "content": "连续提交"})["id"]
               for i in range(13)]
        expected = ids[::-1]
        for account, endpoint in ((user, "/my"), (self.admin, "/list")):
            found = []
            for page in (1, 2):
                rows = call(feedback + endpoint, account, page=page, size=10)["list"]
                found.extend(row["id"] for row in rows if row["id"] in ids)
            self.assertEqual(found, expected)

    def test_feedback_and_aid(self):
        user = register("USER", "help")
        fid = call("/user/feedback", user, {"title": TAG, "type": "BUG", "content": "测试", "contact": TAG})["id"]
        url = f"/user/feedback/{fid}/reply"
        parallel(lambda _: call(url, self.admin, {"reply": "回复" + TAG}))
        self.assertEqual(len(notices(user, "FEEDBACK")), 1)
        self.assertEqual(notices(user, "FEEDBACK")[0]["refId"], fid)
        endpoint = f"/user/feedback/my/{fid}"
        call(endpoint, self.other, expected=404)
        self.assertFalse(call(endpoint, user).get("contact"))
        self.assertEqual(call(endpoint, user)["reply"], "回复" + TAG)
        aid = call("/consultation/legal-aid", user, {"applicantName": TAG, "phone": "000000",
                   "caseType": "CIVIL", "caseDesc": TAG, "incomeStatus": "OTHER"})
        call(f"/consultation/legal-aid/{aid['id']}/audit", self.admin, {"status": -1, "remark": TAG})
        self.assertEqual(notices(user, "AID")[0]["refId"], aid["id"])
        self.assertNotIn(TAG, str(notices(user, "AID")) + str(notices(user, "FEEDBACK")))

    def test_snooze_and_source_revision(self):
        owner = register("USER", "personal")
        base = AGENDA + "/events"
        payload = {"title": TAG, "date": day(5), "note": "不传备注", "location": "不传地址"}
        eid = call(base, owner, payload)
        for offset in (-1, 0, 6, 7):
            call(base, owner, {"title": TAG + str(offset), "date": day(offset)})
        board = call(REMINDERS, owner)
        self.assertEqual(board["counts"], {"overdue": 0, "today": 1, "upcoming": 2, "later": 0})
        self.assertNotIn("不传", str(board))
        self.assertEqual(call(NOTICES + "/overview", owner)["due"], 1)
        call(REMINDERS, owner, view="UNKNOWN", expected=400)
        call(REMINDERS, owner, kind="TASK", expected=400)
        snooze = REMINDERS + "/snooze"
        change = {"kind": "EVENT", "id": eid, "revision": 1, "itemDate": day(5), "remindOn": day(2)}
        call(snooze, self.other, change, expected=404)
        for offset in (0, 6):
            call(snooze, owner, dict(change, remindOn=day(offset)), expected=400)
        results = parallel(lambda _: call(snooze, owner, change, expected=(200, 409)))
        self.assertEqual(results.count(409), 1)
        self.assertEqual(call(REMINDERS, owner)["records"]["total"], 2)
        self.assertEqual(call(REMINDERS, owner, view="LATER")["records"]["list"][0]["remindOn"], day(2))
        focus = {"month": day(5)[:7], "day": day(5), "kind": "EVENT", "itemId": eid, "view": "DAY"}
        self.assertEqual(call(AGENDA, owner, **focus)["records"]["total"], 1)
        self.assertEqual(call(AGENDA, self.other, **focus)["records"]["total"], 0)
        self.assertEqual(call(AGENDA + "/export", owner, focus)["count"], 1)
        call(AGENDA, owner, itemId=eid, expected=400)
        call(snooze, owner, dict(change, previous=day(2), remindOn=None))
        self.assertEqual(call(REMINDERS, owner)["counts"]["later"], 0)
        call(snooze, owner, change)
        call(base + "/" + str(eid), owner, dict(payload, title="修订后的会面"), method="PUT", revision=1)
        self.assertEqual(call(REMINDERS, owner)["counts"]["later"], 0)
        call(snooze, owner, change, expected=409)
        call(base + "/" + str(eid), owner, method="DELETE", revision=2)
        call(snooze, owner, change, expected=404)

    def test_lawyer_reminder_ownership_and_completion(self):
        user = register("LAWYER", "tasks")
        for offset in (-3, 0, 1, 6, 7, None):
            call("/consultation/tasks", user, {"title": TAG, "dueDate": day(offset) if offset is not None else None})
        board = call(REMINDERS, user, kind="TASK", size=1)
        self.assertEqual(board["counts"], {"overdue": 1, "today": 1, "upcoming": 2, "later": 0})
        self.assertEqual(board["records"]["total"], 4)
        self.assertEqual(call(NOTICES + "/overview", user)["due"], 2)
        row = board["records"]["list"][0]
        self.assertEqual(row["itemDate"], day(-3))
        call("/consultation/tasks/" + str(row["id"]) + "/done", user, method="PUT", done="true", revision=1)
        self.assertEqual(call(REMINDERS, user)["counts"]["overdue"], 0)
        self.assertEqual(call(NOTICES + "/overview", user)["due"], 1)
        self.assertNotIn(TAG, str(call(REMINDERS, self.lawyer)))

    def test_contract_window_workspace_and_ip(self):
        user, other = register("ENTERPRISE", "due"), register("ENTERPRISE", "peer")
        base = "/contract/enterprise"
        cid = call(base, user, {"title": "服务合同", "content": "服务内容", "expireDate": day(30)})["id"]
        for action in ("SUBMIT", "SIGN"):
            call(f"{base}/{cid}/transition", user, method="POST", revision=1, action=action, signerName=TAG)
        for offset, advance in [(-1, 0), (0, 0), (3, 2), (3, 3), (45, 45)]:
            call(base + "/obligations", user, {"title": "验收", "category": "ACCEPT", "dueDate": day(offset),
                 "remindDays": advance, "assignee": TAG}, contractId=cid, contractRevision=1)
        for offset in (0, 30, 31):
            call("/contract/ip", user, {"name": "商标", "ipType": "TRADEMARK", "status": "GRANTED",
                 "expireDate": day(offset) + "T23:59:59"})
        counts = call(REMINDERS, user)["counts"]
        self.assertEqual(counts, {"overdue": 1, "today": 2, "upcoming": 4, "later": 0})
        self.assertEqual(call(NOTICES + "/overview", user)["due"], 3)
        self.assertEqual(call(REMINDERS, other, userId=user["userId"])["records"]["total"], 0)
        row = call(REMINDERS, user, view="UPCOMING", kind="OBLIGATION")["records"]["list"][0]
        change = {"kind": "OBLIGATION", "id": row["id"], "revision": row["revision"],
                  "itemDate": row["itemDate"], "remindOn": day(2)}
        call(REMINDERS + "/snooze", other, change, expected=404)
        call(REMINDERS + "/snooze", user, change)
        self.assertEqual(call(REMINDERS, user)["counts"]["later"], 1)
        call(base + f"/obligations/{row['id']}/transition", user,
             {"action": "CANCEL", "note": "取消"}, revision=row["revision"])
        self.assertEqual(call(REMINDERS, user)["counts"]["later"], 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
