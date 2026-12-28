CREATE TABLE IF NOT EXISTS case_follow (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    case_id BIGINT NOT NULL,
    field_stamps VARCHAR(600) NULL,
    stamp CHAR(64) NULL,
    checked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY owner_case(user_id,case_id),
    FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS case_follow_event (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    follow_id BIGINT NOT NULL,
    changed_fields VARCHAR(200) NULL,
    kind VARCHAR(16) NOT NULL,
    found_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_read TINYINT NOT NULL DEFAULT 0,
    INDEX follow_recent(follow_id,id),
    FOREIGN KEY (follow_id) REFERENCES case_follow(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
