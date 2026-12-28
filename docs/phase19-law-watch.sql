CREATE TABLE IF NOT EXISTS law_watch (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    title VARCHAR(256) NOT NULL,
    fingerprint CHAR(64) NOT NULL,
    summary TEXT NOT NULL,
    previous_summary TEXT NULL,
    law_id BIGINT NULL,
    checked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    changed_at DATETIME NULL,
    UNIQUE KEY uk_watch_owner (user_id,title),
    FOREIGN KEY (user_id) REFERENCES `user`(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
