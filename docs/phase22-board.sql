CREATE TABLE IF NOT EXISTS studio_case (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    name VARCHAR(120) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX case_owner (owner_id,id),
    FOREIGN KEY (owner_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='团队办案分组，访问权限按任务判断';

CREATE TABLE IF NOT EXISTS studio_task (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    case_id BIGINT NOT NULL,
    handler_id BIGINT NOT NULL,
    reviewer_id BIGINT NULL,
    title VARCHAR(300) NOT NULL,
    brief TEXT NOT NULL,
    due_date DATE NULL,
    stage VARCHAR(16) NOT NULL,
    review_open TINYINT NOT NULL DEFAULT 0,
    revision INT NOT NULL DEFAULT 1,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX task_case (case_id,updated_at),
    INDEX task_handler (handler_id,stage),
    INDEX task_reviewer (reviewer_id,review_open),
    INDEX task_due (stage,due_date,id),
    FOREIGN KEY (case_id) REFERENCES studio_case(id),
    FOREIGN KEY (handler_id) REFERENCES `user`(id),
    FOREIGN KEY (reviewer_id) REFERENCES `user`(id),
    CHECK (reviewer_id IS NULL OR reviewer_id <> handler_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='账号任务与经办复核状态';

CREATE TABLE IF NOT EXISTS studio_task_event (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    task_id BIGINT NOT NULL,
    revision INT NOT NULL,
    actor_id BIGINT NOT NULL,
    action VARCHAR(24) NOT NULL,
    note TEXT NOT NULL,
    owner_only TINYINT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX task_history (task_id,id),
    FOREIGN KEY (task_id) REFERENCES studio_task(id),
    FOREIGN KEY (actor_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='团队任务处理记录与材料访问审计';

CREATE TABLE IF NOT EXISTS studio_material (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    task_id BIGINT NOT NULL,
    name VARCHAR(180) NOT NULL,
    body MEDIUMTEXT NOT NULL,
    audience VARCHAR(16) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX task_material (task_id,id),
    FOREIGN KEY (task_id) REFERENCES studio_task(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户主动共享的材料文字，按件授权';

CREATE TABLE IF NOT EXISTS studio_due (
    task_id BIGINT NOT NULL,
    recipient_id BIGINT NOT NULL,
    due_date DATE NOT NULL,
    phase VARCHAR(16) NOT NULL,
    sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (task_id,recipient_id,due_date,phase),
    FOREIGN KEY (task_id) REFERENCES studio_task(id),
    FOREIGN KEY (recipient_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='到期提醒去重记录';

CREATE TABLE IF NOT EXISTS studio_archive (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    payload MEDIUMBLOB NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX archive_owner (owner_id,id),
    FOREIGN KEY (owner_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='个人设备间同步的加密档案';
