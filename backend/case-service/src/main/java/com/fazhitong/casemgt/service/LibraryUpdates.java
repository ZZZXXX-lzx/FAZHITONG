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
                  added,articles,reviewed,failures,message,resume_page AS resumePage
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

    /** Administrator-triggered checks only. Do not run full table scans on heartbeat polling. */
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public Map<String, Object> quality() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("counts", db.queryForMap("""
            SELECT (SELECT COUNT(*) FROM regulation) AS editions,
                   (SELECT COUNT(*) FROM regulation_article) AS articles,
                   (SELECT COUNT(*) FROM case_government WHERE status=1) AS activeCases,
                   (SELECT COUNT(*) FROM library_sync_item WHERE state='listed') AS links,
                   (SELECT COUNT(*) FROM library_sync_item WHERE state='pending') AS pending,
                   (SELECT COUNT(*) FROM library_sync_item WHERE state='review') AS reviews
            """));
        // Each result contains only a count and at most ten local identifiers.
        result.put("issues", db.queryForList("""
            WITH issues AS (
              SELECT '法规缺来源或正文' AS reason,id FROM regulation
                WHERE COALESCE(TRIM(source_url),'')='' OR COALESCE(TRIM(content),'')=''
              UNION ALL
              SELECT '条文缺条号或正文',id FROM regulation_article
                WHERE COALESCE(TRIM(article_no),'')='' OR COALESCE(TRIM(content),'')=''
              UNION ALL
              SELECT '条文找不到所属法规',a.id FROM regulation_article a
                LEFT JOIN regulation r ON a.regulation_id=r.id WHERE r.id IS NULL
              UNION ALL
              SELECT '同一版本条号重复',MIN(id) FROM regulation_article
                GROUP BY regulation_id,article_no HAVING COUNT(*)>1
              UNION ALL
              SELECT '在架案例缺来源或正文',id FROM case_government
                WHERE status=1 AND (COALESCE(TRIM(source),'')='' OR COALESCE(TRIM(full_text),'')='')
              UNION ALL
              SELECT '在架案例正文完全相同',MIN(id) FROM case_government
                WHERE status=1 AND LENGTH(full_text)>0 GROUP BY SHA2(full_text,256) HAVING COUNT(*)>1
            )
            SELECT reason,COUNT(*) AS total,
                   GROUP_CONCAT(IF(seq<=10,id,NULL) ORDER BY id) AS examples
            FROM (SELECT reason,id,ROW_NUMBER() OVER(PARTITION BY reason ORDER BY id) AS seq FROM issues) ranked
            GROUP BY reason ORDER BY reason
            """));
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
