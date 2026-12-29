CREATE TABLE IF NOT EXISTS studio_member (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    member_id BIGINT NOT NULL,
    label VARCHAR(40) NOT NULL,
    duty VARCHAR(12) NOT NULL,
    state VARCHAR(12) NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE KEY team_pair (owner_id,member_id),
    INDEX team_incoming (member_id,state,updated_at),
    INDEX team_outgoing (owner_id,state,updated_at),
    CHECK (owner_id <> member_id),
    CHECK (duty IN ('HANDLER','REVIEWER','BOTH')),
    CHECK (state IN ('INVITED','ACTIVE','DECLINED','LEFT','REMOVED')),
    FOREIGN KEY (owner_id) REFERENCES `user`(id),
    FOREIGN KEY (member_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='经确认的团队成员，备注仅所属发起人可见';

CREATE TABLE IF NOT EXISTS studio_batch (
    owner_id BIGINT NOT NULL,
    request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    fingerprint CHAR(64) NOT NULL,
    case_id BIGINT NULL,
    task_ids VARCHAR(640) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (owner_id,request_id),
    FOREIGN KEY (owner_id) REFERENCES `user`(id),
    FOREIGN KEY (case_id) REFERENCES studio_case(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='同一发起人的批量分派回执，不重复保存任务正文';

CREATE TABLE IF NOT EXISTS studio_review (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    task_id BIGINT NOT NULL,
    raised_revision INT NOT NULL,
    question VARCHAR(1000) NOT NULL,
    reply VARCHAR(2000) NULL,
    feedback VARCHAR(1000) NULL,
    state VARCHAR(12) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX review_pending (task_id,state,id),
    INDEX review_history (task_id,id),
    CHECK (state IN ('OPEN','ANSWERED','RESOLVED')),
    FOREIGN KEY (task_id) REFERENCES studio_task(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='任务逐条复核意见，历次操作保留在办理记录';

CREATE TABLE IF NOT EXISTS studio_effort (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    task_id BIGINT NOT NULL,
    actor_id BIGINT NOT NULL,
    work_date DATE NOT NULL,
    minutes INT NOT NULL,
    note VARCHAR(300) NOT NULL,
    voided TINYINT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX effort_task (task_id,id),
    INDEX effort_day (actor_id,work_date,voided),
    CHECK (minutes BETWEEN 1 AND 1440),
    FOREIGN KEY (task_id) REFERENCES studio_task(id),
    FOREIGN KEY (actor_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='按办理日期登记工时，作废保留记录';
