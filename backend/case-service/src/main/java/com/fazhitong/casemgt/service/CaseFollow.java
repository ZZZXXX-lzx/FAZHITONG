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
    private static final List<String> FIELDS = List.of("cause_name", "court_name", "case_year",
        "keywords", "source", "abstract", "focus_points", "full_text", "judgment_result");
    private static final String SNAPSHOT = "SELECT SHA2(JSON_ARRAY(" + String.join(",", FIELDS)
        + "),256), CONCAT_WS(','," + String.join(",", FIELDS.stream()
            .map(field -> "SHA2(JSON_ARRAY(" + field + "),256)").toList())
        + ") FROM case_government WHERE id=? AND status=1";

    private record Snapshot(String stamp, String parts) {
        String changes(String previous) {
            if (parts == null || previous == null) return null;
            String[] old = previous.split(",");
            String[] current = parts.split(",");
            if (old.length != FIELDS.size() || current.length != old.length) return null;
            var changes = new StringJoiner(",");
            for (int i = 0; i < old.length; i++) {
                if (!old[i].equals(current[i])) changes.add(FIELDS.get(i));
            }
            return changes.toString();
        }
    }

    private Snapshot snapshot(long caseId) {
        return db.query(SNAPSHOT, rs -> rs.next()
            ? new Snapshot(rs.getString(1), rs.getString(2)) : new Snapshot(null, null), caseId);
    }

    @Transactional
    public long start(long user, long caseId) {
        db.queryForObject("SELECT id FROM user WHERE id=? FOR UPDATE", Long.class, user);
        var ids = db.queryForList("SELECT id FROM case_follow WHERE user_id=? AND case_id=?", Long.class, user, caseId);
        if (!ids.isEmpty()) return ids.get(0);
        if (db.queryForObject("SELECT COUNT(*) FROM case_follow WHERE user_id=?", Long.class, user) >= 100)
            throw new BusinessException(400, "最多关注 100 篇案例");
        Snapshot hash = snapshot(caseId);
        if (hash.stamp() == null) throw new BusinessException(404, "案例不可用");
        db.update("INSERT INTO case_follow(user_id,case_id,stamp,field_stamps) VALUES(?,?,?,?)",
            user, caseId, hash.stamp(), hash.parts());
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
            SELECT e.id,e.kind,e.changed_fields AS changedFields,e.found_at AS foundAt,e.is_read AS isRead
            FROM case_follow_event e JOIN case_follow f ON f.id=e.follow_id
            WHERE f.user_id=? AND f.id=? ORDER BY e.id DESC
            """, user,id);
    }

    public Object timeline(long user) {
        return db.queryForList("""
            SELECT e.id,e.kind,e.changed_fields AS changedFields,e.found_at AS foundAt,
                   e.is_read AS isRead,f.id AS followId,f.case_id AS caseId
            FROM case_follow f JOIN case_follow_event e ON f.id=e.follow_id
            WHERE f.user_id=? ORDER BY e.id DESC LIMIT 500
            """, user);
    }

    public int checkAll(long user) {
        var ids = db.queryForList("SELECT id FROM case_follow WHERE user_id=? ORDER BY id", Long.class, user);
        int changed = 0;
        for (long id : ids) {
            if (check(user,id)) changed++;
        }
        return changed;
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
            var rows = db.queryForList("SELECT case_id,stamp,field_stamps FROM case_follow WHERE user_id=? AND id=? FOR UPDATE", user,id);
            if (rows.isEmpty()) return false;
            var row = rows.get(0);
            String before = (String) row.get("stamp");
            Snapshot current = snapshot(((Number) row.get("case_id")).longValue());
            String after = current.stamp();
            db.update("UPDATE case_follow SET stamp=?,field_stamps=?,checked_at=NOW() WHERE id=?",
                after,current.parts(),id);
            if (Objects.equals(before,after)) return false;
            String kind = after == null ? "REMOVED" : before == null ? "RESTORED" : "CHANGED";
            db.update("INSERT INTO case_follow_event(follow_id,kind,changed_fields) VALUES(?,?,?)",
                id,kind,"CHANGED".equals(kind) ? current.changes((String) row.get("field_stamps")) : null);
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
