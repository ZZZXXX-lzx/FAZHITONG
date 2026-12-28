CREATE TABLE IF NOT EXISTS case_watch (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    search_id BIGINT NOT NULL UNIQUE,
    baseline BIGINT NOT NULL,
    started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    checked_at DATETIME NULL,
    FOREIGN KEY (search_id) REFERENCES saved_search(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS case_watch_hit (
    watch_id BIGINT NOT NULL,
    case_id BIGINT NOT NULL,
    found_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_read TINYINT NOT NULL DEFAULT 0,
    PRIMARY KEY (watch_id,case_id),
    INDEX idx_watch_recent(watch_id,found_at,case_id),
    FOREIGN KEY (watch_id) REFERENCES case_watch(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
