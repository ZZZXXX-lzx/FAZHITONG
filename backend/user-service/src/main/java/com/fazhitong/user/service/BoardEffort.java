package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static com.fazhitong.user.service.BoardStore.*;
import static com.fazhitong.user.service.StudioFlow.field;

@Service
@RequiredArgsConstructor
public class BoardEffort {
    private final JdbcTemplate db;
    private final BoardStore store;

    public record Log(int revision, String date, int minutes, String note) {}

    static LocalDate validate(BoardTask task, long actor, Log request, LocalDate today) {
        if (!task.participating(actor) || task.closed() || "OFFERED".equals(task.stage()))
            throw new BusinessException(403, "请在任务接收后登记本人工时");
        var day = TaskBoard.date(request.date);
        if (day == null || day.isAfter(today)) throw new BusinessException(400, "办理日期不能为空或晚于今天");
        if (request.minutes < 1 || request.minutes > 1440) throw new BusinessException(400, "工时应为 1 至 1440 分钟");
        return day;
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public long add(long user, long id, Log request) {
        // Serialize a user's daily limit across different tasks, even across different teams.
        db.queryForObject("SELECT id FROM `user` WHERE id=? FOR UPDATE", Long.class, user);
        var task = store.task(id, user, true);
        task.checkVersion(request.revision);
        var day = validate(task, user, request, LocalDate.now(BoardTask.ZONE));
        String note = request.note == null || request.note.isBlank() ? "" : field(request.note, 300);
        var spent = db.queryForObject("""
                SELECT COALESCE(SUM(minutes),0) FROM studio_effort
                WHERE actor_id=? AND work_date=? AND voided=0
                """, Integer.class, user, day);
        if (spent + request.minutes > 1440) throw new BusinessException(400, "同一账号每天的有效工时不能超过 24 小时");
        db.update("INSERT INTO studio_effort(task_id,actor_id,work_date,minutes,note) VALUES(?,?,?,?,?)",
                id, user, day, request.minutes, note);
        long entry = store.insertedId();
        audit(task, user, "EFFORT", entry);
        return entry;
    }

    @Transactional
    public void withdraw(long user, long id, long entry, int revision) {
        var task = store.task(id, user, true);
        task.checkVersion(revision);
        if (task.closed() || !task.participating(user)) throw missing();
        if (db.update("UPDATE studio_effort SET voided=1 WHERE id=? AND task_id=? AND actor_id=? AND voided=0",
                entry, id, user) != 1) throw missing();
        audit(task, user, "VOID_EFFORT", entry);
    }

    private void audit(BoardTask task, long user, String action, long entry) {
        db.update("UPDATE studio_task SET revision=revision+1 WHERE id=?", task.id());
        store.log(task.id(), task.revision()+1, user, action, "工时记录 #" + entry, true);
    }

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> list(long user, long id, int number) {
        var task = store.task(id, user, false);
        if (!task.participating(user)) throw missing();
        return list(task, user, number);
    }

    // The case owner sees everyone's records. Other participants only see their own entries.
    Map<String,Object> list(BoardTask task, long user, int number) {
        var args = new ArrayList<Object>(List.of(task.id()));
        String from = " FROM studio_effort WHERE task_id=?";
        if (user != task.owner()) {
            from += " AND actor_id=?";
            args.add(user);
        }
        var minutes = db.queryForObject("SELECT COALESCE(SUM(minutes),0)" + from + " AND voided=0",
                Long.class, args.toArray());
        args.add(offset(number));
        var rows = db.queryForList("""
                SELECT id,actor_id AS actorId,DATE_FORMAT(work_date,'%Y-%m-%d') AS workDate,
                       minutes,note,voided,DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s') AS createdAt
                """ + from + " ORDER BY id DESC LIMIT 21 OFFSET ?", args.toArray());
        return Map.of("revision", task.revision(), "minutes", minutes, "items", page(rows).get("items"),
                "more", rows.size() > 20);
    }
}
