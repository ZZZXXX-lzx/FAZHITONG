-- The worker timestamps and lease comparisons are always UTC.
CREATE TABLE IF NOT EXISTS library_sync_job (
    feed VARCHAR(32) NOT NULL PRIMARY KEY,
    state VARCHAR(16) NOT NULL DEFAULT 'pending',
    last_attempt DATETIME NULL,
    last_success DATETIME NULL,
    next_check DATETIME NULL,
    requested_at DATETIME NULL,
    lease_until DATETIME NULL,
    lease_token CHAR(32) NULL,
    added INT NOT NULL DEFAULT 0,
    articles INT NOT NULL DEFAULT 0,
    reviewed INT NOT NULL DEFAULT 0,
    failures INT NOT NULL DEFAULT 0,
    resume_page INT UNSIGNED NOT NULL DEFAULT 1,
    message VARCHAR(255) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='各官方资料源的检查状态和跨进程租约';

CREATE TABLE IF NOT EXISTS library_sync_item (
    source_url VARCHAR(512) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    feed VARCHAR(32) NOT NULL,
    title VARCHAR(256) NOT NULL,
    state VARCHAR(16) NOT NULL,
    checked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    published_on DATE NULL,
    review_reason VARCHAR(32) NULL,
    review_requested_at DATETIME NULL COMMENT '管理员单项复查请求，UTC',
    INDEX idx_library_published (state,published_on,feed),
    INDEX idx_feed_state (feed,state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='官方来源版本、案例批次和人工复核清单';

CREATE TABLE IF NOT EXISTS library_sync_heartbeat (
    id TINYINT NOT NULL PRIMARY KEY,
    last_seen DATETIME NOT NULL,
    interval_hours INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='资料同步进程心跳';
