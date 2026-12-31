"""Install or migrate the shared MySQL schema. No drop, truncate or demo data on upgrade."""
import argparse
import re
import subprocess
import tempfile

from config import ROOT, environment
from research_data import import_library

DOCS = ROOT / "docs"
SCHEMA = (
    "phase15-library-sync",
    "init-database", "phase1-compliance", "phase2-contract", "phase4-lawyer",
    "phase5-investment", "phase6-legal-review", "phase7-team", "phase7-system-config",
    "phase8-operation-log", "seed-regulations", "seed-regulation-articles", "phase10-platform",
    "phase11-workspaces", "phase12-matters", "phase13-research", "phase14-agenda", "phase16-inbox", "phase17-workflow", "phase18-studio-inbox",
    "phase19-law-watch", "phase20-case-watch", "phase21-case-follow", "phase22-board", "phase23-team", "phase24-handover", "phase25-report", "phase26-report-archive", "phase27-review-draft",
)
TENANT_TABLES = (
    "enterprise_contract", "ip_record", "investment_record", "legal_review",
    "compliance_answer", "compliance_report", "contract_record",
)
LOOKUP_INDEXES = (
    ("case_government", "idx_case_freshness", "status,changed_at"),
    ("library_sync_item", "idx_library_published", "state,published_on,feed"),
    ("notification", "idx_inbox_owner", "user_id,is_read,create_time,id"),
    ("agenda_event", "idx_agenda_owner", "user_id,owner_role,event_date,start_time,id"),
    ("lawyer_task", "idx_task_case", "case_id,lawyer_id,done,due_date,id"),
    ("document_record", "idx_document_recent", "user_id,create_time,id"),
    ("enterprise_contract", "idx_contract_due", "enterprise_id,status,expire_date"),
    ("ip_record", "idx_ip_due", "enterprise_id,status,expire_date"),
)


def script(name):
    # Historical SQL files explicitly select the original database. Always use the CLI database.
    sql = (DOCS / (name + ".sql")).read_text(encoding="utf-8-sig")
    return re.sub(r"^(?:USE `?fazhitong`?|CREATE DATABASE IF NOT EXISTS fazhitong [^;]*);\s*",
                  "", sql, flags=re.MULTILINE | re.IGNORECASE)


class Database:
    def __init__(self, env):
        self.name = env.get("DB_NAME", "fazhitong")
        if not re.fullmatch(r"[a-zA-Z0-9_]{1,64}", self.name):
            raise SystemExit("DB_NAME 仅允许字母、数字或下划线")
        if not env.get("DB_PASSWORD"):
            raise SystemExit("请设置 DB_PASSWORD")
        self.command = [
            env.get("MYSQL_BIN", "mysql"), "--no-defaults", "--protocol=TCP",
            "--default-character-set=utf8mb4", "--batch", "--skip-column-names",
            "--host=" + env.get("DB_HOST", "127.0.0.1"), "--port=" + env.get("DB_PORT", "3306"),
            "--user=" + env.get("DB_USERNAME", "fazhitong"),
        ]
        self.env = dict(env, MYSQL_PWD=env["DB_PASSWORD"])

    def execute(self, sql, *, server=False):
        args = self.command if server else self.command + [self.name]
        try:
            result = subprocess.run(args, input=sql, env=self.env, encoding="utf-8",
                                    stdout=subprocess.PIPE, check=True)
        except FileNotFoundError:
            raise SystemExit("找不到 mysql 客户端，请设置 MYSQL_BIN") from None
        except subprocess.CalledProcessError:
            raise SystemExit("操作未完成，请检查以上 MySQL 错误。") from None
        return result.stdout.strip()

    def execute_stream(self, statements):
        """Feed one transaction in bounded chunks. Never buffer the entire archive as SQL."""
        # The output is normally just one count row. Drain to a file so a verbose
        # client cannot block on stdout while the remaining statements are written.
        with tempfile.TemporaryFile() as result:
            try:
                client = subprocess.Popen(self.command + [self.name], env=self.env,
                                          stdin=subprocess.PIPE, stdout=result)
            except FileNotFoundError:
                raise SystemExit("找不到 mysql 客户端，请设置 MYSQL_BIN") from None
            with client:
                try:
                    with client.stdin as stream:
                        for part in statements:
                            stream.write(part.encode("utf-8"))
                            stream.write(b"\n")
                except BrokenPipeError:
                    raise SystemExit("导入中断，请检查以上 MySQL 错误。") from None
                if client.wait():
                    raise SystemExit("操作未完成，请检查以上 MySQL 错误。")
            result.seek(0)
            return result.read().decode("utf-8").strip()

    def columns(self):
        data = self.execute("SELECT table_name, column_name FROM information_schema.columns "
                            "WHERE table_schema=DATABASE()")
        return {tuple(row.split("\t")) for row in data.splitlines()}

    def install(self, demo):
        existing = self.execute("SELECT COUNT(*) FROM information_schema.tables "
                                f"WHERE table_schema='{self.name}'", server=True)
        if existing != "0":
            raise SystemExit("目标库非空，已停止初始化。升级已有数据库请使用 migrate。")
        self.execute(f"CREATE DATABASE IF NOT EXISTS `{self.name}` CHARACTER SET utf8mb4 "
                     "COLLATE utf8mb4_unicode_ci", server=True)
        self.execute(script("init-database"))
        self.migrate()
        seeds = ["seed-templates", "seed-templates-2"]
        if demo:
            seeds.append("seed-data")
        for name in seeds:
            print("导入", name)
            self.execute(script(name))
        import_library(self)

    def has_unique_key(self, table, keys="user_id"):
        count = self.execute(
            "SELECT COUNT(*) FROM (SELECT index_name FROM information_schema.statistics "
            f"WHERE table_schema=DATABASE() AND table_name='{table}' AND non_unique=0 "
            "GROUP BY index_name HAVING COUNT(*)=COUNT(column_name) AND COUNT(sub_part)=0 "
            f"AND GROUP_CONCAT(column_name ORDER BY seq_in_index)='{keys}') AS idx")
        return count != "0"

    def missing_lookup_indexes(self):
        rows = self.execute(
            "SELECT table_name, index_name, "
            "GROUP_CONCAT(IF(sub_part IS NULL, COALESCE(column_name,'*'), '*') ORDER BY seq_in_index) "
            "FROM information_schema.statistics WHERE table_schema=DATABASE() AND is_visible='YES' "
            "AND index_type='BTREE' GROUP BY table_name, index_name")
        existing = [line.split("\t") for line in rows.splitlines()]
        for table, name, keys in LOOKUP_INDEXES:
            # Reuse operator-created indexes with an equivalent leading column sequence.
            if any(t == table and (cols + ",").startswith(keys + ",") for t, _, cols in existing):
                continue
            if any(t == table and n == name for t, n, _ in existing):
                raise SystemExit(f"索引 {table}.{name} 已用于其他字段，请核对并保留原索引")
            yield table, name, keys

    def workspace_bounds(self):
        # Ignore MySQL's cached statistics, especially immediately after ALTER or a new login.
        maximum = self.execute("SELECT GREATEST(1, (SELECT IFNULL(MAX(id),0) FROM enterprise_workspace),"
                               + ",".join(f"(SELECT IFNULL(MAX(enterprise_id),0) FROM {t})"
                                          for t in TENANT_TABLES) + ")")
        next_id = self.execute("SET SESSION information_schema_stats_expiry=0; "
                               "SELECT AUTO_INCREMENT FROM information_schema.tables "
                               "WHERE table_schema=DATABASE() AND table_name='enterprise_workspace'")
        if not next_id.isdigit():
            raise SystemExit("enterprise_workspace 主键未启用自增，请核对表结构")
        return int(maximum), int(next_id)

    def migrate(self):
        before = self.columns()
        if ("user", "account") not in before or ("enterprise_contract", "enterprise_id") not in before:
            raise SystemExit("没有识别到法智通基础库。请核对 DB_NAME 或对空库使用 init。")

        # MySQL DDL commits implicitly. Refuse ambiguous identities before the first write.
        for table in ("enterprise_info", "enterprise_workspace"):
            if (table, "user_id") in before and not self.has_unique_key(table):
                duplicates = self.execute(f"SELECT COUNT(*) FROM (SELECT user_id FROM {table} "
                                          "GROUP BY user_id HAVING COUNT(*)>1) AS duplicated")
                if duplicates != "0":
                    raise SystemExit(f"同一账号存在多条记录。请备份并人工核对 {table}，未自动合并。")

        # Only take table definitions from existing scripts. Never replay seeds on upgrade.
        for name in SCHEMA:
            definitions = re.findall(r"^CREATE TABLE IF NOT EXISTS .*?^\) ENGINE=.*?;",
                                     script(name), re.MULTILINE | re.DOTALL)
            if not definitions:
                raise SystemExit("未识别到表定义 " + name)
            self.execute("\n".join(definitions))

        if self.short_case_source():
            self.execute("ALTER TABLE case_government MODIFY COLUMN source VARCHAR(512) NULL")
        columns = self.columns()
        additions = [
            ("case_follow", "field_stamps", "VARCHAR(600) NULL"),
            ("case_follow_event", "changed_fields", "VARCHAR(200) NULL"),
            ("library_sync_job", "resume_page", "INT UNSIGNED NOT NULL DEFAULT 1"),
            ("library_sync_item", "published_on", "DATE NULL"),
            ("library_sync_item", "review_reason", "VARCHAR(32) NULL"),
            ("library_sync_item", "review_requested_at", "DATETIME NULL"),
            ("case_government", "judgment_basis", "TEXT NULL"),
            ("case_government", "changed_at", "DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) "
             "ON UPDATE CURRENT_TIMESTAMP(6)"),
            ("enterprise_contract", "signer_name", "VARCHAR(64) NULL"),
            ("enterprise_contract", "sign_cert_no", "VARCHAR(128) NULL"),
            ("enterprise_contract", "sign_time", "DATETIME NULL"),
            ("enterprise_contract", "archive_time", "DATETIME NULL"),
            ("document_record", "doc_name", "VARCHAR(255) NULL"),
            ("regulation", "source_url", "VARCHAR(2048) NULL"),
            ("regulation", "revision", "INT NOT NULL DEFAULT 1"),
            ("regulation_article", "revision", "INT NOT NULL DEFAULT 1"),
        ]
        additions.extend(re.findall(r"^ALTER TABLE `?(\w+)`? ADD COLUMN (\w+) (.+);$",
                                   script("phase10-platform"), re.MULTILINE))
        for table, column, ddl in additions:
            if (table, column) not in columns:
                print("补充", table + "." + column)
                self.execute(f"ALTER TABLE `{table}` ADD COLUMN `{column}` {ddl}")

        for table in ("enterprise_info", "enterprise_workspace"):
            if not self.has_unique_key(table):
                self.execute(f"ALTER TABLE {table} ADD UNIQUE KEY uk_enterprise_user (user_id)")

        for table, name, keys in list(self.missing_lookup_indexes()):
            print("补充索引", table + "." + name)
            self.execute(f"ALTER TABLE `{table}` ADD INDEX `{name}` ({keys})")

        # Legacy clients frequently supplied enterprise_id=1. Never guess the owner.
        maximum, next_id = self.workspace_bounds()
        if next_id <= maximum:
            self.execute(f"ALTER TABLE enterprise_workspace AUTO_INCREMENT={maximum + 1}")
        if self.execute("SELECT COUNT(*) FROM compliance_question") == "0":
            questions = script("phase1-compliance").split("INSERT INTO `compliance_question`", 1)[1]
            self.execute("INSERT INTO `compliance_question`" + questions.split(";", 1)[0] + ";")
        if self.execute("SELECT COUNT(*) FROM permission") == "0":
            self.execute(script("phase6-role"))
        self.execute(script("phase7-system-config"))
        self.execute(script("phase9-regulation-source"))
        self.check()

    def short_case_source(self):
        return self.execute(
            "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() "
            "AND table_name='case_government' AND column_name='source' "
            "AND character_maximum_length<512") == "1"

    def check(self):
        if self.short_case_source():
            raise SystemExit("案例来源字段长度不足，请先执行 migrate")
        columns = self.columns()
        tables = {row[0] for row in columns}
        expected = {table for name in SCHEMA for table in
                    re.findall(r"^CREATE TABLE IF NOT EXISTS `?(\w+)", script(name), re.MULTILINE)}
        if expected - tables:
            raise SystemExit("缺少表 " + ", ".join(sorted(expected - tables)))
        required = set(re.findall(r"^ALTER TABLE `?(\w+)`? ADD COLUMN (\w+)",
                                  script("phase10-platform"), re.MULTILINE))
        required.update({("regulation", "revision"), ("regulation_article", "revision"),
                         ("case_government", "judgment_basis"), ("case_government", "changed_at"),
                         ("document_record", "doc_name"),
                         ("enterprise_workspace", "user_id"), ("contract_version", "revision"),
                         ("regulation", "source_url"), ("regulation_article", "article_no"),
                         ("enterprise_contract", "archive_time"), ("lawyer_client", "lawyer_id"),
                         ("lawyer_task", "lawyer_id"), ("lawyer_task", "case_id"),
                         ("lawyer_task", "due_date"), ("lawyer_task", "revision"),
                         ("lawyer_task", "title"), ("lawyer_task", "done"),
                         ("lawyer_task", "completed_at"), ("lawyer_task", "create_time"),
                         ("saved_search", "user_id"), ("saved_search", "kind"),
                         ("saved_search", "name"), ("saved_search", "filters"),
                         ("saved_search", "create_time"), ("saved_search", "id"), ("lawyer_task", "id")})
        for table, names in {
            "notification": "id user_id title content type ref_id is_read create_time",
            "profile_review": "id applicant_id kind profile_id revision decision remark reviewed_at",
            "agenda_snooze": "user_id owner_role source_kind source_id source_revision item_date remind_on",
            "agenda_event": ("id user_id owner_role title event_date start_time end_time location note "
                             "case_id contract_id revision create_time update_time"),
            "lawyer_case_activity": "id lawyer_id case_id kind content revision create_time edit_time",
            "lawyer_case_document": "case_id record_id create_time",
            "studio_review_draft": "task_id section_no revision editor_id body updated_at",
            "research_report_version": "id user_id title materials payload saved_at",
            "research_report": "user_id revision payload updated_at",
            "research_entry": ("id user_id kind target_id saved_title source_stamp folder note revision "
                               "create_time update_time"),
            "lawyer_case_reference": "case_id entry_id create_time",
            "contract_obligation": ("id enterprise_id contract_id contract_revision title category assignee "
                                    "due_date remind_days amount clause description status completed_on "
                                    "revision create_time update_time"),
            "contract_obligation_event": ("id obligation_id revision actor_id action title category assignee "
                                          "due_date remind_days amount clause description completed_on note create_time"),
            "library_sync_job": ("feed state last_attempt last_success next_check requested_at lease_until "
                                 "lease_token added articles reviewed failures resume_page message"),
            "library_sync_item": "source_url feed title state checked_at published_on review_reason review_requested_at",
            "case_follow": "id user_id case_id stamp field_stamps checked_at",
            "case_follow_event": "id follow_id kind changed_fields found_at is_read",
            "case_watch": "id search_id baseline started_at checked_at",
            "case_watch_hit": "watch_id case_id found_at is_read",
            "law_watch": "id user_id title fingerprint summary previous_summary law_id checked_at changed_at",
            "studio_case": "id owner_id name created_at",
            "studio_task": "id case_id handler_id reviewer_id title brief due_date stage review_open revision updated_at",
            "studio_task_event": "id task_id revision actor_id action note owner_only created_at",
            "studio_material": "id task_id name body audience created_at",
            "studio_due": "task_id recipient_id due_date phase sent_at",
            "studio_archive": "id owner_id revision payload updated_at",
            "studio_member": "id owner_id member_id label duty state revision updated_at",
            "studio_batch": "owner_id request_id fingerprint case_id task_ids created_at",
            "studio_review": "id task_id raised_revision question reply feedback state created_at updated_at",
            "studio_effort": "id task_id actor_id work_date minutes note voided created_at",
            "studio_handover": "id owner_id request_id fingerprint source_id target_id operation reason created_at",
            "studio_handover_item": "handover_id task_id duty before_stage after_stage revision file_count sealed_user_id",
            "studio_reference": "ref_id flow_id",
            "studio_flow": "id owner_id first_id second_id kind title brief stage revision updated_at",
            "studio_flow_event": "flow_id revision actor_id action note created_at",
            "library_sync_heartbeat": "id last_seen interval_hours",
        }.items():
            required.update((table, column) for column in names.split())
        if required - columns:
            raise SystemExit("缺少字段 " + ", ".join(".".join(item) for item in sorted(required - columns)))
        if not self.has_unique_key("studio_due", "task_id,recipient_id,due_date,phase"):
            raise SystemExit("studio_due 缺少去重索引，请核对 phase22-board.sql")
        for table, keys in (("studio_member", "owner_id,member_id"), ("studio_batch", "owner_id,request_id")):
            if not self.has_unique_key(table, keys):
                raise SystemExit(f"{table} 缺少唯一索引 ({keys})，请核对 phase23-team.sql")
        for table, keys in (("studio_handover", "owner_id,request_id"),
                            ("studio_handover_item", "handover_id,task_id"),
                            ("studio_handover_item", "task_id,sealed_user_id")):
            if not self.has_unique_key(table, keys):
                raise SystemExit(f"{table} 缺少唯一索引 ({keys})，请核对 phase24-handover.sql")
        for table, keys in (("profile_review", "kind,profile_id,revision"),
                            ("agenda_snooze", "user_id,owner_role,source_kind,source_id")):
            if not self.has_unique_key(table, keys):
                raise SystemExit(f"{table} 缺少唯一索引 ({keys})，请核对 phase16-inbox.sql 并保留原有记录")
        missing = [table + "." + name for table, name, _ in self.missing_lookup_indexes()]
        if missing:
            raise SystemExit("请先执行 migrate 补充索引 " + ", ".join(missing))
        for table in ("enterprise_info", "enterprise_workspace"):
            if not self.has_unique_key(table):
                raise SystemExit(f"{table}.user_id 缺少唯一索引，请先执行 migrate")
        maximum, next_id = self.workspace_bounds()
        if next_id <= maximum:
            raise SystemExit("企业空间编号可能与历史数据冲突，请停止写入并执行 migrate")
        print(f"数据库 {self.name} 结构检查通过，共 {len(tables)} 张表")


def main():
    parser = argparse.ArgumentParser(description="法智通 MySQL 安装与升级")
    parser.add_argument("action", choices=["init", "migrate", "check", "library"])
    parser.add_argument("--demo", action="store_true", help="仅 init 可选，导入演示案例和律师")
    args = parser.parse_args()
    db = Database(environment())
    if args.action == "init":
        db.install(args.demo)
    elif args.demo:
        parser.error("--demo 只适用于空库 init")
    elif args.action == "migrate":
        db.migrate()
    elif args.action == "library":
        db.check()
        import_library(db)
    else:
        db.check()


if __name__ == "__main__":
    main()
