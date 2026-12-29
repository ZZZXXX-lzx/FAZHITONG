package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

import static com.fazhitong.user.service.BoardStore.*;
import static com.fazhitong.user.service.StudioFlow.field;

/** Reports are scoped to the case owner, including one-off collaborators who were never on the roster. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
public class HandoverReport {
    private final NamedParameterJdbcTemplate db;

    private static final String ACCESS = """
            WITH owned AS (
                SELECT t.id,t.case_id AS caseId,c.name AS caseName,t.title,t.stage,t.revision,
                       t.handler_id AS handlerId,t.reviewer_id AS reviewerId,t.review_open AS reviewOpen,
                       t.due_date AS deadline,sh.task_id IS NOT NULL AS handlerSealed,sr.task_id IS NOT NULL AS reviewerSealed
            """ + TABLES + """
                WHERE c.owner_id=:owner AND t.stage NOT IN ('DECLINED','CANCELLED')
                  AND (:caseId IS NULL OR t.case_id=:caseId)
            ), assignments AS (
                SELECT t.*,t.handlerId AS userId,'HANDLER' AS duty,t.stage<>'OFFERED' AS admitted
                FROM owned t WHERE t.handlerId<>:owner AND NOT t.handlerSealed
                    AND (:source IS NULL OR t.handlerId=:source)
                UNION ALL
                SELECT t.*,t.reviewerId,'REVIEWER',t.reviewOpen
                FROM owned t WHERE t.reviewerId<>:owner AND NOT t.reviewerSealed
                    AND (:source IS NULL OR t.reviewerId=:source)
            ), rights AS (
                SELECT a.*,m.label,IF(u.status=1,COALESCE(m.state,'DIRECT'),'DISABLED') AS memberState,
                       IF(u.status=1 AND m.state='ACTIVE' AND (m.duty=a.duty OR m.duty='BOTH'),0,1) AS attention,
                       (SELECT COUNT(*) FROM studio_material f WHERE f.task_id=a.id
                           AND (f.audience='BOTH' OR f.audience=a.duty)) AS fileCount
                FROM assignments a LEFT JOIN studio_member m ON m.owner_id=:owner AND m.member_id=a.userId
                JOIN `user` u ON u.id=a.userId
            )
            """;

    private static final String COUNTS = """
            COUNT(*) AS total,COUNT(DISTINCT caseId) AS cases,
            COUNT(IF(stage<>'DONE',1,NULL)) AS ongoing,COUNT(IF(stage='DONE',1,NULL)) AS done,
            COUNT(IF(stage<>'DONE' AND deadline<:today,1,NULL)) AS late,
            COUNT(IF(fileCount>0,1,NULL)) AS withFiles,COALESCE(SUM(fileCount),0) AS files,
            COALESCE(SUM(IF(admitted=1,fileCount,0)),0) AS admittedFiles,
            COALESCE(SUM(attention),0) AS checkCount
            """;
    private static final String PERSON = "userId,label,memberState," + COUNTS;

    private static MapSqlParameterSource scope(long owner, Long source, Long caseId, String keyword, int number) {
        if ((source != null && (source <= 0 || source == owner)) || (caseId != null && caseId <= 0))
            throw new BusinessException(400, "请核对协作账号或案件编号");
        String query = keyword == null || keyword.isBlank() ? "" : field(keyword,120);
        return new MapSqlParameterSource("owner", owner).addValue("source", source).addValue("caseId", caseId)
                .addValue("term", query).addValue("today", LocalDate.now(BoardTask.ZONE)).addValue("offset", offset(number));
    }

    public Map<String,Object> people(long owner, Long caseId, String keyword, boolean attention, int number) {
        var args = scope(owner, null, caseId, keyword, number);
        String from = """
                FROM rights WHERE (:term='' OR LOCATE(:term,COALESCE(label,''))>0 OR CAST(userId AS CHAR)=:term)
                """;
        String groups = " GROUP BY userId,label,memberState" + (attention ? " HAVING checkCount>0" : "");
        var list = db.queryForList(ACCESS + "SELECT " + PERSON + from + groups
                + " ORDER BY checkCount>0 DESC,late DESC,files DESC,userId LIMIT 21 OFFSET :offset", args);
        var result = new LinkedHashMap<>(page(list));
        result.put("summary", db.queryForMap(ACCESS + """
                SELECT COUNT(DISTINCT userId) AS people,COUNT(DISTINCT IF(attention=1,userId,NULL)) AS attention,
                       COUNT(DISTINCT id) AS tasks,COUNT(DISTINCT IF(stage<>'DONE',id,NULL)) AS ongoing,
                       COALESCE(SUM(fileCount),0) AS grants
                """ + from, args));
        return result;
    }

    public Map<String,Object> tasks(long owner, long source, Long caseId, String keyword, String duty,
                                    String operation, int number) {
        var args = scope(owner, source, caseId, keyword, number);
        if (!Set.of("ALL","HANDLER","REVIEWER").contains(duty)) throw new BusinessException(400,"未知分工");
        args.addValue("role", duty);
        String from = """
                FROM rights a
                WHERE (:term='' OR LOCATE(:term,a.caseName)>0 OR LOCATE(:term,a.title)>0 OR CAST(a.id AS CHAR)=:term)
                  AND (:role='ALL' OR a.duty=:role)
                """;
        String filter = switch (operation) {
            case "ALL" -> "";
            case "FILES" -> " AND a.fileCount>0";
            case "TRANSFER" -> " AND a.stage<>'DONE'";
            case "SEAL" -> " AND a.stage='DONE'";
            default -> throw new BusinessException(400, "未知交接筛选");
        };
        var list = db.queryForList(ACCESS + """
                SELECT a.id,a.caseId,a.caseName,a.title,a.stage,a.revision,a.duty,a.handlerId,a.reviewerId,
                       a.admitted,a.attention,a.fileCount,DATE_FORMAT(a.deadline,'%Y-%m-%d') AS due,
                       (SELECT COUNT(*) FROM studio_review r WHERE r.task_id=a.id AND r.state<>'RESOLVED') AS pendingReviews
                """ + from + filter + "\n" + """
                ORDER BY (a.stage='DONE'),a.deadline IS NULL,a.deadline,a.id
                LIMIT 21 OFFSET :offset
                """, args);
        var result = new LinkedHashMap<>(page(list));
        result.put("summary", db.queryForMap(ACCESS + "SELECT " + COUNTS + from, args));
        var labels = db.queryForList(ACCESS + "SELECT userId,label,memberState FROM rights LIMIT 1", args);
        if (!labels.isEmpty()) result.put("person", labels.get(0));
        result.put("today", args.getValue("today").toString());
        return result;
    }

    private static final String RECEIPTS = """
            SELECT h.id,h.source_id AS sourceId,h.target_id AS targetId,h.operation,h.reason,
                   DATE_FORMAT(h.created_at,'%Y-%m-%d %H:%i:%s') AS createdAt,
                   COUNT(*) AS total,SUM(i.file_count) AS files
            FROM studio_handover h JOIN studio_handover_item i ON i.handover_id=h.id
            WHERE h.owner_id=:owner
            """;

    public Map<String,Object> history(long owner, Long source, int number) {
        var args = scope(owner, source, null, "", number);
        return page(db.queryForList(RECEIPTS + """
                AND (:source IS NULL OR h.source_id=:source OR h.target_id=:source)
                GROUP BY h.id ORDER BY h.id DESC LIMIT 21 OFFSET :offset
                """, args));
    }

    public Map<String,Object> receipt(long owner, long id, boolean replayed) {
        var args = new MapSqlParameterSource("owner", owner).addValue("id", id);
        var rows = db.queryForList(RECEIPTS + " AND h.id=:id GROUP BY h.id", args);
        if (rows.isEmpty()) throw new BusinessException(404, "找不到交接回执");
        var result = new LinkedHashMap<>(rows.get(0));
        result.put("items", db.queryForList("""
                SELECT i.task_id AS taskId,i.duty,i.before_stage AS beforeStage,i.after_stage AS afterStage,
                       i.revision,i.file_count AS files,t.case_id AS caseId,t.title
                FROM studio_handover h JOIN studio_handover_item i ON h.id=i.handover_id
                JOIN studio_task t ON t.id=i.task_id JOIN studio_case c ON c.id=t.case_id AND c.owner_id=h.owner_id
                WHERE h.owner_id=:owner AND h.id=:id ORDER BY i.task_id
                """, args));
        result.put("replayed", replayed);
        return result;
    }
}
