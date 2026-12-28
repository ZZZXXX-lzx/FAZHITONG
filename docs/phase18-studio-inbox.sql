-- Stable numeric references for notification.ref_id. Authorization stays with studio_flow.
CREATE TABLE IF NOT EXISTS studio_reference (
    ref_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    flow_id CHAR(36) NOT NULL UNIQUE,
    FOREIGN KEY (flow_id) REFERENCES studio_flow(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
