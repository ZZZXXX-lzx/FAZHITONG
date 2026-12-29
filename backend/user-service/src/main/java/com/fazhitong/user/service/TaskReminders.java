package com.fazhitong.user.service;

import com.fazhitong.common.db.BusinessNotice;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.List;

import static com.fazhitong.common.db.BusinessNotice.*;

@Service
@Slf4j
@RequiredArgsConstructor
public class TaskReminders {
    private final JdbcTemplate db;
    private final BoardStore store;
    private final TransactionTemplate transactions;

    static BusinessNotice phase(LocalDate today, LocalDate due) {
        if (due == null || due.isAfter(today.plusDays(3))) return null;
        if (due.isBefore(today)) return TASK_LATE;
        return due.equals(today) ? TASK_TODAY : TASK_SOON;
    }

    private void deliver(long id, long owner, LocalDate today) {
        var task = store.task(id, owner, true);
        var notice = phase(today, task.due());
        if (notice == null) return;
        for (long recipient : task.dueRecipients()) {
            var sent = db.queryForList("""
                    SELECT 1 FROM studio_due WHERE task_id=? AND recipient_id=? AND due_date=? AND phase=?
                    """, id, recipient, task.due(), notice.name());
            if (!sent.isEmpty()) continue;
            db.update("INSERT INTO studio_due(task_id,recipient_id,due_date,phase) VALUES(?,?,?,?)",
                    id, recipient, task.due(), notice.name());
            notice.send(db, recipient, id);
        }
    }

    private record Candidate(long id, long owner) {}

    // The receipt and message commit together, including when multiple service instances overlap.
    @Scheduled(initialDelayString="${board.reminder.delay:30000}", fixedDelayString="${board.reminder.interval:900000}")
    public void poll() {
        LocalDate today = LocalDate.now(BoardTask.ZONE);
        long after = 0;
        long last = db.queryForObject("SELECT COALESCE(MAX(id),0) FROM studio_task", Long.class);
        while (after < last) {
            List<Candidate> batch = db.query("""
                    SELECT t.id,c.owner_id FROM studio_task t JOIN studio_case c ON c.id=t.case_id
                    LEFT JOIN studio_due d ON d.task_id=t.id AND d.due_date=t.due_date
                        AND d.recipient_id=IF(t.stage='REVIEW',t.reviewer_id,t.handler_id)
                        AND d.phase=CASE WHEN t.due_date<? THEN 'TASK_LATE'
                                         WHEN t.due_date=? THEN 'TASK_TODAY' ELSE 'TASK_SOON' END
                    WHERE t.id>? AND t.id<=? AND t.due_date<=?
                      AND t.stage IN ('ACTIVE','OFFERED','RETURNED','REVIEW') AND d.task_id IS NULL
                    ORDER BY t.id LIMIT 200
                    """, (rs,n) -> new Candidate(rs.getLong(1), rs.getLong(2)),
                    today, today, after, last, today.plusDays(3));
            if (batch.isEmpty()) break;
            for (var row : batch) {
                try {
                    transactions.executeWithoutResult(status -> deliver(row.id, row.owner, today));
                } catch (RuntimeException e) {
                    log.warn("任务期限提醒未完成，下轮重试 {}", e.getClass().getSimpleName());
                }
                after = row.id;
            }
        }
    }
}
