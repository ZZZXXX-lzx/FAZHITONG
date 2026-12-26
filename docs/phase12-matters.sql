-- 案件进展和文书均依附于案件。删除案件仅清理关联，不删除个人文书。
CREATE TABLE IF NOT EXISTS lawyer_case_activity (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    case_id BIGINT NOT NULL,
    lawyer_id BIGINT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    edit_time DATETIME NULL,
    INDEX idx_activity_case (case_id, lawyer_id, id),
    INDEX idx_activity_kind (case_id, lawyer_id, kind, id),
    CONSTRAINT fk_activity_case FOREIGN KEY (case_id) REFERENCES lawyer_case(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='办案笔记和操作进展';

CREATE TABLE IF NOT EXISTS lawyer_case_document (
    case_id BIGINT NOT NULL,
    record_id BIGINT NOT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (case_id, record_id),
    INDEX idx_case_record (case_id, create_time, record_id),
    CONSTRAINT fk_case_document_case FOREIGN KEY (case_id) REFERENCES lawyer_case(id) ON DELETE CASCADE,
    CONSTRAINT fk_case_document_record FOREIGN KEY (record_id) REFERENCES document_record(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='个人文书与案件关联';

-- 合同归档后，独立履约台账仍可继续记录。正文版本保持只读。
CREATE TABLE IF NOT EXISTS contract_obligation (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    enterprise_id BIGINT NOT NULL,
    contract_id BIGINT NOT NULL,
    contract_revision INT NOT NULL,
    title VARCHAR(160) NOT NULL,
    category VARCHAR(16) NOT NULL,
    assignee VARCHAR(64) NULL,
    due_date DATE NOT NULL,
    remind_days INT NOT NULL,
    amount DECIMAL(16,2) NULL,
    clause TEXT NULL,
    description TEXT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN',
    completed_on DATE NULL,
    revision INT NOT NULL DEFAULT 1,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_obligation_due (enterprise_id, status, due_date, id),
    INDEX idx_obligation_contract (contract_id, enterprise_id, status, due_date, id),
    CONSTRAINT fk_obligation_contract FOREIGN KEY (contract_id) REFERENCES enterprise_contract(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='签约后的履约计划，收付款金额按人民币元记录';

CREATE TABLE IF NOT EXISTS contract_obligation_event (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    obligation_id BIGINT NOT NULL,
    revision INT NOT NULL,
    actor_id BIGINT NOT NULL,
    action VARCHAR(16) NOT NULL,
    title VARCHAR(160) NOT NULL,
    category VARCHAR(16) NOT NULL,
    assignee VARCHAR(64) NULL,
    due_date DATE NOT NULL,
    remind_days INT NOT NULL,
    amount DECIMAL(16,2) NULL,
    clause TEXT NULL,
    description TEXT NULL,
    completed_on DATE NULL,
    note TEXT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_obligation_revision (obligation_id, revision),
    CONSTRAINT fk_event_obligation FOREIGN KEY (obligation_id) REFERENCES contract_obligation(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='履约计划变动快照与跟进记录';
