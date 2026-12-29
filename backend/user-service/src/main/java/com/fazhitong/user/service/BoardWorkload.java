package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Map;

import static com.fazhitong.user.service.BoardStore.*;

/** Owner-only workload. Aggregate each one-to-many relation first so replies never multiply time entries. */
@Service
@RequiredArgsConstructor
public class BoardWorkload {
    private final NamedParameterJdbcTemplate db;

    private static final String SCOPE = """
            WITH tasks AS (
                SELECT t.id,t.case_id,t.handler_id,t.reviewer_id,t.stage,
                       t.stage NOT IN ('CANCELLED','DECLINED','DONE') AS working,
                       IF(t.due_date<:today,1,0) AS past_due
                FROM studio_case c JOIN studio_task t ON t.case_id=c.id
                WHERE c.owner_id=:owner AND (:caseId IS NULL OR c.id=:caseId)
            ), issues AS (
                SELECT r.task_id,SUM(r.state='OPEN') AS unanswered,SUM(r.state='ANSWERED') AS answered
                FROM tasks t JOIN studio_review r ON r.task_id=t.id WHERE t.working=1 GROUP BY r.task_id
            ), hours_by_actor AS (
                SELECT e.task_id,e.actor_id,SUM(e.minutes) AS minutes,COUNT(*) AS entries_count
                FROM tasks t JOIN studio_effort e ON e.task_id=t.id
                WHERE e.voided=0 AND (:start IS NULL OR e.work_date>=:start) AND (:end IS NULL OR e.work_date<=:end)
                GROUP BY e.task_id,e.actor_id
            )
            """;

    private static final String ROLLUP = """
            , hours_by_task AS (
                SELECT task_id,SUM(minutes) AS minutes,SUM(entries_count) AS entries_count
                FROM hours_by_actor GROUP BY task_id
            ), corrections AS (
                SELECT e.task_id,COUNT(*) AS times_returned FROM tasks t
                JOIN studio_task_event e ON e.task_id=t.id AND e.action IN ('RETURN','REVISE') GROUP BY e.task_id
            )
            """;
    private static final String TOTALS = """
            COUNT(*) AS total,COUNT(DISTINCT t.case_id) AS cases,
            COUNT(IF(t.working,1,NULL)) AS pending,
            COUNT(IF(t.working AND t.past_due,1,NULL)) AS late,
            COUNT(IF(t.stage='OFFERED',1,NULL)) AS offered,
            COUNT(IF(t.stage='REVIEW',1,NULL)) AS review,
            COUNT(IF(t.stage='DONE',1,NULL)) AS done,
            COUNT(IF(t.stage IN ('CANCELLED','DECLINED'),1,NULL)) AS closed,
            COALESCE(SUM(r.unanswered),0) AS unanswered,COALESCE(SUM(r.answered),0) AS answered,
            COALESCE(SUM(k.times_returned),0) AS returnCount,
            COALESCE(SUM(h.minutes),0) AS minutes,COALESCE(SUM(h.entries_count),0) AS entries
            FROM tasks t LEFT JOIN issues r ON t.id=r.task_id
            LEFT JOIN hours_by_task h ON t.id=h.task_id LEFT JOIN corrections k ON t.id=k.task_id
            """;

    // A pending task is counted once, against the person who needs to act now.
    private static final String PEOPLE = """
            , contributions AS (
                SELECT t.handler_id AS actor,
                    t.stage IN ('OFFERED','ACTIVE','RETURNED') AS to_handle,0 AS to_review,
                    t.stage='DONE' AS handled,0 AS reviewed,
                    t.past_due AND t.stage IN ('OFFERED','ACTIVE','RETURNED') AS late,
                    COALESCE(r.unanswered,0) AS unanswered,0 AS answered,0 AS minutes,0 AS entries_count
                FROM tasks t LEFT JOIN issues r ON t.id=r.task_id
                WHERE t.stage NOT IN ('CANCELLED','DECLINED')
                UNION ALL
                SELECT t.reviewer_id,0,t.stage='REVIEW',0,t.stage='DONE',
                    t.past_due AND t.stage='REVIEW',0,COALESCE(r.answered,0),0,0
                FROM tasks t LEFT JOIN issues r ON t.id=r.task_id
                WHERE t.reviewer_id IS NOT NULL AND t.stage NOT IN ('CANCELLED','DECLINED')
                UNION ALL
                SELECT actor_id,0,0,0,0,0,0,0,minutes,entries_count FROM hours_by_actor
            )
            SELECT p.actor AS userId,m.label,SUM(to_handle) AS toHandle,SUM(to_review) AS toReview,
                   SUM(to_handle+to_review) AS pending,SUM(handled) AS handled,SUM(reviewed) AS reviewed,
                   SUM(late) AS late,SUM(unanswered) AS unanswered,SUM(answered) AS answered,
                   SUM(minutes) AS minutes,SUM(entries_count) AS entries
            FROM contributions p LEFT JOIN studio_member m ON m.owner_id=:owner AND m.member_id=p.actor
            GROUP BY p.actor,m.label ORDER BY pending DESC, minutes DESC,p.actor
            """;

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> report(long owner, Long caseId, String from, String to, int number) {
        var now = LocalDateTime.now(BoardTask.ZONE).withNano(0);
        var start = TaskBoard.date(from);
        var end = TaskBoard.date(to);
        if (start != null && end != null && start.isAfter(end))
            throw new BusinessException(400, "工时起始日期不能晚于结束日期");
        var args = new MapSqlParameterSource("owner", owner).addValue("caseId", caseId)
                .addValue("today", now.toLocalDate()).addValue("start", start).addValue("end", end)
                .addValue("offset", offset(number));
        var totals = db.queryForMap(SCOPE + ROLLUP + " SELECT " + TOTALS, args);
        if (caseId != null && ((Number)totals.get("total")).longValue() == 0) throw missing();
        var cases = db.queryForList(SCOPE + ROLLUP + " SELECT t.case_id AS id,c.name," + TOTALS + """
                JOIN studio_case c ON c.id=t.case_id
                GROUP BY t.case_id,c.name ORDER BY late DESC,pending DESC,t.case_id DESC LIMIT 21 OFFSET :offset
                """, args);
        return Map.of("totals", totals, "people", db.queryForList(SCOPE + PEOPLE, args),
                "cases", page(cases), "asOf", now.toString(), "today", now.toLocalDate().toString());
    }
}
