package com.fazhitong.casemgt.service;

import com.fazhitong.common.db.BusinessNotice;
import com.fazhitong.common.exception.BusinessException;
import java.util.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
@Slf4j
@RequiredArgsConstructor
public class CaseFollow {
    private final JdbcTemplate db;
    private final TransactionTemplate tx;

    // Exclude derived judgment_basis: opening a case can populate that cache.
    private String stamp(long caseId) {
        return db.queryForObject("""
            SELECT (SELECT SHA2(JSON_ARRAY(cause_name,court_name,case_year,keywords,source,
                       abstract,focus_points,full_text,judgment_result),256)
                    FROM case_government WHERE id=? AND status=1)
            """, String.class, caseId);
    }

    @Transactional
    public long start(long user, long caseId) {
        db.queryForObject("SELECT id FROM user WHERE id=? FOR UPDATE", Long.class, user);
        var ids = db.queryForList("SELECT id FROM case_follow WHERE user_id=? AND case_id=?", Long.class, user, caseId);
        if (!ids.isEmpty()) return ids.get(0);
        if (db.queryForObject("SELECT COUNT(*) FROM case_follow WHERE user_id=?", Long.class, user) >= 100)
            throw new BusinessException(400, "最多关注 100 篇案例");
        String hash = stamp(caseId);
        if (hash == null) throw new BusinessException(404, "案例不可用");
        db.update("INSERT INTO case_follow(user_id,case_id,stamp) VALUES(?,?,?)", user, caseId, hash);
        return db.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
    }

    public Object list(long user) {
        return db.queryForList("""
            SELECT f.id,f.case_id AS caseId,f.checked_at AS checkedAt,c.id IS NOT NULL AS available,
                   c.cause_name AS causeName,c.court_name AS courtName,LEFT(c.abstract,120) AS summary,
                   (SELECT COUNT(*) FROM case_follow_event WHERE follow_id=f.id AND is_read=0) AS unread,
                   (SELECT MAX(id) FROM case_follow_event WHERE follow_id=f.id) AS latest
            FROM case_follow f LEFT JOIN case_government c ON c.id=f.case_id AND c.status=1
            WHERE f.user_id=? ORDER BY unread DESC,latest DESC,f.id DESC
            """, user);
    }

    public Object history(long user, long id) {
        return db.queryForList("""
            SELECT e.id,e.kind,e.found_at AS foundAt,e.is_read AS isRead
            FROM case_follow_event e JOIN case_follow f ON f.id=e.follow_id
            WHERE f.user_id=? AND f.id=? ORDER BY e.id DESC
            """, user,id);
    }

    public int read(long user, long id, long through) {
        return db.update("""
            UPDATE case_follow_event e JOIN case_follow f ON f.id=e.follow_id SET e.is_read=1
            WHERE f.user_id=? AND f.id=? AND e.id<=? AND e.is_read=0
            """, user,id,through);
    }

    public int stop(long user, long id) {
        return db.update("DELETE FROM case_follow WHERE user_id=? AND id=?", user,id);
    }

    public boolean check(long user, long id) {
        return tx.execute(status -> {
            var rows = db.queryForList("SELECT case_id,stamp FROM case_follow WHERE user_id=? AND id=? FOR UPDATE", user,id);
            if (rows.isEmpty()) return false;
            var row = rows.get(0);
            String before = (String) row.get("stamp");
            String after = stamp(((Number) row.get("case_id")).longValue());
            db.update("UPDATE case_follow SET stamp=?,checked_at=NOW() WHERE id=?", after,id);
            if (Objects.equals(before,after)) return false;
            String kind = after == null ? "REMOVED" : before == null ? "RESTORED" : "CHANGED";
            db.update("INSERT INTO case_follow_event(follow_id,kind) VALUES(?,?)", id,kind);
            BusinessNotice.CASE_UPDATE.send(db,user,id);
            return true;
        });
    }

    @Scheduled(initialDelayString="${case.follow.delay:60000}",fixedDelayString="${case.follow.interval:1800000}")
    public void poll() {
        long cursor = 0;
        while (true) {
            var batch = db.queryForList("SELECT id,user_id FROM case_follow WHERE id>? ORDER BY id LIMIT 100",cursor);
            if (batch.isEmpty()) return;
            for (var row : batch) {
                cursor = ((Number) row.get("id")).longValue();
                try {
                    check(((Number) row.get("user_id")).longValue(),cursor);
                } catch (RuntimeException ex) {
                    log.warn("Case follow check failed for {}",cursor,ex);
                }
            }
        }
    }
}
