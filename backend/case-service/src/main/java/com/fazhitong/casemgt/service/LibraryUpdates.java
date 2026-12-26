package com.fazhitong.casemgt.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;

/** Status and queue only. The background worker owns all network and publication operations. */
@Service
@RequiredArgsConstructor
public class LibraryUpdates {
    private final JdbcTemplate db;

    public Map<String, Object> status(boolean admin) {
        Map<String, Object> result = new LinkedHashMap<>();
        var heartbeat = db.queryForList("""
                SELECT last_seen >= DATE_SUB(UTC_TIMESTAMP(),INTERVAL 120 SECOND) AS online,
                       interval_hours AS intervalHours FROM library_sync_heartbeat WHERE id=1
                """);
        boolean online = !heartbeat.isEmpty() && "1".equals(String.valueOf(heartbeat.get(0).get("online")));
        result.put("online", online);
        result.put("intervalHours", heartbeat.isEmpty() ? null : heartbeat.get(0).get("intervalHours"));
        result.put("feeds", db.queryForList("""
                SELECT feed,
                  CASE WHEN lease_until>UTC_TIMESTAMP() THEN 'running'
                       WHEN requested_at IS NOT NULL THEN 'queued'
                       WHEN state='running' THEN 'interrupted' ELSE state END AS state,
                  DATE_FORMAT(last_attempt,'%Y-%m-%dT%H:%i:%sZ') AS lastAttempt,
                  DATE_FORMAT(last_success,'%Y-%m-%dT%H:%i:%sZ') AS lastSuccess,
                  DATE_FORMAT(next_check,'%Y-%m-%dT%H:%i:%sZ') AS nextCheck,
                  added,articles,reviewed,failures,message
                FROM library_sync_job ORDER BY feed
                """));
        if (admin) {
            result.put("reviewTotal", db.queryForObject(
                    "SELECT COUNT(*) FROM library_sync_item WHERE state='review'", Long.class));
            result.put("reviews", db.queryForList("""
                    SELECT feed,title,source_url AS sourceUrl FROM library_sync_item WHERE state='review'
                    ORDER BY checked_at DESC,source_url LIMIT 30
                    """));
        }
        return result;
    }

    public Map<String, Object> request() {
        if (!Boolean.TRUE.equals(status(false).get("online"))) {
            throw new BusinessException("更新进程暂未连接，请检查后台服务");
        }
        // Coalesce multiple clicks and impose a per-feed cooldown across all administrators.
        int queued = db.update("""
                UPDATE library_sync_job SET requested_at=UTC_TIMESTAMP()
                 WHERE requested_at IS NULL AND (lease_until IS NULL OR lease_until<=UTC_TIMESTAMP())
                   AND (last_attempt IS NULL OR last_attempt<=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 MINUTE))
                """);
        var result = status(true);
        result.put("queued", queued);
        return result;
    }
}
