CREATE TABLE IF NOT EXISTS studio_flow (
    id CHAR(36) NOT NULL PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    first_id BIGINT NOT NULL,
    second_id BIGINT NULL,
    kind VARCHAR(20) NOT NULL,
    title VARCHAR(120) NOT NULL,
    brief MEDIUMTEXT NOT NULL,
    stage VARCHAR(16) NOT NULL,
    revision INT NOT NULL DEFAULT 1,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_studio_owner(owner_id,updated_at),
    INDEX idx_studio_first(first_id,updated_at),
    INDEX idx_studio_second(second_id,updated_at),
    FOREIGN KEY (owner_id) REFERENCES `user`(id),
    FOREIGN KEY (first_id) REFERENCES `user`(id),
    FOREIGN KEY (second_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='指定账号间的办案协作与审批快照';

CREATE TABLE IF NOT EXISTS studio_flow_event (
    flow_id CHAR(36) NOT NULL,
    revision INT NOT NULL,
    actor_id BIGINT NOT NULL,
    action VARCHAR(16) NOT NULL,
    note TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(flow_id,revision),
    FOREIGN KEY (flow_id) REFERENCES studio_flow(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='版本化协作记录';
