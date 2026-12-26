package com.fazhitong.contract.service;

import com.fazhitong.common.db.JdbcPages;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.utils.BusinessDate;
import com.fazhitong.contract.dto.ObligationInput;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ObligationQuery {
    private final NamedParameterJdbcTemplate db;

    public record Filter(Long contractId, Long obligationId, String category, String assignee, String keyword,
                         LocalDate fromDate, LocalDate toDate, String bucket) {}
    public record Counts(LocalDate today, long total, long pending, long overdue, long dueToday, long upcoming,
                         long done, long canceled, String receivable, String payable) {}
    public record Item(long id, long contractId, String contractTitle, String contractNo, int contractRevision,
                       String title, String category, String assignee, LocalDate dueDate, int remindDays,
                       int daysLeft, String amount, String clause, String description, String status,
                       LocalDate completedOn, int revision) {}
    public record Board(Counts counts, PageResult<Item> records) {}
    public record Event(int revision, String action, String title, String category, String assignee,
                        LocalDate dueDate, int remindDays, String amount, String clause, String description,
                        LocalDate completedOn, String note, LocalDateTime createTime) {}

    private static final String SCOPE = """
            FROM contract_obligation o JOIN enterprise_contract c
              ON o.contract_id=c.id AND o.enterprise_id=c.enterprise_id
            WHERE o.enterprise_id=:workspace
            """;
    private static final String PENDING = "o.status='OPEN'";
    private static final String OVERDUE = PENDING + " AND o.due_date<:today";
    private static final String TODAY = PENDING + " AND o.due_date=:today";
    private static final String UPCOMING = PENDING + " AND DATEDIFF(o.due_date,:today) BETWEEN 1 AND o.remind_days";
    private static final String DONE = "o.status='DONE'";
    private static final String CANCELED = "o.status='CANCELED'";
    private static final Map<String, String> BUCKETS = Map.of(
            "ALL", "1=1", "OPEN", PENDING, "OVERDUE", OVERDUE, "TODAY", TODAY,
            "UPCOMING", UPCOMING, "DONE", DONE, "CANCELED", CANCELED);
    private static final Set<String> TYPES = Set.of("RECEIVE", "PAY", "DELIVER", "ACCEPT", "RENEW", "OTHER");

    private Counts counts(String scope, Map<String, Object> args) {
        String sql = """
                SELECT :today AS today, COUNT(*) AS total,
                    COUNT(CASE WHEN %s THEN 1 END) AS pending,
                    COUNT(CASE WHEN %s THEN 1 END) AS overdue,
                    COUNT(CASE WHEN %s THEN 1 END) AS due_today,
                    COUNT(CASE WHEN %s THEN 1 END) AS upcoming,
                    COUNT(CASE WHEN %s THEN 1 END) AS done,
                    COUNT(CASE WHEN %s THEN 1 END) AS canceled,
                    CAST(COALESCE(SUM(CASE WHEN o.status='OPEN' AND o.category='RECEIVE' THEN o.amount END),0.00) AS CHAR) AS receivable,
                    CAST(COALESCE(SUM(CASE WHEN o.status='OPEN' AND o.category='PAY' THEN o.amount END),0.00) AS CHAR) AS payable
                """.formatted(PENDING, OVERDUE, TODAY, UPCOMING, DONE, CANCELED);
        return db.queryForObject(sql + scope, args, new DataClassRowMapper<>(Counts.class));
    }

    public Counts summary(Long workspace) {
        return counts(SCOPE, Map.of("workspace", workspace, "today", BusinessDate.today()));
    }

    @Transactional(readOnly = true)
    public Board board(Long workspace, Filter filters, PageParam page) {
        String bucket = filters.bucket() == null ? "ALL" : filters.bucket();
        String category = ObligationInput.clean(filters.category());
        if (!BUCKETS.containsKey(bucket) || (category != null && !TYPES.contains(category))) {
            throw new BusinessException(400, "未知的履约筛选条件");
        }
        if (filters.fromDate() != null && filters.toDate() != null && filters.fromDate().isAfter(filters.toDate())) {
            throw new BusinessException(400, "起始日期不能晚于截止日期");
        }
        var args = new HashMap<String, Object>();
        args.put("workspace", workspace);
        args.put("today", BusinessDate.today());
        String scope = SCOPE;
        if (filters.contractId() != null) {
            args.put("contract", filters.contractId());
            scope += " AND o.contract_id=:contract";
        }
        if (filters.obligationId() != null) {
            args.put("obligation", filters.obligationId());
            scope += " AND o.id=:obligation";
        }
        if (category != null) {
            args.put("category", category);
            scope += " AND o.category=:category";
        }
        if (ObligationInput.clean(filters.assignee()) != null) {
            args.put("assignee", filters.assignee().strip());
            scope += " AND LOCATE(:assignee,o.assignee)>0";
        }
        if (ObligationInput.clean(filters.keyword()) != null) {
            args.put("q", filters.keyword().strip());
            scope += " AND (LOCATE(:q,o.title)>0 OR LOCATE(:q,c.title)>0 OR LOCATE(:q,c.contract_no)>0"
                    + " OR LOCATE(:q,c.party_a)>0 OR LOCATE(:q,c.party_b)>0)";
        }
        if (filters.fromDate() != null) {
            args.put("start", filters.fromDate());
            scope += " AND o.due_date>=:start";
        }
        if (filters.toDate() != null) {
            args.put("end", filters.toDate());
            scope += " AND o.due_date<=:end";
        }
        // Counts describe the same search across all states, so each card predicts the result of clicking it.
        var counts = counts(scope, args);
        var rows = JdbcPages.select(db, Item.class, page, """
                o.id,o.contract_id,c.title AS contract_title,c.contract_no,o.contract_revision,
                o.title,o.category,o.assignee,o.due_date,o.remind_days,DATEDIFF(o.due_date,:today) AS days_left,
                CAST(o.amount AS CHAR) AS amount,o.clause,o.description,o.status,o.completed_on,o.revision
                """, scope + " AND " + BUCKETS.get(bucket),
                "ALL".equals(bucket) ? "(o.status='OPEN') DESC,o.due_date,o.id" :
                ("DONE".equals(bucket) || "CANCELED".equals(bucket) ? "o.update_time DESC,o.id DESC" : "o.due_date,o.id"), args);
        return new Board(counts, rows);
    }

    @Transactional(readOnly = true)
    public PageResult<Event> history(Long workspace, Long id, PageParam page) {
        var result = JdbcPages.select(db, Event.class, page, """
                e.revision,e.action,e.title,e.category,e.assignee,e.due_date,e.remind_days,
                CAST(e.amount AS CHAR) AS amount,e.clause,e.description,e.completed_on,e.note,e.create_time
                """, """
                FROM contract_obligation_event e JOIN contract_obligation o ON e.obligation_id=o.id
                JOIN enterprise_contract c ON c.id=o.contract_id AND o.enterprise_id=c.enterprise_id
                WHERE o.id=:id AND o.enterprise_id=:workspace
                """, "e.revision DESC", Map.of("workspace", workspace, "id", id));
        if (result.getTotal() == 0) throw new BusinessException(404, "履约记录不存在");
        return result;
    }
}
