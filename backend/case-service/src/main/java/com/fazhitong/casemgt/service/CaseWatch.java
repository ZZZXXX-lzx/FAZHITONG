package com.fazhitong.casemgt.service;

import com.fazhitong.common.db.BusinessNotice;
import com.fazhitong.common.exception.BusinessException;
import java.util.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Slf4j
@Service
@EnableScheduling
@RequiredArgsConstructor
public class CaseWatch {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final TransactionTemplate transactions;
    private static final String OWNER = """
        FROM case_watch w JOIN saved_search s ON s.id=w.search_id
        WHERE s.kind='cases' AND s.user_id=? AND w.id=?
        """;

    public List<Map<String,Object>> list(long user) {
        return db.queryForList("""
            SELECT w.id,w.search_id AS searchId,w.started_at AS startedAt,w.checked_at AS checkedAt,
                COUNT(c.id) AS total,COUNT(IF(c.id IS NOT NULL AND h.is_read=0,1,NULL)) AS unread
            FROM case_watch w JOIN saved_search s ON s.id=w.search_id
            LEFT JOIN case_watch_hit h ON h.watch_id=w.id
            LEFT JOIN case_government c ON c.id=h.case_id AND c.status=1
            WHERE s.kind='cases' AND s.user_id=? GROUP BY w.id ORDER BY w.id DESC
            """, user);
    }

    private BusinessException missing() {
        return new BusinessException(404, "追踪不存在或已停止");
    }

    @Transactional
    public long start(long user, long searchId) {
        if (db.queryForList("SELECT id FROM saved_search WHERE id=? AND user_id=? AND kind='cases' FOR UPDATE",
                Long.class, searchId, user).isEmpty()) throw missing();
        db.update("""
            INSERT INTO case_watch(search_id,baseline)
            VALUES(?,(SELECT COALESCE(MAX(id),0) FROM case_government))
            ON DUPLICATE KEY UPDATE search_id=search_id
            """, searchId);
        return db.queryForObject("SELECT id FROM case_watch WHERE search_id=?", Long.class, searchId);
    }

    public void stop(long user, long id) {
        if (db.update("DELETE w " + OWNER, user, id) != 1) throw missing();
    }

    @Transactional(readOnly=true)
    public List<Map<String,Object>> hits(long user, long id, int page, boolean unread) {
        if (page < 1 || page > 100000) throw new BusinessException(400, "页码无效");
        if (db.queryForList("SELECT w.id " + OWNER, Long.class, user, id).isEmpty()) throw missing();
        return db.queryForList("""
            SELECT c.id,c.court_name AS courtName,c.case_year AS caseYear,c.cause_name AS causeName,
                LEFT(c.abstract,350) AS excerpt,h.found_at AS foundAt,h.is_read+0 AS seen
            FROM case_watch_hit h JOIN case_government c ON c.id=h.case_id AND c.status=1
            WHERE h.watch_id=? AND (?=0 OR h.is_read=0)
            ORDER BY h.found_at DESC,c.id DESC LIMIT 20 OFFSET ?
            """, id, unread ? 1 : 0, (page-1)*20);
    }

    public void read(long user, long id, List<Long> cases) {
        if (cases == null || cases.isEmpty() || cases.size() > 20 || cases.contains(null))
            throw new BusinessException(400, "请选择本页案例");
        new NamedParameterJdbcTemplate(db).update("""
            UPDATE case_watch_hit h JOIN case_watch w ON w.id=h.watch_id
            JOIN saved_search s ON s.id=w.search_id SET h.is_read=1
            WHERE s.user_id=:user AND w.id=:id AND h.case_id IN (:cases)
            """, Map.of("user", user, "id", id, "cases", cases));
    }

    public int check(long user, long id) {
        return transactions.execute(tx -> {
            var rows = db.queryForList("SELECT w.baseline,s.filters " + OWNER + " FOR UPDATE", user, id);
            if (rows.isEmpty()) throw missing();
            var row = rows.get(0);
            Map<String,String> f = json.readValue(row.get("filters").toString(), new TypeReference<>() {});
            var query = CaseSearch.of(f.get("keyword"), f.get("causeName"), f.get("courtName"), f.get("caseYear"),
                    f.get("lawArticle"), f.get("courtLevel"), f.get("sourceType"), f.get("sort"));
            var params = new HashMap<>(query.params());
            params.put("watch", id);
            params.put("baseline", row.get("baseline"));
            // Keep the initial lower bound so late commits and newly published rows aren't skipped.
            var ids = new NamedParameterJdbcTemplate(db).queryForList("SELECT c.id " + query.scope() + """
                 AND c.id>:baseline AND NOT EXISTS (
                    SELECT 1 FROM case_watch_hit h WHERE h.watch_id=:watch AND h.case_id=c.id)
                 ORDER BY c.id LIMIT 500
                """, params, Long.class);
            if (!ids.isEmpty()) {
                db.batchUpdate("INSERT INTO case_watch_hit(watch_id,case_id) VALUES(?,?)", ids, 100,
                    (stmt, caseId) -> { stmt.setLong(1,id); stmt.setLong(2,caseId); });
                BusinessNotice.CASE_MATCH.send(db, user, id);
            }
            db.update("UPDATE case_watch SET checked_at=NOW() WHERE id=?", id);
            return ids.size();
        });
    }

    @Scheduled(initialDelayString="${case.watch.delay:60000}", fixedDelayString="${case.watch.interval:1800000}")
    public void poll() {
        long after = 0;
        long end = db.queryForObject("SELECT COALESCE(MAX(id),0) FROM case_watch", Long.class);
        while (after < end) {
            var rows = db.queryForList("""
                SELECT w.id,s.user_id FROM case_watch w JOIN saved_search s ON s.id=w.search_id
                WHERE w.id>? AND w.id<=? ORDER BY w.id LIMIT 200
                """, after, end);
            if (rows.isEmpty()) break;
            for (var row : rows) {
                after = ((Number)row.get("id")).longValue();
                try {
                    check(((Number)row.get("user_id")).longValue(), after);
                } catch (RuntimeException e) {
                    log.warn("案例追踪检查失败，将在下一轮重试：{}", e.getClass().getSimpleName());
                }
            }
        }
    }
}
