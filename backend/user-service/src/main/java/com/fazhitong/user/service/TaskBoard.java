package com.fazhitong.user.service;

import com.fazhitong.common.db.BusinessNotice;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.service.StudioFlow.Recipient;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.*;

import static com.fazhitong.common.db.BusinessNotice.*;
import static com.fazhitong.user.service.BoardStore.*;
import static com.fazhitong.user.service.StudioFlow.field;

@Service
@RequiredArgsConstructor
public class TaskBoard {
    private final JdbcTemplate db;
    private final BoardStore store;
    private final BoardTeam team;
    private final BoardReviews reviews;
    private final BoardEffort effort;

    public record Assignment(Long caseId, String caseName, String title, String brief, String due,
                             Recipient handler, Recipient reviewer, Long handlerMember, Long reviewerMember) {}
    public record Change(int revision, String action, String note, String due, List<String> issues) {}

    static LocalDate date(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            LocalDate result = LocalDate.parse(value);
            if (result.getYear() >= 1000 && result.getYear() <= 9999) return result;
        } catch (DateTimeParseException ignored) { }
        throw new BusinessException(400, "请填写有效的期限日期");
    }

    @Transactional
    public long assign(long user, Assignment a) {
        String title = field(a.title, 300);
        String brief = a.brief == null || a.brief.isBlank() ? "" : field(a.brief, 10000);
        LocalDate due = date(a.due);
        Long selected = team.recipient(user, a.handlerMember, a.handler, "HANDLER");
        long handler = selected == null ? user : selected;
        Long reviewer = team.recipient(user, a.reviewerMember, a.reviewer, "REVIEWER");
        // A delegated task always has a separate reviewer. The owner reviews by default.
        if (reviewer == null && handler != user) reviewer = user;
        if (Objects.equals(reviewer, handler)) throw new BusinessException(400, "经办与复核须由不同账号完成");
        long caseId;
        if (a.caseId == null) {
            db.update("INSERT INTO studio_case(owner_id,name) VALUES(?,?)", user, field(a.caseName, 120));
            caseId = store.insertedId();
        } else {
            caseId = a.caseId;
            if (db.queryForObject("SELECT COUNT(*) FROM studio_case WHERE id=? AND owner_id=?",
                    Integer.class, caseId, user) != 1) throw missing();
        }
        db.update("""
                INSERT INTO studio_task(case_id,handler_id,reviewer_id,title,brief,due_date,stage)
                VALUES(?,?,?,?,?,?,?)
                """, caseId, handler, reviewer, title, brief, due, handler == user ? "ACTIVE" : "OFFERED");
        long id = store.insertedId();
        store.log(id, 1, user, "CREATE", due == null ? "未设置期限" : "期限 " + due, false);
        if (handler != user) TASK_OFFER.send(db, handler, id);
        return id;
    }

    @Transactional
    public void change(long user, long id, Change change) {
        BoardTask task = store.task(id, user, true);
        task.checkVersion(change.revision);
        String action = field(change.action, 20);
        String stage = task.next(user, action);
        String note = action.equals("ACCEPT") ? "" : field(change.note, 3000);
        reviews.transition(task, action, change.issues);
        // A replacement handler must be able to reply to outstanding issues from an earlier review.
        if ("ACCEPT".equals(action) && reviews.hasPending(id)) stage = "RETURNED";
        LocalDate due = task.due();
        if ("RESCHEDULE".equals(action)) {
            LocalDate target = date(change.due);
            if (Objects.equals(target, due)) throw new BusinessException(400, "期限没有变化");
            note = (due == null ? "未设置" : due) + " → " + (target == null ? "未设置" : target) + "　" + note;
            due = target;
        }
        boolean open = task.reviewOpen() || "REVIEW".equals(stage);
        db.update("""
                UPDATE studio_task SET revision=revision+1,stage=?,review_open=?,due_date=? WHERE id=?
                """, stage, open, due, id);
        store.log(id, task.revision()+1, user, action, note, false);
        Set<Long> recipients = task.recipients();
        if (open && !task.reviewerSealed()) recipients.add(task.reviewer());
        recipients.remove(user);
        for (long to : recipients) {
            BusinessNotice message = switch (action) {
                case "ACCEPT" -> TASK_ACCEPT;
                case "DECLINE" -> TASK_DECLINE;
                case "CANCEL" -> TASK_CLOSE;
                case "RETURN" -> TASK_RETURN;
                case "APPROVE" -> TASK_DONE;
                case "SUBMIT" -> Objects.equals(task.reviewer(), to) ? TASK_REVIEW : TASK_CHANGE;
                default -> TASK_CHANGE;
            };
            message.send(db, to, id);
        }
    }

    private static String filter(long user, Long caseId, String keyword, List<Object> args) {
        args.addAll(List.of(user, user, user));
        String sql = " WHERE " + VISIBLE;
        if (caseId != null) {
            sql += " AND t.case_id=?";
            args.add(caseId);
        }
        if (keyword != null && !keyword.isBlank()) {
            sql += " AND (LOCATE(?,t.title)>0 OR LOCATE(?,c.name)>0)";
            String term = field(keyword, 120);
            args.addAll(List.of(term, term));
        }
        return sql;
    }

    @Transactional(readOnly=true)
    public Map<String,Object> list(long user, Long caseId, String keyword, String view, int page,
                                   Long memberId, boolean pendingOnly) {
        var today = LocalDate.now(BoardTask.ZONE);
        var args = new ArrayList<Object>();
        String base = TABLES + filter(user, caseId, keyword, args);
        // A member's workload may only be inspected within cases owned by the requesting account.
        if (memberId != null) {
            if (memberId <= 0) throw new BusinessException(400, "请核对成员编号");
            base += " AND c.owner_id=? AND " + (pendingOnly ? MINE : "(t.handler_id=? OR t.reviewer_id=?)");
            args.addAll(List.of(user, memberId, memberId));
        } else if (pendingOnly) {
            throw new BusinessException(400, "请选择要查看待办的成员");
        }
        var totalArgs = new ArrayList<Object>(List.of(user, user, today, today, today.plusDays(3)));
        totalArgs.addAll(args);
        var stats = db.queryForMap("""
                SELECT COUNT(*) AS total, COUNT(DISTINCT c.id) AS cases,
                COUNT(IF(%s,1,NULL)) AS todo,
                COUNT(IF(%s AND t.due_date<?,1,NULL)) AS late,
                COUNT(IF(%s AND t.due_date BETWEEN ? AND ?,1,NULL)) AS soon,
                COUNT(IF(t.stage='REVIEW',1,NULL)) AS review,
                COUNT(IF(t.stage='DONE',1,NULL)) AS done,
                COUNT(IF(t.stage IN ('CANCELLED','DECLINED'),1,NULL)) AS closed
                """.formatted(MINE, OPEN, OPEN) + base, totalArgs.toArray());
        String condition = switch (view) {
            case "ALL" -> "";
            case "MINE" -> { args.add(user); yield " AND c.owner_id=?"; }
            case "TODO" -> { args.addAll(List.of(user, user)); yield " AND " + MINE; }
            case "LATE" -> { args.add(today); yield " AND " + OPEN + " AND t.due_date<?"; }
            case "SOON" -> {
                args.addAll(List.of(today, today.plusDays(3)));
                yield " AND " + OPEN + " AND t.due_date BETWEEN ? AND ?";
            }
            case "ISSUES" -> {
                args.add(user);
                yield " AND " + OPEN + " AND NOT " + INVITATION
                        + " AND EXISTS (SELECT 1 FROM studio_review r WHERE r.task_id=t.id AND r.state<>'RESOLVED')";
            }
            case "CLOSED" -> " AND t.stage IN ('CANCELLED','DECLINED')";
            case "OFFERED","ACTIVE","RETURNED","REVIEW","DONE" -> { args.add(view); yield " AND t.stage=?"; }
            default -> throw new BusinessException(400, "未知任务筛选条件");
        };
        args.add(0, user);
        args.add(offset(page));
        var rows = db.queryForList("SELECT " + COLUMNS + base + condition +
                " ORDER BY (" + OPEN + ") DESC,t.due_date IS NULL,t.due_date,t.updated_at DESC,t.id DESC LIMIT 21 OFFSET ?",
                args.toArray());
        var result = new LinkedHashMap<>(page(rows));
        stats.put("teamPending", team.pending(user));
        result.put("stats", stats);
        result.put("today", today.toString());
        return result;
    }

    @Transactional(readOnly=true)
    public Map<String,Object> cases(long user, String keyword, boolean mine, int page) {
        var args = new ArrayList<Object>(List.of(user, user, LocalDate.now(BoardTask.ZONE)));
        String where = filter(user, null, null, args);
        if (mine) {
            where += " AND c.owner_id=?";
            args.add(user);
        }
        if (keyword != null && !keyword.isBlank()) {
            where += " AND LOCATE(?,c.name)>0";
            args.add(field(keyword, 120));
        }
        args.add(offset(page));
        return page(db.queryForList("""
                SELECT c.id,c.name,c.owner_id AS ownerId,COUNT(*) AS total,
                    COUNT(IF(%s,1,NULL)) AS todo,
                    COUNT(IF(%s AND t.due_date<?,1,NULL)) AS late,
                    COUNT(IF(t.stage='DONE',1,NULL)) AS done,
                    COUNT(IF(t.stage='REVIEW',1,NULL)) AS review,
                    COUNT(IF(t.stage IN ('CANCELLED','DECLINED'),1,NULL)) AS closed
                """.formatted(MINE, OPEN) + TABLES + where +
                " GROUP BY c.id,c.name,c.owner_id ORDER BY MAX(t.updated_at) DESC,c.id DESC LIMIT 21 OFFSET ?", args.toArray()));
    }

    // Only the case owner sees the whole team. Do not include notes, materials, logins or other cases.
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> progress(long user, long caseId, boolean titles) {
        var time = LocalDateTime.now(BoardTask.ZONE).withNano(0);
        var rows = db.queryForList("""
                SELECT t.id,t.handler_id AS handlerId,t.reviewer_id AS reviewerId,t.stage,t.revision,
                       DATE_FORMAT(t.due_date,'%%Y-%%m-%%d') AS due%s
                """.formatted(titles ? ",t.title" : "") + TABLES + """
                WHERE t.case_id=? AND c.owner_id=?
                ORDER BY t.stage IN ('CANCELLED','DECLINED','DONE'),t.due_date IS NULL,t.due_date,t.id LIMIT 1001
                """, caseId, user);
        if (rows.isEmpty()) throw missing();
        if (rows.size() > 1000) throw new BusinessException(400, "本案超过 1000 项任务，请使用看板分页查阅");
        return Map.of("items", rows, "caseId", caseId, "asOf", time.toString(), "today", time.toLocalDate().toString());
    }

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> detail(long user, long id) {
        var task = store.task(id, user, false);
        var row = db.queryForMap("SELECT " + COLUMNS +
                (task.participating(user) ? ",t.brief" : "") + TABLES + " WHERE t.id=? AND " + VISIBLE,
                user, id, user, user, user);
        row.put("today", LocalDate.now(BoardTask.ZONE).toString());
        if (task.owner() == user) {
            row.put("handlerSealed", task.handlerSealed());
            row.put("reviewerSealed", task.reviewerSealed());
        }
        row.put("files", store.files(task, user));
        if (task.participating(user)) {
            row.put("issues", reviews.list(task, false, 1));
            row.put("effort", effort.list(task, user, 1));
        }
        row.put("history", history(user, task.id(), null, null));
        return row;
    }

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> history(long user, Long taskId, Long caseId, Long before) {
        var args = new ArrayList<Object>();
        String where = filter(user, caseId, null, args);
        if (taskId != null) {
            where += " AND t.id=?";
            args.add(taskId);
        }
        if (before != null) {
            where += " AND e.id<?";
            args.add(before);
        }
        where += " AND (c.owner_id=? OR (NOT " + INVITATION + " AND e.owner_only=0))";
        args.addAll(List.of(user, user));
        String base = TABLES + " JOIN studio_task_event e ON e.task_id=t.id " + where;
        var records = page(db.queryForList("""
                SELECT e.id,e.revision,e.task_id AS taskId,t.title,t.reviewer_id AS reviewerId,e.actor_id AS actorId,
                       e.action,e.note,DATE_FORMAT(e.created_at,'%Y-%m-%d %H:%i:%s') AS createdAt
                """ + base + " ORDER BY e.id DESC LIMIT 21", args.toArray()));
        if (caseId == null || before != null) return records;
        // Revocation can hide older pages without changing the first visible event.
        var result = new LinkedHashMap<>(records);
        result.put("total", db.queryForObject("SELECT COUNT(*)" + base, Long.class, args.toArray()));
        return result;
    }
}
