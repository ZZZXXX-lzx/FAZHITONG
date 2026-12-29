CREATE TABLE IF NOT EXISTS studio_handover (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    fingerprint CHAR(64) NOT NULL,
    source_id BIGINT NOT NULL,
    target_id BIGINT NULL,
    operation VARCHAR(12) NOT NULL,
    reason VARCHAR(300) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY handover_once (owner_id,request_id),
    INDEX handover_source (owner_id,source_id,id),
    CHECK (operation IN ('FILES','TRANSFER','SEAL')),
    CHECK (source_id <> owner_id AND (target_id IS NULL OR target_id <> source_id)),
    FOREIGN KEY (owner_id) REFERENCES `user`(id),
    FOREIGN KEY (source_id) REFERENCES `user`(id),
    FOREIGN KEY (target_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='发起人私有交接回执，同批请求只处理一次';

CREATE TABLE IF NOT EXISTS studio_handover_item (
    handover_id BIGINT NOT NULL,
    task_id BIGINT NOT NULL,
    duty VARCHAR(12) NOT NULL,
    before_stage VARCHAR(16) NOT NULL,
    after_stage VARCHAR(16) NOT NULL,
    revision INT NOT NULL,
    file_count INT NOT NULL,
    sealed_user_id BIGINT NULL,
    PRIMARY KEY (handover_id,task_id),
    UNIQUE KEY task_seal (task_id,sealed_user_id),
    CHECK (duty IN ('HANDLER','REVIEWER')),
    CHECK (file_count >= 0),
    CHECK (sealed_user_id IS NULL OR (before_stage='DONE' AND after_stage='DONE')),
    FOREIGN KEY (handover_id) REFERENCES studio_handover(id),
    FOREIGN KEY (task_id) REFERENCES studio_task(id),
    FOREIGN KEY (sealed_user_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='交接明细和办结后按账号关闭访问的记录';
