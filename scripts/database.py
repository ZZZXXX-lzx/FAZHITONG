"""Install or migrate the shared MySQL schema. No drop, truncate or demo data on upgrade."""
import argparse
import re
import subprocess

from config import ROOT, environment

DOCS = ROOT / "docs"
SCHEMA = (
    "init-database", "phase1-compliance", "phase2-contract", "phase4-lawyer",
    "phase5-investment", "phase6-legal-review", "phase7-team", "phase7-system-config",
    "phase8-operation-log", "seed-regulations", "seed-regulation-articles", "phase10-platform",
)
TENANT_TABLES = (
    "enterprise_contract", "ip_record", "investment_record", "legal_review",
    "compliance_answer", "compliance_report", "contract_record",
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
        seeds = ["seed-templates", "seed-templates-2", "seed-regulations", "seed-regulation-articles"]
        if demo:
            seeds.append("seed-data")
        for name in seeds:
            print("导入", name)
            self.execute(script(name))

    def has_unique_user(self, table):
        count = self.execute(
            "SELECT COUNT(*) FROM (SELECT index_name FROM information_schema.statistics "
            f"WHERE table_schema=DATABASE() AND table_name='{table}' AND non_unique=0 "
            "GROUP BY index_name HAVING COUNT(*)=1 AND MAX(column_name)='user_id') AS idx")
        return count != "0"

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
            if (table, "user_id") in before and not self.has_unique_user(table):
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

        columns = self.columns()
        additions = [
            ("case_government", "judgment_basis", "TEXT NULL"),
            ("enterprise_contract", "signer_name", "VARCHAR(64) NULL"),
            ("enterprise_contract", "sign_cert_no", "VARCHAR(128) NULL"),
            ("enterprise_contract", "sign_time", "DATETIME NULL"),
            ("enterprise_contract", "archive_time", "DATETIME NULL"),
            ("document_record", "doc_name", "VARCHAR(255) NULL"),
            ("regulation", "source_url", "VARCHAR(2048) NULL"),
        ]
        additions.extend(re.findall(r"^ALTER TABLE `?(\w+)`? ADD COLUMN (\w+) (.+);$",
                                   script("phase10-platform"), re.MULTILINE))
        for table, column, ddl in additions:
            if (table, column) not in columns:
                print("补充", table + "." + column)
                self.execute(f"ALTER TABLE `{table}` ADD COLUMN `{column}` {ddl}")

        for table in ("enterprise_info", "enterprise_workspace"):
            if not self.has_unique_user(table):
                self.execute(f"ALTER TABLE {table} ADD UNIQUE KEY uk_enterprise_user (user_id)")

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

    def check(self):
        columns = self.columns()
        tables = {row[0] for row in columns}
        expected = {table for name in SCHEMA for table in
                    re.findall(r"^CREATE TABLE IF NOT EXISTS `?(\w+)", script(name), re.MULTILINE)}
        if expected - tables:
            raise SystemExit("缺少表 " + ", ".join(sorted(expected - tables)))
        required = set(re.findall(r"^ALTER TABLE `?(\w+)`? ADD COLUMN (\w+)",
                                  script("phase10-platform"), re.MULTILINE))
        required.update({("case_government", "judgment_basis"), ("document_record", "doc_name"),
                         ("enterprise_workspace", "user_id"), ("contract_version", "revision"),
                         ("regulation", "source_url"), ("regulation_article", "article_no"),
                         ("enterprise_contract", "archive_time"), ("lawyer_client", "lawyer_id")})
        if required - columns:
            raise SystemExit("缺少字段 " + ", ".join(".".join(item) for item in sorted(required - columns)))
        for table in ("enterprise_info", "enterprise_workspace"):
            if not self.has_unique_user(table):
                raise SystemExit(f"{table}.user_id 缺少唯一索引，请先执行 migrate")
        maximum, next_id = self.workspace_bounds()
        if next_id <= maximum:
            raise SystemExit("企业空间编号可能与历史数据冲突，请停止写入并执行 migrate")
        print(f"数据库 {self.name} 结构检查通过，共 {len(tables)} 张表")


def main():
    parser = argparse.ArgumentParser(description="法智通 MySQL 安装与升级")
    parser.add_argument("action", choices=["init", "migrate", "check"])
    parser.add_argument("--demo", action="store_true", help="仅 init 可选，导入演示案例和律师")
    args = parser.parse_args()
    db = Database(environment())
    if args.action == "init":
        db.install(args.demo)
    elif args.demo:
        parser.error("--demo 只适用于空库 init")
    elif args.action == "migrate":
        db.migrate()
    else:
        db.check()


if __name__ == "__main__":
    main()
