-- 只存用户手工登记的安排。待办和业务台账中的日期在查询时读取，避免重复和失效。
CREATE TABLE IF NOT EXISTS agenda_event (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    owner_role VARCHAR(32) NOT NULL,
    title VARCHAR(160) NOT NULL,
    event_date DATE NOT NULL,
    start_time TIME NULL,
    end_time TIME NULL,
    location VARCHAR(160) NULL,
    note TEXT NULL,
    case_id BIGINT NULL,
    contract_id BIGINT NULL,
    revision INT NOT NULL DEFAULT 1,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_agenda_owner (user_id, owner_role, event_date, start_time, id),
    INDEX idx_agenda_case (case_id, user_id, event_date),
    INDEX idx_agenda_contract (contract_id, user_id, event_date),
    CONSTRAINT fk_agenda_owner FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE,
    CONSTRAINT fk_agenda_case FOREIGN KEY (case_id) REFERENCES lawyer_case(id) ON DELETE SET NULL,
    CONSTRAINT fk_agenda_contract FOREIGN KEY (contract_id) REFERENCES enterprise_contract(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='个人日程，按账号和角色隔离';
