"""Local, opt-in checks across the gateway and all services. Writes only test fixtures.

Use FZT_TEST_MODE=isolated and a disposable installation with AI keys unset.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import csv
import io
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


def business_date():
    return datetime.now(timezone(timedelta(hours=8))).date()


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

    def test_client_rename_keeps_original_party(self):
        base, clients = "/consultation/case", "/consultation/client"
        old, new = TAG + "原客户", TAG + "新名称"
        client = call(clients, self.lawyer, {"clientName": old, "phone": "01012345678"})
        label = clients + "/" + str(client["id"])
        call(label, self.lawyer2, expected=404)
        self.assertEqual(call(label, self.lawyer), {"id": client["id"], "clientName": old})
        record = call(base, self.lawyer, {"caseName": "历史合同", "clientId": client["id"]})
        call(clients, self.lawyer, {"id": client["id"], "clientName": new}, method="PUT")
        self.assertEqual(call(label, self.lawyer)["clientName"], new)
        for name in (old, new):
            found, = call(base + "/list", self.lawyer, keyword=name, clientId=client["id"])["list"]
            self.assertEqual((found["clientName"], found["linkedClientName"]), (old, new))
            self.assertEqual(call(base + "/list", self.lawyer2, keyword=name)["total"], 0)
        saved = call(base, self.lawyer, {**record, "clientName": new, "remark": "备注"}, method="PUT")
        self.assertEqual(saved["clientName"], old)
        added = call(base, self.lawyer, {"caseName": "新合同", "clientId": client["id"]})
        self.assertEqual(added["clientName"], new)
        call(label, self.lawyer, method="DELETE")
        for item, name in [(record, old), (added, new)]:
            current, = call(base + "/list", self.lawyer, caseId=item["id"])["list"]
            self.assertIsNone(current.get("clientId"))
            self.assertIsNone(current.get("linkedClientName"))
            self.assertEqual(current["clientName"], name)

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

    def test_lawyer_tasks(self):
        base, cases = "/consultation/tasks", "/consultation/case"
        call(base, expected=401)
        call(base, self.user, expected=403)
        call(base, self.org, {"title": "越权"}, expected=403)
        call(base, self.lawyer, {"title": "   "}, expected=400)
        call(base, self.lawyer, {"title": "x" * 201}, expected=400)
        entry = call(cases, self.lawyer, {"caseName": TAG + "同名案件"})
        call(cases, self.lawyer, {"caseName": entry["caseName"]})
        self.assertEqual(call(cases + "/list", self.lawyer, caseId=entry["id"])["total"], 1)
        self.assertEqual(call(cases + "/list", self.lawyer2, caseId=entry["id"])["total"], 0)
        data = {"title": "  整理案卷  ", "caseId": entry["id"], "dueDate": date.today().isoformat()}
        call(base, self.lawyer2, data, expected=404)
        task_id = call(base, self.lawyer, data)
        undated = call(base, self.lawyer, {"title": "补充证据"})
        self.assertEqual(call(base, self.lawyer2, lawyerId=self.lawyer["userId"])["total"], 0)
        records = call(base, self.lawyer, size=1)
        self.assertEqual(records["total"], 2)
        row = records["list"][0]
        self.assertEqual((row["id"], row["title"], row["caseName"], row["revision"]),
                         (task_id, "整理案卷", entry["caseName"], 1))
        self.assertEqual(call(base, self.lawyer, size=1, page=2)["list"][0]["id"], undated)
        path = base + "/" + str(task_id)
        call(path, self.lawyer2, method="DELETE", revision=1, expected=409)
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda title: call(path, self.lawyer, {**data, "title": title},
                                method="PUT", revision=1, expected=(200, 409)), ["草稿一", "草稿二"]))
        self.assertEqual(results.count(409), 1)
        call(path + "/done", self.lawyer, method="PUT", done=True, revision=1, expected=409)
        call(path + "/done", self.lawyer, method="PUT", done=True, revision=2)
        done = call(base, self.lawyer, done=True)["list"][0]
        self.assertTrue(done["completedAt"])
        self.assertEqual(done["revision"], 3)
        call(path + "/done", self.lawyer, method="PUT", done=False, revision=3)
        call(cases + "/" + str(entry["id"]), self.lawyer, method="DELETE")
        reopened = call(base, self.lawyer)["list"][0]
        self.assertEqual(reopened["id"], task_id)
        for field in ["caseId", "caseName", "completedAt"]:
            self.assertIsNone(reopened.get(field))
        call(path, self.lawyer, method="DELETE", revision=4)
        call(base + "/" + str(undated), self.lawyer, method="DELETE", revision=1)
        self.assertEqual(call(base, self.lawyer)["total"], 0)

    def test_document_pages_and_detail(self):
        base = "/document/records"
        records = [call("/document/drafts", self.lawyer, {"docName": TAG + str(i), "content": "正文" + str(i)})
                   for i in range(3)]
        call(base + "/page", expected=401)
        first = call(base + "/page", self.lawyer, size=2)
        self.assertEqual((first["total"], first["size"]), (3, 2))
        self.assertEqual([r["id"] for r in first["list"]], [records[2]["id"], records[1]["id"]])
        self.assertNotIn("data", first["list"][0])
        self.assertEqual(call(base + "/page", self.lawyer, page=2, size=2)["list"][0]["id"], records[0]["id"])
        self.assertEqual(call(base + "/page", self.lawyer2, userId=self.lawyer["userId"])["total"], 0)
        path = base + "/" + str(records[0]["id"])
        call(path, self.lawyer2, expected=404)
        self.assertEqual(call(path, self.lawyer)["data"], "正文0")
        self.assertEqual(len(call(base, self.lawyer)), 3)
        call(path, self.lawyer, method="DELETE")
        call(path, self.lawyer, expected=404)

    def test_saved_searches(self):
        base = "/user/saved-searches"
        call(base, kind="cases", expected=401)
        call(base, self.user, kind="unknown", expected=400)
        data = {"name": "  常用条件 ", "kind": "cases", "filters": {"keyword": " 合同 ", "courtLevel": "HIGH"}}
        for invalid in ({}, {"page": "2"}, {"keyword": ["合同"]}, {"courtLevel": "other"},
                        {"keyword": "a" * 301}, {"keyword": " "}, {"lawType": "法律"}):
            call(base, self.user, {**data, "filters": invalid}, expected=400)
        call(base, self.user, {**data, "name": ""}, expected=400)
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda name: call(base, self.user, {**data, "name": name},
                                expected=(200, 409)), ["常用条件", " 常用条件 "]))
        self.assertEqual(results.count(409), 1)
        call(base, self.user, {**data, "filters": {"courtLevel": "HIGH", "keyword": "合同"}}, expected=409)
        item, = call(base, self.user, kind="cases")
        self.assertEqual(item["name"], "常用条件")
        self.assertEqual(item["filters"], {"keyword": "合同", "courtLevel": "HIGH"})
        self.assertEqual(call(base, self.other, kind="cases", userId=self.user["userId"]), [])
        self.assertEqual(call(base, self.user, kind="regulations"), [])
        path = base + "/" + str(item["id"])
        call(path, self.other, method="DELETE", expected=404)
        for i in range(1, 20):
            call(base, self.user, {**data, "filters": {"causeName": "案由" + str(i)}})
        call(base, self.user, {**data, "filters": {"keyword": "已满"}}, expected=409)
        call(base, self.user, {**data, "kind": "regulations", "filters": {"lawType": "法律"}})
        self.assertEqual(len(call(base, self.user, kind="regulations")), 1)
        call(path, self.user, method="DELETE")
        self.assertEqual(len(call(base, self.user, kind="cases")), 19)

    def test_deadlines(self):
        org = register("ENTERPRISE", "dates")
        base, ip = "/contract/enterprise", "/contract/ip"
        url = base + "/deadlines"
        today = business_date()
        end = today + timedelta(days=30)
        call(url, self.user, expected=403)
        call(url, org, days=-1, expected=400)
        call(url, org, days=367, expected=400)
        contract = call(base, org, {"title": TAG, "content": "到期日测试", "expireDate": today.isoformat()})
        self.assertEqual(call(url, org)["total"], 0)
        transition = base + "/" + str(contract["id"]) + "/transition"
        call(transition, org, method="POST", action="SUBMIT", revision=1)
        self.assertEqual(call(url, org, days=0)["list"][0]["daysToExpire"], 0)
        data = {"name": TAG, "ipType": "PATENT", "status": "GRANTED", "expireDate": end.isoformat() + "T23:59:59"}
        patent = call(ip, org, data)
        call(ip, org, {**data, "status": "INVALID"})
        call(ip, org, {**data, "expireDate": (end + timedelta(days=1)).isoformat() + "T00:00:00"})
        call(ip, org, {**data, "expireDate": (today - timedelta(days=1)).isoformat() + "T23:59:59"})
        first = call(url, org, size=1)
        self.assertEqual((first["total"], first["list"][0]["kind"]), (2, "CONTRACT"))
        second = call(url, org, size=1, page=2)["list"][0]
        self.assertEqual((second["kind"], second["id"], second["daysToExpire"]), ("IP", patent["id"], 30))
        self.assertEqual(len(call(ip + "/expiring", org, days=30)), 1)
        self.assertEqual(call(url, self.org2, enterpriseId=patent["enterpriseId"])["total"], 0)
        self.assertEqual(call(ip + "/list", org, recordId=patent["id"])["total"], 1)
        self.assertEqual(call(ip + "/list", self.org2, recordId=patent["id"])["total"], 0)
        call(transition, org, method="POST", action="SIGN", revision=1, signerName=TAG)
        self.assertEqual(call(url, org, days=7)["list"][0]["status"], "SIGNED")
        call(transition, org, method="POST", action="ARCHIVE", revision=1)
        self.assertEqual(call(url, org, days=7)["total"], 0)

    def test_account_audit_privacy(self):
        data = {"account": TAG + "audit", "password": secrets.token_urlsafe(20),
                "nickname": "仅供测试", "phone": "01012345678"}
        created = call("/user", self.admin, data)
        self.assertNotIn("password", created)
        user_id = created["id"]
        call("/user", self.admin, {"id": user_id, "status": 0}, method="PUT")
        call("/user/" + str(user_id), self.admin, method="DELETE")
        call("/user/" + str(user_id), self.admin, method="DELETE", expected=404)
        base = "/user/operation-log"
        filters = {"type": "ACCOUNT", "keyword": "账号 #" + str(user_id)}
        rows = call(base + "/list", self.admin, **filters)["list"]
        self.assertEqual([row["action"] for row in rows],
                         [action + "账号 #" + str(user_id) for action in ("删除", "修改", "新增")])
        exported = call(base + "/export", self.admin, filters)
        self.assertEqual(exported["count"], 3)
        for value in data.values():
            self.assertNotIn(value, exported["csv"])

    def test_operation_logs(self):
        base = "/user/operation-log"
        call(base + "/types", self.user, expected=403)
        call(base + "/list", self.user, expected=403)
        call(base + "/export", self.user, {}, expected=403)
        call(base + "/export", body={}, expected=401)
        self.assertEqual(call(base + "/types", self.admin)["LAWYER_REVIEW"], "律师审核")
        day = date.today().isoformat()
        filters = {"type": "LAWYER_REVIEW", "startDate": day, "endDate": day, "result": "成功", "keyword": "律师资料"}
        logs = call(base + "/list", self.admin, size=1, **filters)
        self.assertGreaterEqual(logs["total"], 2)
        self.assertEqual(logs["list"][0]["actionType"], "律师审核")
        self.assertEqual(call(base + "/list", self.admin, type="LAWYER_REVIEW", keyword="企业资料")["total"], 0)
        call(base + "/list", self.admin, type="unknown", expected=400)
        call(base + "/list", self.admin, result="unknown", expected=400)
        call(base + "/export", self.admin, {"startDate": "2026-12-01", "endDate": "2026-11-01"}, expected=400)
        file = call(base + "/export", self.admin, filters)
        rows = list(csv.reader(io.StringIO(file["csv"])))
        self.assertEqual(file["count"], logs["total"])
        self.assertEqual(len(rows), file["count"] + 1)
        self.assertTrue(all(row[2] == "律师审核" and row[5] == "成功" for row in rows[1:]))
        self.assertEqual(rows[1][3], logs["list"][0]["action"])
        export_log = call(base + "/list", self.admin, type="EXPORT")["list"][0]
        self.assertNotIn(filters["keyword"], export_log["action"])

    def test_case_workspace(self):
        owner = register("LAWYER", "workspace")
        cases, tasks = "/consultation/case", "/consultation/tasks"
        cid, another = [call(cases, owner, {"caseName": TAG})["id"] for _ in range(2)]
        case = f"{cases}/{cid}"
        root = case + "/workspace"
        events, notes, documents = [root + "/" + part for part in ("activities", "notes", "documents")]
        call(root, expected=401)
        call(root, self.user, expected=403)
        for endpoint in (root, events, documents):
            call(endpoint, self.lawyer2, lawyerId=owner["userId"], expected=404)
        self.assertEqual(call(root, owner)["matter"]["id"], cid)
        created = call(events, owner)["list"][0]
        self.assertEqual(created["kind"], "CASE")
        call(notes + "/" + str(created["id"]), owner, method="DELETE", revision=1, expected=409)
        call(events, owner, kind="ALL", expected=400)
        call(notes, owner, {"content": "  "}, expected=400)
        call(notes, owner, {"content": "x" * 4001}, expected=400)
        call(notes, self.lawyer2, {"content": "越权"}, expected=404)
        call(notes, owner, {"content": " 核对委托材料% "})
        note = call(events, owner, kind="NOTE", keyword="%")["list"][0]
        self.assertEqual(note["content"], "核对委托材料%")
        note_path = notes + "/" + str(note["id"])
        call(note_path, self.lawyer, {"content": "越权"}, method="PUT", revision=1, expected=404)
        with ThreadPoolExecutor(2) as pool:
            statuses = list(pool.map(lambda t: call(note_path, owner, {"content": t}, method="PUT",
                                revision=1, expected=(200, 409)), ("修改一", "修改二")))
        self.assertEqual(statuses.count(409), 1)
        self.assertTrue(call(events, owner, kind="NOTE")["list"][0]["editTime"])
        call(note_path, owner, method="DELETE", revision=1, expected=409)

        doc, foreign = [call("/document/drafts", user, {"docName": "证据说明", "content": "保密正文"})
                        for user in (owner, register("LAWYER", "otherdocs"))]
        choices = call(documents, owner, linked=False, keyword="证据")["list"]
        self.assertEqual([x["id"] for x in choices], [doc["id"]])
        self.assertNotIn("data", choices[0])
        link = documents + "/" + str(doc["id"])
        call(link, self.lawyer2, method="POST", expected=404)
        call(documents + "/" + str(foreign["id"]), owner, method="POST", expected=404)
        call(link, owner, method="POST")
        call(link, owner, method="POST", expected=409)
        self.assertEqual(call(documents, owner, linked=False)["total"], 0)
        self.assertTrue(call(documents, owner)["list"][0]["linkedAt"])
        call(link, owner, method="DELETE")
        self.assertEqual(call("/document/records/" + str(doc["id"]), owner)["data"], "保密正文")
        call(link, owner, method="POST")

        yesterday = (business_date() - timedelta(days=1)).isoformat()
        payload = {"title": "私密任务", "caseId": cid, "dueDate": yesterday}
        tid = call(tasks, owner, payload)
        call(tasks, owner, {**payload, "caseId": another})
        self.assertEqual(call(tasks, owner, caseId=cid)["total"], 1)
        counts = call(root, owner)["counts"]
        self.assertEqual(counts, {"pending": 1, "overdue": 1, "nextDue": yesterday, "documents": 1, "notes": 1})
        call(f"{tasks}/{tid}", owner, {**payload, "caseId": another}, method="PUT", revision=1)
        self.assertEqual(call(root, owner)["counts"]["pending"], 0)
        self.assertEqual(call(tasks, owner, caseId=another)["total"], 2)
        self.assertEqual(call(events, owner, kind="TASK")["total"], 2)
        self.assertNotIn("私密任务", str(call(events, owner)))
        self.assertNotIn("保密正文", str(call(events, owner)))
        call(case + "/transition", owner, method="POST", action="CLOSE")
        self.assertEqual(call(events, owner, size=1)["list"][0]["content"], "案件结案")
        self.assertEqual(call(events, owner, kind="CASE", size=1, page=2)["list"][0]["id"], created["id"])
        call(note_path, owner, method="DELETE", revision=2)
        self.assertEqual(call(root, owner)["counts"]["notes"], 0)
        call(case, owner, method="DELETE")
        call(root, owner, expected=404)
        self.assertEqual(call("/document/records/" + str(doc["id"]), owner)["data"], "保密正文")
        other = f"{cases}/{another}/workspace"
        call(other + "/documents/" + str(doc["id"]), owner, method="POST")
        call("/document/records/" + str(doc["id"]), owner, method="DELETE")
        self.assertEqual(call(other, owner)["counts"]["documents"], 0)

    def test_contract_obligations(self):
        org = register("ENTERPRISE", "plans")
        base = "/contract/enterprise"
        board = base + "/obligations"
        summary = board + "/summary"
        call(board, expected=401)
        call(summary, self.user, expected=403)
        call(board, self.lawyer, expected=403)
        text = "第一条 支付首款。\r\n第二条\r\n支付尾款。\r\n第三条 分批验收。"
        contract = call(base, org, {"title": "采购合同", "contractNo": "XZ-088", "partyB": "合作方", "content": text})
        cid = contract["id"]
        path = f"{base}/{cid}"
        today = business_date()
        now = today.isoformat()
        future = (today + timedelta(days=3)).isoformat()
        past = (today - timedelta(days=2)).isoformat()
        data = {"category": "RECEIVE", "title": "验收后尾款", "dueDate": past, "assignee": "王经理",
                "amount": "1234.50", "clause": "第二条\n支付尾款。", "description": "核对账单", "remindDays": 3}

        def add(payload, account=org, contract_id=cid, revision=1, expected=200):
            return call(board, account, payload, contractId=contract_id, contractRevision=revision, expected=expected)

        add(data, expected=409)
        call(path + "/transition", org, method="POST", revision=1, action="SUBMIT")
        add(data, expected=409)
        call(path + "/transition", org, method="POST", revision=1, action="SIGN", signerName=TAG)
        add(data, self.org2, expected=404)
        add(data, revision=2, expected=409)
        for invalid in ({"title": " "}, {"category": "FAKE"}, {"clause": "支付"}, {"clause": "未约定"},
                        {"dueDate": None}, {"amount": "0.00"}, {"amount": "0.001"}, {"amount": "-20"},
                        {"amount": "120000000000000"}, {"category": "ACCEPT"}, {"remindDays": -1},
                        {"remindDays": 366}, {"description": "0" * 2001}):
            add({**data, **invalid}, expected=400)
        oid = add({**data, "status": "DONE", "enterpriseId": 999})
        item = board + "/" + str(oid)
        change = item + "/transition"
        history = item + "/history"
        self.assertEqual(call(board, self.org2, contractId=cid)["records"]["total"], 0)
        call(history, self.org2, expected=404)
        call(item, self.org2, data, method="PUT", revision=1, expected=404)
        call(change, self.org2, {"action": "CANCEL", "note": "无权限"}, revision=1, expected=404)
        self.assertEqual(call(summary, org)["overdue"], 1)
        new = call(board, org, bucket="OVERDUE")["records"]["list"][0]
        self.assertEqual((new["status"], new["amount"], new["daysLeft"], new["contractRevision"]),
                         ("OPEN", "1234.50", -2, 1))
        self.assertEqual(call(history, org)["total"], 1)
        call(path + "/transition", org, method="POST", revision=1, action="ARCHIVE")
        add({**data, "category": "PAY", "dueDate": now, "title": "运输费", "amount": "0.10", "clause": None})
        add({**data, "category": "ACCEPT", "dueDate": future, "title": "第二批验收", "amount": None})
        later = call(base, org, {"title": "补充协议", "content": "独立签约"})
        for action in ("SUBMIT", "SIGN"):
            call(base + "/" + str(later["id"]) + "/transition", org, method="POST",
                 revision=1, action=action, signerName=TAG)
        add({**data, "title": "另笔收款", "clause": None, "amount": "0.20", "assignee": "许经理",
             "dueDate": future, "remindDays": 2}, contract_id=later["id"])
        counts = call(summary, org)
        self.assertEqual((counts["total"], counts["pending"], counts["overdue"], counts["dueToday"], counts["upcoming"]),
                         (4, 4, 1, 1, 1))
        self.assertEqual((counts["today"], counts["receivable"], counts["payable"]), (now, "1234.70", "0.10"))
        for bucket, number in [("ALL", 4), ("OPEN", 4), ("OVERDUE", 1), ("TODAY", 1), ("UPCOMING", 1), ("DONE", 0)]:
            view = call(board, org, bucket=bucket, size=1)
            self.assertEqual(view["records"]["total"], number)
            self.assertEqual(view["counts"], counts)
        self.assertEqual(call(board, org, contractId=cid, obligationId=oid)["records"]["total"], 1)
        self.assertEqual(call(board, org, contractId=later["id"], obligationId=oid)["records"]["total"], 0)
        self.assertEqual(call(board, org, size=1, page=2)["records"]["list"][0]["title"], "运输费")
        for field, value in [("assignee", "王"), ("keyword", "合作方"), ("keyword", "XZ-088"), ("contractId", cid)]:
            self.assertEqual(call(board, org, **{field: value})["counts"]["total"], 3)
        self.assertEqual(call(board, org, keyword="%", category="PAY")["records"]["total"], 0)
        self.assertEqual(call(board, org, fromDate=now, toDate=future, category="RECEIVE")["counts"]["total"], 1)
        call(board, org, bucket="bad", expected=400)
        call(board, org, fromDate=future, toDate=now, expected=400)
        call(item, org, {**data, "clause": "支付"}, revision=1, method="PUT", expected=400)
        with ThreadPoolExecutor(2) as pool:
            updates = list(pool.map(lambda n: call(item, org, {**data, "amount": n, "dueDate": future},
                                method="PUT", revision=1, expected=(200, 409)), ("56.70", "99.90")))
        self.assertEqual(updates.count(409), 1)
        self.assertEqual(call(summary, org)["overdue"], 0)
        finish = {"action": "COMPLETE", "completedOn": now, "note": "核对回单编号 003"}
        call(change, org, finish, revision=1, expected=409)
        call(change, org, {**finish, "completedOn": future}, revision=2, expected=400)
        call(change, org, finish, revision=2)
        call(change, org, finish, revision=3, expected=409)
        call(item, org, data, revision=3, method="PUT", expected=409)
        self.assertEqual(call(board, org, bucket="DONE")["records"]["list"][0]["completedOn"], now)
        self.assertEqual(call(summary, org)["receivable"], "0.20")
        call(change, org, {"action": "REOPEN", "note": "复核"}, revision=3)
        call(change, org, {"action": "CANCEL", "note": " "}, revision=4, expected=400)
        call(change, org, {"action": "CANCEL", "note": "变更计划"}, revision=4)
        self.assertEqual(call(summary, org)["canceled"], 1)
        events = call(history, org)["list"]
        self.assertEqual([x["action"] for x in events], ["CANCEL", "REOPEN", "COMPLETE", "EDIT", "CREATE"])
        self.assertEqual(events[2]["note"], finish["note"])
        self.assertTrue(all(event["clause"] == "第二条\r\n支付尾款。" for event in events))
        self.assertEqual((events[-1]["amount"], events[-1]["dueDate"]), ("1234.50", past))
        self.assertEqual(call(history, org, size=2, page=3)["list"][0]["revision"], 1)
        self.assertEqual(call(path + "/versions/1", org)["content"], text)
        self.assertEqual(call(path, org)["status"], "ARCHIVED")

    def test_research_library(self):
        library, regs = "/case/research", "/case/regulation"
        owner = register("LAWYER", "research")
        law = call(regs, self.admin, {"title": TAG + "测试资料", "content": "法规简介", "issuingAuthority": "示例",
                                      "sourceUrl": "https://example.org/sample"})
        path = regs + "/" + str(law["id"])
        article = call(path + "/articles", self.admin, {"articleNo": "第二条", "content": "第一次录入"})
        target = {"kind": "ARTICLE", "targetId": article["id"]}
        data = {"folder": " 合同审阅 ", "note": " 注意交付要求% ", "userId": self.other["userId"]}
        call(library, expected=401)
        call(library, owner, {}, kind="INVALID", targetId=10, expected=400)
        call(library, owner, {}, kind="ARTICLE", targetId=9223372036854775807, expected=404)
        call(library, owner, {"folder": "z" * 49}, expected=400, **target)
        call(library, owner, {"note": "z" * 4001}, expected=400, **target)
        self.assertIsNone(call(library + "/find", owner, **target))
        entry = call(library, owner, data, **target)
        self.assertEqual((entry["folder"], entry["note"], entry["state"]), ("合同审阅", "注意交付要求%", "SAVED"))
        self.assertEqual(entry["title"], law["title"] + " · 第二条")
        call(library, owner, data, expected=409, **target)
        document = call(library, owner, {}, kind="REGULATION", targetId=law["id"])
        self.assertEqual(call(library, owner, folder="合同审阅")["total"], 1)
        self.assertEqual(call(library, owner, unfiled=True)["list"][0]["id"], document["id"])
        self.assertEqual(call(library, owner, keyword="%")["total"], 1)
        self.assertEqual(call(library, owner, kind="ARTICLE")["total"], 1)
        self.assertEqual(call(library + "/folders", owner)[0]["name"], "合同审阅")
        self.assertEqual(call(library, self.other, userId=owner["userId"])["total"], 0)
        self.assertIsNone(call(library + "/find", self.other, **target))
        ref = library + "/" + str(entry["id"])
        call(ref + "/source", self.other, expected=404)
        call(ref, self.other, data, revision=1, method="PUT", expected=409)
        call(ref, self.other, revision=1, method="DELETE", expected=409)
        source = call(ref + "/source", owner)
        self.assertEqual(source["content"], "第一次录入")
        self.assertEqual(source["sourceUrl"], law["sourceUrl"])
        article_path = regs + "/articles/" + str(article["id"])
        article = call(article_path, self.admin, {**article, "content": "第二次录入"}, method="PUT")
        self.assertEqual(call(library, owner, attention=True)["total"], 1)
        updated = call(ref + "/source", owner)
        self.assertEqual((updated["state"], updated["content"]), ("CHANGED", "第二次录入"))
        call(article_path, self.admin, {**article, "content": "第三次录入"}, method="PUT")
        call(ref + "/acknowledge", owner, {"stamp": updated["stamp"]}, method="PUT", revision=1, expected=409)
        live = call(ref + "/source", owner)
        call(ref + "/acknowledge", owner, {"stamp": live["stamp"]}, method="PUT", revision=1)
        self.assertEqual(call(library, owner, attention=True)["total"], 0)
        call(ref, owner, data, revision=1, method="PUT", expected=409)
        call(ref, owner, {"folder": "要点", "note": "后续核对"}, revision=2, method="PUT")
        self.assertEqual(call(library + "/find", owner, **target)["revision"], 3)
        cid, second = [call("/consultation/case", owner, {"caseName": TAG})["id"] for _ in range(2)]
        foreign_case = call("/consultation/case", self.lawyer2, {"caseName": TAG})["id"]
        call(library, self.other, caseId=cid, expected=403)
        call(library, owner, caseId=foreign_case, expected=404)
        call(ref + "/cases/" + str(foreign_case), self.lawyer2, method="POST", expected=404)
        call(ref + "/cases/" + str(foreign_case), owner, method="POST", expected=404)
        linked = ref + "/cases/" + str(cid)
        call(linked, owner, method="POST")
        call(linked, owner, method="POST", expected=409)
        call(ref + "/cases/" + str(second), owner, method="POST")
        self.assertEqual(call(library, owner, caseId=cid)["list"][0]["id"], entry["id"])
        self.assertEqual(call(library, owner, caseId=cid, excludeLinked=True)["total"], 1)
        call(linked, owner, method="DELETE")
        self.assertEqual(call(library, owner, caseId=cid)["total"], 0)
        self.assertEqual(call(library, owner, caseId=second)["total"], 1)
        call(path, self.admin, method="DELETE", revision=call(path)["revision"])
        call(ref + "/source", owner, expected=404)
        withdrawn = call(library, owner, attention=True)
        self.assertEqual(withdrawn["total"], 2)
        self.assertTrue(all(not x.get("excerpt") and x["state"] == "UNAVAILABLE" for x in withdrawn["list"]))
        self.assertEqual(call(library, owner, caseId=second)["list"][0]["note"], "后续核对")
        call(ref, owner, revision=3, method="DELETE")
        self.assertEqual(call(library, owner, caseId=second)["total"], 0)
        cases = call("/case/search", size=1)["list"]
        if cases:
            saved = call(library, owner, {"note": "示例案例"}, kind="CASE", targetId=cases[0]["id"])
            self.assertEqual(saved["title"], cases[0]["causeName"])
            self.assertEqual(call(library + "/" + str(saved["id"]) + "/source", owner)["state"], "SAVED")

    def test_regulation_maintenance(self):
        base = "/case/regulation"
        url = base + "/maintenance"
        call(url, expected=401)
        call(url, self.user, expected=403)
        call(url, self.lawyer, expected=403)
        call(url, self.admin, issue="INVALID", expected=400)
        tag = TAG + "维护"
        create = {"title": tag + "甲", "lawType": "法规演示", "revision": 88}
        law = call(base, self.admin, create)
        other = call(base, self.admin, {**create, "title": tag + "乙", "status": "待核对",
                     "issuingAuthority": "测试", "sourceUrl": "https://example.org/draft"})
        self.assertEqual(law["revision"], 1)
        path = base + "/" + str(law["id"])
        other_path = base + "/" + str(other["id"])
        article = call(path + "/articles", self.admin, {"articleNo": "第一条", "content": "测试%单据"})
        checklist = call(url, self.admin, keyword=tag, size=1)
        self.assertEqual(checklist["counts"],
                         {"total": 2, "missingSource": 1, "missingStatus": 1, "missingAuthority": 1, "noArticles": 1})
        self.assertEqual(checklist["records"]["total"], 2)
        for issue in ("SOURCE", "STATUS", "AUTHORITY", "ARTICLES"):
            rows = call(url, self.admin, keyword=tag, issue=issue)["records"]
            self.assertEqual(rows["total"], 1)
            self.assertEqual(rows["list"][0]["id"], (other if issue == "ARTICLES" else law)["id"])
        matched = call(url, self.admin, keyword=tag + " %", lawType=create["lawType"])["records"]
        self.assertEqual((matched["total"], matched["list"][0]["articleCount"]), (1, 1))
        self.assertNotIn("测试%单据", str(matched["list"][0]))
        self.assertEqual(call(path)["revision"], 2)
        call(path, self.admin, method="DELETE", revision=1, expected=409)
        call(path, self.admin, method="DELETE", expected=400)
        call(base, self.admin, {"id": law["id"], "title": "无版本"}, method="PUT", expected=400)
        update = {**law, "revision": 2, "sourceUrl": "https://example.org/updated"}
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda x: call(base, self.admin, {**update, "title": tag + x},
                                method="PUT", expected=(200, 409)), ("甲1", "甲2")))
        self.assertEqual(results.count(409), 1)
        self.assertEqual(call(url, self.admin, keyword=tag)["counts"]["missingSource"], 0)
        self.assertEqual(call(path)["revision"], 3)
        article_path = base + "/articles/" + str(article["id"])
        edited = call(article_path, self.admin, {**article, "regulationId": other["id"], "content": "新内容"}, method="PUT")
        self.assertEqual((edited["revision"], edited["regulationId"]), (2, law["id"]))
        call(article_path, self.admin, article, method="PUT", expected=409)
        call(article_path, self.admin, method="DELETE", revision=1, expected=409)
        self.assertEqual(call(path)["revision"], 4)
        self.assertEqual(call(path + "/articles")[0]["content"], "新内容")
        call(article_path, self.admin, method="DELETE", revision=2)
        self.assertEqual(call(path)["revision"], 5)
        call(path, self.admin, method="DELETE", revision=5)
        call(path + "/articles", self.admin, article, expected=404)
        call(other_path, self.admin, method="DELETE", revision=1)

    def test_case_checklist(self):
        owner = register("LAWYER", "checklist")
        cid, other = [call("/consultation/case", owner, {"caseName": TAG})["id"] for _ in range(2)]
        base = "/consultation/tasks"
        path = f"{base}/case/{cid}/checklist"
        sample = {"items": [{"title": "整理发票", "dueDate": date.today().isoformat()},
                            {"title": "补齐材料"}, {"title": "  整理发票 "}]}
        call(path, self.user, sample, expected=403)
        call(path, self.lawyer, sample, expected=404)
        for items in ([], [None], [{"title": "x"}] * 21, [{"title": "x"}, {"title": "  "}],
                      [{"title": "不应留下任务"}, {"title": "无效日期", "dueDate": "0001-10-01"}]):
            call(path, owner, {"items": items}, expected=400)
        self.assertEqual(call(base, owner)["total"], 0)
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda _: call(path, owner, sample), range(2)))
        self.assertEqual(sorted(r["created"] for r in results), [0, 2])
        self.assertEqual(sorted(r["skipped"] for r in results), [1, 3])
        self.assertEqual(call(f"{base}/case/{other}/checklist", owner, sample)["created"], 2)
        saved = call(base, owner, caseId=cid)
        self.assertEqual(saved["total"], 2)
        self.assertEqual(saved["list"][0]["title"], "整理发票")
        self.assertEqual(saved["list"][0]["dueDate"], date.today().isoformat())
        self.assertEqual(call(f"/consultation/case/{cid}/workspace/activities", owner, kind="TASK")["total"], 2)
        call(f"{base}/{saved['list'][1]['id']}/done", owner, method="PUT", revision=1, done=True)
        self.assertEqual(call(path, owner, sample)["created"], 1)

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
