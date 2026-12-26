-- 资料夹保存当前用户的批注与来源标识。库内正文仍由原表维护，撤下的正文不会从这里返回。
CREATE TABLE IF NOT EXISTS research_entry (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    target_id BIGINT NOT NULL,
    saved_title VARCHAR(400) NOT NULL,
    source_stamp CHAR(64) NOT NULL,
    folder VARCHAR(48) NOT NULL DEFAULT '',
    note TEXT NULL,
    revision INT NOT NULL DEFAULT 1,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_research_source (user_id, kind, target_id),
    INDEX idx_research_owner (user_id, update_time, id),
    INDEX idx_research_folder (user_id, folder, update_time, id),
    CONSTRAINT fk_research_owner FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='当前账号的研究资料与批注';

CREATE TABLE IF NOT EXISTS lawyer_case_reference (
    case_id BIGINT NOT NULL,
    entry_id BIGINT NOT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (case_id, entry_id),
    CONSTRAINT fk_reference_case FOREIGN KEY (case_id) REFERENCES lawyer_case(id) ON DELETE CASCADE,
    CONSTRAINT fk_reference_entry FOREIGN KEY (entry_id) REFERENCES research_entry(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='一个研究资料可关联多件个人承办案件';
