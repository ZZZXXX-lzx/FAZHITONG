package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@Repository
@RequiredArgsConstructor
public class BoardStore {
    private final JdbcTemplate db;

    // NULL seal keys in ordinary receipts never match. The unique key guarantees at most one row per role.
    static final String TABLES = " " + """
            FROM studio_task t JOIN studio_case c ON c.id=t.case_id
             LEFT JOIN studio_handover_item sh ON sh.task_id=t.id AND sh.sealed_user_id=t.handler_id
             LEFT JOIN studio_handover_item sr ON sr.task_id=t.id AND sr.sealed_user_id=t.reviewer_id
            """;
    static final String VISIBLE = """
            (c.owner_id=? OR (t.stage NOT IN ('CANCELLED','DECLINED')
                 AND ((t.handler_id=? AND sh.task_id IS NULL)
                    OR (t.reviewer_id=? AND t.review_open=1 AND sr.task_id IS NULL))))
            """;
    // The replacement handler must accept before learning about issues on the previous submission.
    static final String INVITATION = "(t.stage='OFFERED' AND t.handler_id=?)";
    static final String COLUMNS = """
            t.id, t.case_id AS caseId, c.name AS caseName, c.owner_id AS ownerId,
            IF({invitation},0,(SELECT COUNT(*) FROM studio_review r WHERE r.task_id=t.id AND r.state<>'RESOLVED')) AS pendingReviews,
            t.handler_id AS handlerId, t.reviewer_id AS reviewerId, t.title, t.stage, t.revision,
            DATE_FORMAT(t.due_date,'%Y-%m-%d') AS due,
            DATE_FORMAT(t.updated_at,'%Y-%m-%d %H:%i:%s') AS updatedAt
            """.replace("{invitation}", INVITATION);
    static final String OPEN = "t.stage NOT IN ('CANCELLED','DECLINED','DONE')";
    public static final String PENDING_FOR_ACCOUNT = """
            ((t.handler_id=:owner AND t.stage IN ('OFFERED','ACTIVE','RETURNED'))
                OR (t.reviewer_id=:owner AND t.review_open=1 AND t.stage='REVIEW'))
            """;
    static final String MINE = PENDING_FOR_ACCOUNT.replace(":owner", "?");

    static BusinessException missing() {
        return new BusinessException(404, "任务或材料已撤回，或当前账号不可访问");
    }

    static int offset(int page) {
        if (page < 1 || page > 100000) throw new BusinessException(400, "页码超出范围");
        return (page - 1) * 20;
    }

    static Map<String,Object> page(List<Map<String,Object>> rows) {
        return Map.of("items", rows.subList(0, Math.min(20, rows.size())), "more", rows.size() > 20);
    }

    BoardTask task(long id, long user, boolean lock) {
        List<BoardTask> rows = db.query("""
                SELECT t.id,c.owner_id,t.handler_id,t.reviewer_id,t.stage,t.review_open,t.due_date,t.revision,
                       sh.task_id IS NOT NULL AS handler_sealed,sr.task_id IS NOT NULL AS reviewer_sealed
                """ + TABLES + " WHERE t.id=? AND " + VISIBLE + (lock ? " FOR UPDATE" : ""),
                (rs, n) -> new BoardTask(rs.getLong("id"), rs.getLong("owner_id"), rs.getLong("handler_id"),
                        rs.getObject("reviewer_id", Long.class), rs.getString("stage"), rs.getBoolean("review_open"),
                        rs.getObject("due_date", LocalDate.class), rs.getInt("revision"),
                        rs.getBoolean("handler_sealed"), rs.getBoolean("reviewer_sealed")), id, user, user, user);
        if (rows.isEmpty()) throw missing();
        return rows.get(0);
    }

    long insertedId() {
        return db.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
    }

    void log(long id, int revision, long actor, String action, String note, boolean ownerOnly) {
        db.update("""
                INSERT INTO studio_task_event(task_id,revision,actor_id,action,note,owner_only)
                VALUES (?,?,?,?,?,?)
                """, id, revision, actor, action, note, ownerOnly);
    }

    // Hide even names of unshared materials. Opening a body requires its own locked authorization check.
    List<Map<String,Object>> files(BoardTask task, long user) {
        if (!task.participating(user)) return List.of();
        return db.queryForList("""
                SELECT id,name,audience,CHAR_LENGTH(body) AS size FROM studio_material
                WHERE task_id=? ORDER BY id DESC
                """, task.id()).stream().filter(row -> task.canRead(user, (String) row.get("audience"))).toList();
    }
}
