-- 由 scripts/database.py 按列检测并应用。请勿在既有库直接重复运行 ALTER。
CREATE TABLE IF NOT EXISTS enterprise_workspace (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL UNIQUE,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户对应的独立企业空间，历史未确权数据不自动归属';

CREATE TABLE IF NOT EXISTS contract_version (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    contract_id BIGINT NOT NULL,
    revision INT NOT NULL,
    content MEDIUMTEXT NOT NULL,
    change_note VARCHAR(256) NOT NULL,
    author_id BIGINT NOT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_contract_revision (contract_id, revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='企业合同不可变正文快照';

ALTER TABLE consultation ADD COLUMN answer_source VARCHAR(16) NULL COMMENT 'AI/RULE/LAWYER，历史记录未知';
ALTER TABLE enterprise_contract ADD COLUMN revision INT NOT NULL DEFAULT 0 COMMENT '当前正文版本';
ALTER TABLE contract_record ADD COLUMN contract_id BIGINT NULL;
ALTER TABLE contract_record ADD COLUMN revision INT NULL;
ALTER TABLE contract_record ADD COLUMN review_mode VARCHAR(16) NULL;
ALTER TABLE contract_record ADD COLUMN dimension VARCHAR(32) NULL;
ALTER TABLE `order` ADD COLUMN member_plan VARCHAR(16) NULL;
ALTER TABLE lawyer_case ADD COLUMN client_id BIGINT NULL;
ALTER TABLE lawyer_info ADD COLUMN revision INT NOT NULL DEFAULT 1;
ALTER TABLE enterprise_info ADD COLUMN revision INT NOT NULL DEFAULT 1;
