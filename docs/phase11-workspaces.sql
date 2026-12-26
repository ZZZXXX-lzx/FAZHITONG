-- 在 phase4-lawyer.sql 之后执行，独立待办可选关联一件案件。
CREATE TABLE IF NOT EXISTS lawyer_task (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    lawyer_id BIGINT NOT NULL,
    title VARCHAR(200) NOT NULL,
    case_id BIGINT NULL,
    due_date DATE NULL,
    done BOOLEAN NOT NULL DEFAULT FALSE,
    revision INT NOT NULL DEFAULT 1,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME NULL,
    INDEX idx_task_due (lawyer_id, done, due_date, id),
    INDEX idx_task_done (lawyer_id, done, completed_at, id),
    CONSTRAINT fk_lawyer_task_case FOREIGN KEY (case_id) REFERENCES lawyer_case(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='律师个人待办';

-- 仅保存用户明确选择同步的检索条件。
CREATE TABLE IF NOT EXISTS saved_search (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    name VARCHAR(40) NOT NULL,
    filters JSON NOT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_search_owner (user_id, kind, id),
    CONSTRAINT fk_saved_search_user FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='账号常用检索';
