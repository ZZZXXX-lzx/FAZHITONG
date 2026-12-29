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

    public record ReviewFilter(String feed, String keyword, int page, String reason, Boolean queuedOnly) {}
    public record Recheck(String sourceUrl) {}

    private static final String EDITION = "https://flk.npc.gov.cn/detail?id=";
    private static final String REASON = "COALESCE(review_reason,'UNKNOWN')";

    private Map<String, Long> facets(String column, String where, java.util.List<Object> args) {
        var counts = new LinkedHashMap<String, Long>();
        db.query("SELECT " + column + ",COUNT(*)" + where + " GROUP BY 1 ORDER BY 1",
                rs -> { counts.put(rs.getString(1), rs.getLong(2)); }, args.toArray());
        return counts;
    }

    private record ReviewQuery(String where, java.util.List<Object> params,
                               Map<String, Long> counts, Map<String, Long> reasons, long total) {}

    private ReviewQuery buildReviewQuery(ReviewFilter filter) {
        String feed = filter.feed() == null ? "" : filter.feed().strip();
        String keyword = filter.keyword() == null ? "" : filter.keyword().strip();
        String reason = filter.reason() == null ? "" : filter.reason().strip();
        if ((!feed.isEmpty() && !feed.matches("[a-z0-9_-]{1,32}")) || keyword.length() > 128
                || (!reason.isEmpty() && !reason.matches("[A-Z_]{2,32}")) || filter.page() < 1) {
            throw new BusinessException(400, "请核对资料来源、复核原因、标题关键词和页码");
        }
        String where = " FROM library_sync_item WHERE state='review'";
        var params = new java.util.ArrayList<Object>();
        if (!keyword.isEmpty()) {
            where += " AND LOCATE(?,title)>0";
            params.add(keyword);
        }
        if (Boolean.TRUE.equals(filter.queuedOnly())) {
            where += " AND review_requested_at IS NOT NULL";
        }
        String byFeed = where;
        var feedArgs = new java.util.ArrayList<>(params);
        if (!reason.isEmpty()) {
            byFeed += " AND " + REASON + "=?";
            feedArgs.add(reason);
        }
        var counts = facets("feed", byFeed, feedArgs);
        if (!feed.isEmpty()) {
            where += " AND feed=?";
            params.add(feed);
        }
        var reasons = facets(REASON, where, params);
        long total = reason.isEmpty() ? reasons.values().stream().mapToLong(Long::longValue).sum()
                : reasons.getOrDefault(reason, 0L);
        if (!reason.isEmpty()) {
            where += " AND " + REASON + "=?";
            params.add(reason);
        }
        return new ReviewQuery(where, params, counts, reasons, total);
    }

    private java.util.List<Map<String, Object>> reviewRows(ReviewQuery q, int size, long offset) {
        var params = new java.util.ArrayList<>(q.params());
        params.add(size);
        params.add(offset);
        return db.queryForList("""
                SELECT feed,title,source_url AS sourceUrl,COALESCE(review_reason,'UNKNOWN') AS reason,
                       DATE_FORMAT(review_requested_at,'%Y-%m-%dT%H:%i:%sZ') AS requestedAt,
                       DATE_FORMAT(checked_at,'%Y-%m-%d %H:%i:%s') AS checkedAt
                """ + q.where() + " ORDER BY review_requested_at IS NULL,review_requested_at,checked_at DESC,"
                + "source_url LIMIT ? OFFSET ?", params.toArray());
    }

    /** Counts exclude the facet's own selection. A single snapshot keeps rows and filters consistent. */
    @org.springframework.transaction.annotation.Transactional(readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Map<String, Object> reviews(ReviewFilter filter) {
        var q = buildReviewQuery(filter);
        int size = 20;
        long pages = Math.max(1, (q.total() + size - 1) / size);
        long page = Math.min(filter.page(), pages);
        var rows = reviewRows(q, size, (page - 1) * size);
        return Map.of("items", rows, "total", q.total(), "counts", q.counts(), "reasonCounts", q.reasons(),
                "page", page, "pages", pages, "size", size);
    }

    /** Bounded snapshot export for administrator offline verification. */
    @org.springframework.transaction.annotation.Transactional(readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Map<String, Object> exportReviews(ReviewFilter filter) {
        var normalized = new ReviewFilter(filter.feed(), filter.keyword(), 1, filter.reason(), filter.queuedOnly());
        var q = buildReviewQuery(normalized);
        int cap = 2000;
        var rows = reviewRows(q, cap, 0);
        return Map.of("items", rows, "total", q.total(), "truncated", q.total() > cap);
    }

    /** Record intent even when the worker is offline. No client-provided URL is ever downloaded. */
    @org.springframework.transaction.annotation.Transactional
    public Map<String, Object> recheck(Recheck request) {
        String url = request.sourceUrl();
        if (url == null || !url.startsWith(EDITION) || !url.substring(EDITION.length()).matches("[0-9a-f]{32}")) {
            throw new BusinessException(400, "仅支持按国家法律法规数据库的版本编号复查");
        }
        int added = db.update("""
                UPDATE library_sync_item SET review_requested_at=UTC_TIMESTAMP()
                WHERE source_url=? AND feed IN ('national','local') AND state='review'
                  AND review_requested_at IS NULL
                """, url);
        var rows = db.queryForList("""
                SELECT DATE_FORMAT(review_requested_at,'%Y-%m-%dT%H:%i:%sZ') FROM library_sync_item
                WHERE source_url=? AND feed IN ('national','local') AND state='review'
                  AND review_requested_at IS NOT NULL
                """, String.class, url);
        if (rows.isEmpty()) {
            throw new BusinessException(409, "这份原文已不在可复查清单，请刷新列表");
        }
        return Map.of("queued", added == 1, "requestedAt", rows.get(0));
    }

    /** Administrator-triggered checks only. Do not run full table scans on heartbeat polling. */
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public Map<String, Object> quality() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("counts", db.queryForMap("""
            SELECT (SELECT COUNT(*) FROM regulation) AS editions,
                   (SELECT COUNT(*) FROM regulation_article) AS articles,
                   (SELECT COUNT(*) FROM case_government WHERE status=1) AS activeCases,
                   (SELECT COUNT(*) %s) AS links,
                   (SELECT COUNT(*) FROM library_sync_item WHERE state='pending') AS pending,
                   (SELECT COUNT(*) FROM library_sync_item WHERE state='topic') AS topics,
                   (SELECT COUNT(*) FROM library_sync_item WHERE state='review') AS reviews
            """.formatted(CaseSearch.DIRECTORY)));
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
