-- 审核历史按提交版本留存。只记录面向申请人的意见，不复制执业证号和联系方式。
CREATE TABLE IF NOT EXISTS profile_review (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    applicant_id BIGINT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    profile_id BIGINT NOT NULL,
    revision INT NOT NULL,
    decision INT NOT NULL,
    remark VARCHAR(512) NULL,
    reviewed_at DATETIME NOT NULL,
    UNIQUE KEY uk_review_version (kind, profile_id, revision),
    INDEX idx_review_owner (applicant_id, kind, profile_id, id),
    CONSTRAINT fk_review_applicant FOREIGN KEY (applicant_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='律师及企业资料审核记录';

-- 只记用户推迟提醒的选择，不复制日程、案件或台账内容。
CREATE TABLE IF NOT EXISTS agenda_snooze (
    user_id BIGINT NOT NULL,
    owner_role VARCHAR(32) NOT NULL,
    source_kind VARCHAR(16) NOT NULL,
    source_id BIGINT NOT NULL,
    source_revision INT NOT NULL,
    item_date DATE NOT NULL,
    remind_on DATE NOT NULL,
    PRIMARY KEY (user_id, owner_role, source_kind, source_id),
    INDEX idx_snooze_expiry (user_id, owner_role, remind_on),
    CONSTRAINT fk_snooze_owner FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='本人站内提醒的临时延后日期';
