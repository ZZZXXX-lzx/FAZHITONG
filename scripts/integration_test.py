"""Local, opt-in checks across the gateway and all services. Writes only test fixtures.

Use FZT_TEST_MODE=isolated and a disposable installation with AI keys unset.
"""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import json
import secrets
import unittest
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from config import environment


ENV = environment()
URL = "http://127.0.0.1:" + str(int(ENV.get("GATEWAY_PORT", 8080))) + "/api"
TAG = "qa" + secrets.token_hex(5)


def call(path, account=None, body=None, *, method=None, expected=200, **params):
    headers = {"Content-Type": "application/json"}
    if account:
        headers["Authorization"] = "Bearer " + account["token"]
    url = URL + path + (("?" + urlencode(params)) if params else "")
    data = json.dumps(body).encode() if body is not None else None
    try:
        response = urlopen(Request(url, data, headers, method=method), timeout=20)
    except HTTPError as error:
        response = error
    with response:
        status = response.status
        payload = json.load(response)
    allowed = expected if isinstance(expected, tuple) else (expected,)
    if status not in allowed or (status == 200) != (payload.get("code") == 0):
        raise AssertionError(f"{method or ('POST' if data else 'GET')} {path}: "
                             f"HTTP {status} {payload.get('msg')} (expected {allowed})")
    return payload.get("data") if status == 200 else status


def register(role, label):
    return call("/auth/register", body={
        "account": TAG + label, "nickname": TAG + label,
        "password": secrets.token_urlsafe(24), "userType": role,
    })


def setup_lawyer(admin, name):
    account = register("LAWYER", name)
    call("/consultation/pending", account, expected=403)
    info = call("/user/lawyer/submit", account, {
        "lawFirm": TAG + "事务所", "practiceCertNo": TAG + name,
        "specialty": "合同", "yearsExp": 3, "status": 1,
    })
    if info["status"] != 0:
        raise AssertionError("Submissions must first go to review")
    call(f"/user/lawyer/audit/{info['id']}", admin, method="POST",
         status=1, revision=info["revision"])
    return account


class Platform(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if ENV.get("FZT_TEST_MODE") != "isolated":
            raise RuntimeError("请在独立测试库上启动本地服务并设置 FZT_TEST_MODE=isolated")
        if any(ENV.get(key) for key in ("AI_API_KEY", "DEEPSEEK_API_KEY", "OPENAI_API_KEY")):
            raise RuntimeError("集成测试要求关闭外部模型")
        password = ENV.get("FZT_TEST_ADMIN_PASSWORD") or ENV.get("ADMIN_INITIAL_PASSWORD")
        if not password:
            raise RuntimeError("请设置隔离环境的 FZT_TEST_ADMIN_PASSWORD")
        cls.admin = call("/auth/login", body={"account": "admin", "password": password})
        cls.user = register("USER", "person")
        cls.other = register("USER", "other")
        cls.org = register("ENTERPRISE", "org")
        cls.org2 = register("ENTERPRISE", "org2")
        cls.lawyer = setup_lawyer(cls.admin, "law")
        cls.lawyer2 = setup_lawyer(cls.admin, "law2")

    def test_access_and_sessions(self):
        call("/user/list", expected=401)
        call("/user/list", self.user, expected=403)
        call("/contract/enterprise/list", self.user, expected=403)
        call("/auth/register", body={
            "account": TAG + "invalid", "password": secrets.token_urlsafe(16), "userType": "ADMIN"
        }, expected=400)
        call("/user/" + str(self.other["userId"]), self.user, expected=403)
        page = call("/user/list", self.admin, size=9999, keyword=TAG)
        self.assertEqual(page["size"], 100)
        self.assertTrue(all("password" not in row for row in page["list"]))
        call("/user", self.admin, {"id": self.admin["userId"], "status": 0}, method="PUT", expected=400)
        extra = register("USER", "status")
        call("/user", self.admin, {"id": extra["userId"], "status": 0}, method="PUT")
        call("/user/role/perms", extra, expected=401)

    def test_public_settings(self):
        path = "/user/system-config"
        original = call(path)
        self.assertEqual(set(original), {"platform_name", "service_phone"})
        call(path, self.user, {"platform_name": TAG}, method="PUT", expected=403)
        call(path, self.admin, {"platform_name": " "}, method="PUT", expected=400)
        call(path, self.admin, {"secret": "ignored"}, method="PUT", expected=400)
        try:
            call(path, self.admin, {"platform_name": TAG}, method="PUT")
            self.assertEqual(call(path)["platform_name"], TAG)
        finally:
            call(path, self.admin, original, method="PUT")

    def test_profile_review(self):
        endpoint = "/user/enterprise"
        self.assertIsNone(call(endpoint + "/info/" + str(self.org["userId"]), self.org))
        form = {"enterpriseName": TAG, "creditCode": TAG, "status": 1}
        info = call(endpoint + "/submit", self.org, form)
        self.assertEqual(info["status"], 0)
        later = call(endpoint + "/submit", self.org, dict(form, revision=info["revision"]))
        url = endpoint + "/audit/" + str(info["id"])
        call(url, self.org, method="POST", status=1, expected=403)
        call(url, self.admin, method="POST", status=1, revision=info["revision"], expected=409)
        approved = call(url, self.admin, method="POST", status=1, revision=later["revision"])
        self.assertEqual(approved["status"], 1)
        call(url, self.admin, method="POST", status=-1, expected=409)
        self.assertTrue(call("/user/operation-log/list", self.admin, keyword="企业资料 #"+str(info["id"]))["total"])

    def test_consultation_and_replies(self):
        base = "/consultation"
        ai = call(base, self.user, {"title": TAG, "question": "如何整理合同材料？", "type": "AI"})
        self.assertEqual(ai["answerSource"], "RULE")
        entry = call(base, self.user, {"title": TAG, "question": "请核对测试材料", "type": "LAWYER"})
        path = base + "/" + str(entry["id"])
        call(path, self.other, expected=404)
        queue = call(base + "/pending", self.lawyer, size=100)["list"]
        self.assertIn(entry["id"], [row["id"] for row in queue])
        self.assertTrue(all(row["consultationType"] == "LAWYER" for row in queue))
        with ThreadPoolExecutor(2) as pool:
            answers = list(pool.map(lambda who: call(path + "/answer", who, {"answer": TAG},
                                                      expected=(200, 409)), [self.lawyer, self.lawyer2]))
        self.assertEqual(answers.count(409), 1)
        reply = call(path, self.user)
        self.assertEqual(reply["answerSource"], "LAWYER")
        self.assertEqual(reply["answer"], TAG)
        self.assertTrue(reply["lawyerId"] in (self.lawyer["userId"], self.lawyer2["userId"]))

    def test_entrustment(self):
        base = "/consultation/lawyer-service"
        directory = call(base + "/lawyers", keyword=TAG)["list"]
        self.assertEqual(len(directory), 2)
        self.assertTrue(all("practiceCertNo" not in item for item in directory))
        data = {"title": TAG, "lawyerId": self.lawyer["userId"], "serviceType": "DRAFT",
                "description": "测试文书", "budget": 20}
        entry = call(base, self.user, data)
        path = base + "/" + str(entry["id"])
        call(path + "/accept", self.lawyer2, {}, expected=409)
        call(path + "/finish", self.lawyer, {}, expected=409)
        accepted = call(path + "/accept", self.lawyer, {"lawyerRemark": "确认材料"})
        self.assertEqual(accepted["lawyerRemark"], "确认材料")
        call(path + "/cancel", self.user, {}, expected=409)
        self.assertEqual(call(path + "/start", self.lawyer, {})["status"], 2)
        self.assertEqual(call(path + "/finish", self.lawyer, {})["status"], 3)
        self.assertEqual(call(path, self.user)["status"], 3)
        cancelled = call(base, self.user, data)
        self.assertEqual(call(base + "/" + str(cancelled["id"]) + "/cancel", self.user, {})["status"], 5)

    def test_cases_and_clients(self):
        base = "/consultation/case"
        clients = "/consultation/client"
        client = call(clients, self.lawyer, {"clientName": TAG, "clientType": "ENTERPRISE"})
        client_id = client["id"]
        data = {"caseName": TAG, "clientId": client_id, "clientName": "需按关联客户更正"}
        call(base, self.lawyer2, data, expected=404)
        entry = call(base, self.lawyer, data)
        self.assertEqual(entry["clientName"], TAG)
        self.assertEqual(call(base + "/list", self.lawyer, clientId=client_id)["total"], 1)
        self.assertEqual(call(base + "/list", self.lawyer2, clientId=client_id)["total"], 0)
        path = base + "/" + str(entry["id"]) + "/transition"
        call(path, self.lawyer2, method="POST", action="CLOSE", expected=409)
        call(path, self.lawyer, method="POST", action="ARCHIVE", expected=409)
        for action, state in [("CLOSE", "CLOSED"), ("ARCHIVE", "ARCHIVED"), ("REOPEN", "IN_PROGRESS")]:
            self.assertEqual(call(path, self.lawyer, method="POST", action=action)["status"], state)
        call(clients + "/" + str(client_id), self.lawyer, method="DELETE")
        saved = call(base + "/list", self.lawyer, keyword=TAG)["list"][0]
        self.assertIsNone(saved.get("clientId"))
        self.assertEqual(saved["clientName"], TAG)

    def test_contract_history(self):
        base = "/contract/enterprise"
        contract = call(base, self.org, {"title": TAG, "content": "付款期限为十日。", "status": "SIGNED"})
        self.assertEqual(contract["status"], "DRAFT")
        path = base + "/" + str(contract["id"])
        call(path, self.org2, expected=404)
        self.assertEqual(call(base + "/list", self.org2, keyword=TAG)["total"], 0)
        report = call(path + "/versions/1/review", self.org, method="POST")
        self.assertEqual(report["mode"], "RULE")
        self.assertTrue(report["risks"])
        self.assertEqual(report["risks"][0]["clause"], "付款期限为十日")
        call(path + "/versions/1/review", self.org2, expected=404)
        call(path + "/versions/2/review", self.org, expected=404)
        call(path + "/versions", self.org, {"baseRevision": 1, "content": ""}, expected=400)
        self.assertEqual(call(path, self.org)["revision"], 1)
        with ThreadPoolExecutor(2) as pool:
            writes = list(pool.map(lambda text: call(path + "/versions", self.org,
                          {"baseRevision": 1, "content": text}, expected=(200, 409)), ["新版本甲", "新版本乙"]))
        self.assertEqual(writes.count(409), 1)
        self.assertEqual([v["revision"] for v in call(path + "/versions", self.org)], [2, 1])
        self.assertEqual(call(path + "/versions/1/review", self.org)["taskId"], report["taskId"])
        self.assertIsNone(call(path + "/versions/2/review", self.org))
        change = path + "/transition"
        call(change, self.org, method="POST", action="SUBMIT", revision=1, expected=409)
        call(change, self.org, method="POST", action="SUBMIT", revision=2)
        call(path + "/versions", self.org, {"baseRevision": 2, "content": "已锁定"}, expected=409)
        call(change, self.org, method="POST", action="RETURN", revision=2)
        call(change, self.org, method="POST", action="SUBMIT", revision=2)
        call(change, self.org, method="POST", action="SIGN", revision=2, expected=400)
        signed = call(change, self.org, method="POST", action="SIGN", revision=2, signerName=TAG)
        self.assertIsNone(signed.get("signCertNo"))
        archived = call(change, self.org, method="POST", action="ARCHIVE", revision=2)
        self.assertEqual(archived["status"], "ARCHIVED")
        call(change, self.org, method="POST", action="VOID", revision=2, expected=409)

    def test_enterprise_ledgers(self):
        ip = call("/contract/ip", self.org, {
            "name": TAG, "ipType": "PATENT", "applyDate": "2026-01-01T00:00:00", "expireDate": "2027-01-01T00:00:00"
        })
        call("/contract/ip/" + str(ip["id"]), self.org2, method="DELETE", expected=404)
        for status in ("PLANNED", "COMPLETED"):
            call("/contract/investment", self.org, {
                "type": "FINANCING", "investor": TAG, "amount": 50, "investDate": "2026-09-01T00:00:00",
                "status": status,
            })
        entry = call("/contract/legal-review", self.org, {"title": TAG, "status": "APPROVED"})
        self.assertEqual(entry["status"], "PENDING")
        path = "/contract/legal-review/" + str(entry["id"]) + "/review"
        decision = {"status": "APPROVED", "reviewer": TAG}
        call(path, self.org2, decision, expected=409)
        call(path, self.org, decision)
        call(path, self.org, decision, expected=409)
        stats = call("/contract/enterprise/summary", self.org)
        self.assertEqual((stats["ipTotal"], stats["approved"], stats["financingCount"], stats["financingAmount"]),
                         (1, 1, 2, 50))
        self.assertEqual(call("/contract/enterprise/summary", self.org2)["ipTotal"], 0)

    def test_compliance(self):
        base = "/user/compliance"
        domains = call(base + "/questions", self.org)["domains"]
        answers = [{"questionId": q["id"], "answer": "YES"} for d in domains for q in d["questions"]]
        self.assertGreater(len(answers), 1)
        call(base + "/answers", self.org, {"answers": answers[:1], "submit": False})
        call(base + "/answers", self.org, {"answers": answers[:1], "submit": True}, expected=400)
        call(base + "/answers", self.org, {"answers": [answers[0]] * len(answers), "submit": True}, expected=400)
        report = call(base + "/answers", self.org, {"answers": answers, "submit": True})["report"]
        self.assertEqual(report["totalScore"], 100)
        self.assertEqual(call(base + "/report", self.org)["totalScore"], 100)
        self.assertIsNone(call(base + "/report", self.org2))

    def test_aid_and_feedback(self):
        base = "/consultation/legal-aid"
        aid = call(base, self.user, {"applicantName": TAG, "phone": "000000", "idCard": "TEST-ONLY",
                                     "caseType": "CIVIL", "caseDesc": "测试事项", "incomeStatus": "OTHER"})
        path = base + "/" + str(aid["id"])
        call(path, self.other, expected=404)
        self.assertIsNone(call(base + "/list", self.admin, status=0)["list"][0].get("idCard"))
        decision = {"status": 1, "remark": "已核对", "assignedLawyerId": self.lawyer["userId"]}
        call(path + "/audit", self.admin, decision)
        call(path + "/audit", self.admin, decision, expected=409)
        self.assertEqual(call(path, self.user)["reviewRemark"], "已核对")
        feedback = call("/user/feedback", self.user, {"title": TAG, "type": "BUG", "content": "示例反馈"})
        page = call("/user/feedback/list", self.admin, type="BUG", status=0)
        self.assertTrue(any(row["id"] == feedback["id"] for row in page["list"]))
        call("/user/feedback/" + str(feedback["id"]) + "/reply", self.admin, {"reply": TAG})
        self.assertEqual(call("/user/feedback/my", self.user)["list"][0]["reply"], TAG)

    def test_documents(self):
        base = "/document"
        template = call(base + "/templates", self.admin, {
            "name": TAG, "category": "测试", "type": "TEST", "content": "${姓名} {{姓名}}", "status": 1,
        })
        record = call(base + "/generate", self.user, {"姓名": "A$1"}, templateId=template["id"])
        self.assertEqual(record["data"], "A$1 A$1")
        self.assertFalse(call(base + "/records", self.other))
        draft = call(base + "/ai-draft", self.user, {"type": "通知", "description": TAG}, includeSource="true")
        self.assertIn(draft["source"], ("RULE", "TEMPLATE"))
        self.assertNotIn("配置大模型", draft["content"])
        call(f"/document/templates/{template['id']}/status", self.admin, method="POST", status=0)
        self.assertEqual(call(base + "/templates", keyword=TAG)["total"], 0)
        self.assertEqual(call(base + "/admin/templates", self.admin, keyword=TAG)["total"], 1)
        call(base + "/generate", self.user, {}, templateId=template["id"], expected=(400, 404))

    def test_payment(self):
        base = "/payment"
        plan = ENV.get("MEMBER_STANDARD_PRICE")
        if not plan:
            call(base + "/order", self.user, method="POST", orderType="MEMBER", plan="STANDARD", expected=400)
            return
        order = call(base + "/order", self.user, method="POST", orderType="MEMBER", plan="STANDARD", amount=0)
        self.assertEqual(Decimal(str(order["amount"])), Decimal(plan))
        call(base + "/pay/" + str(order["id"]), self.user, method="POST", expected=400)
        self.assertEqual(call(base + "/orders", self.user)["list"][0]["status"], 0)
        self.assertIsNone(call(base + "/member", self.user))


if __name__ == "__main__":
    unittest.main(verbosity=2)
