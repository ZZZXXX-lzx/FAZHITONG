package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

import static com.fazhitong.common.db.BusinessNotice.*;
import static com.fazhitong.user.service.BoardStore.*;
import static com.fazhitong.user.service.StudioFlow.field;

@Service
@RequiredArgsConstructor
public class BoardReviews {
    private final JdbcTemplate db;
    private final BoardStore store;
    public record Decision(int revision, String action, String note) {}

    static List<String> questions(String action, List<String> items) {
        if (items == null || items.isEmpty()) return List.of();
        if (!"RETURN".equals(action) || items.size() > 12)
            throw new BusinessException(400, "仅退回时可新增意见，每次最多 12 条");
        var clean = items.stream().map(text -> field(text, 1000)).toList();
        if (new HashSet<>(clean).size() != clean.size()) throw new BusinessException(400, "请合并重复的复核意见");
        return clean;
    }

    // Called with the parent task locked. An old client cannot submit or approve past pending items.
    void transition(BoardTask task, String action, List<String> items) {
        var questions = questions(action, items);
        if ("SUBMIT".equals(action) && db.queryForObject(
                "SELECT COUNT(*) FROM studio_review WHERE task_id=? AND state='OPEN'", Long.class, task.id()) > 0)
            throw new BusinessException(409, "请逐条回复未处理的复核意见后再提交");
        if ("APPROVE".equals(action) && db.queryForObject(
                "SELECT COUNT(*) FROM studio_review WHERE task_id=? AND state<>'RESOLVED'", Long.class, task.id()) > 0)
            throw new BusinessException(409, "请先确认所有复核意见");
        for (String question : questions)
            db.update("INSERT INTO studio_review(task_id,raised_revision,question,state) VALUES(?,?,?,'OPEN')",
                    task.id(), task.revision() + 1, question);
    }

    boolean hasPending(long id) {
        return db.queryForObject("SELECT EXISTS(SELECT 1 FROM studio_review WHERE task_id=? AND state<>'RESOLVED')",
                Boolean.class, id);
    }

    static String next(BoardTask task, long user, String state, String action) {
        boolean reply = task.handler() == user && "RETURNED".equals(task.stage());
        boolean review = Objects.equals(task.reviewer(), user) && "REVIEW".equals(task.stage());
        String result = switch (action) {
            case "REPLY" -> reply && !"RESOLVED".equals(state) ? "ANSWERED" : null;
            case "RESOLVE" -> review && "ANSWERED".equals(state) ? "RESOLVED" : null;
            case "REVISE" -> review && "ANSWERED".equals(state) ? "OPEN" : null;
            default -> throw new BusinessException(400, "未知意见操作");
        };
        if (result == null) throw new BusinessException(403, "当前账号或阶段不能处理这条意见");
        return result;
    }

    @Transactional
    public void decide(long user, long id, long issueId, Decision request) {
        var task = store.task(id, user, true);
        if (!task.participating(user)) throw missing();
        task.checkVersion(request.revision);
        var states = db.queryForList("SELECT state FROM studio_review WHERE id=? AND task_id=? FOR UPDATE",
                String.class, issueId, id);
        if (states.isEmpty()) throw missing();
        String action = field(request.action, 12);
        String state = next(task, user, states.get(0), action);
        boolean reply = "REPLY".equals(action), revise = "REVISE".equals(action);
        String text = "RESOLVE".equals(action) && (request.note == null || request.note.isBlank())
                ? "已确认" : field(request.note, reply ? 2000 : 1000);
        db.update("UPDATE studio_review SET state=?," + (reply ? "reply" : "feedback") + "=? WHERE id=?",
                state, text, issueId);
        db.update("UPDATE studio_task SET revision=revision+1,stage=? WHERE id=?",
                revise ? "RETURNED" : task.stage(), id);
        store.log(id, task.revision()+1, user, action, "意见 #" + issueId + "　" + text, false);
        for (var to : task.recipients()) {
            if (to != user) (revise ? TASK_RETURN : TASK_CHANGE).send(db, to, id);
        }
    }

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> list(long user, long id, boolean resolved, int page) {
        var task = store.task(id, user, false);
        if (!task.participating(user)) throw missing();
        return list(task, resolved, page);
    }

    Map<String,Object> list(BoardTask task, boolean resolved, int number) {
        var summary = db.queryForMap("""
                SELECT COUNT(IF(state='OPEN',1,NULL)) AS unanswered,
                       COUNT(IF(state='ANSWERED',1,NULL)) AS answered,
                       COUNT(IF(state='RESOLVED',1,NULL)) AS resolved
                FROM studio_review WHERE task_id=?
                """, task.id());
        var rows = db.queryForList("""
                SELECT id,raised_revision AS raisedRevision,question,reply,feedback,state,
                       DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i:%s') AS updatedAt
                FROM studio_review WHERE task_id=? AND
                """ + (resolved ? "state='RESOLVED'" : "state<>'RESOLVED'") +
                " ORDER BY state='OPEN' DESC,id DESC LIMIT 21 OFFSET ?", task.id(), offset(number));
        return Map.of("revision", task.revision(), "counts", summary, "items", page(rows).get("items"),
                "more", rows.size() > 20);
    }

    public record Edit(int section, int revision, int taskRevision, String body) {}

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> draft(long user, long id) {
        var task = store.task(id, user, false);
        if (!task.participating(user)) throw missing();
        return Map.of("taskRevision", task.revision(), "items", db.queryForList("""
                SELECT section_no AS section,revision,editor_id AS editorId,body,
                       DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i:%s') AS updatedAt
                FROM studio_review_draft WHERE task_id=? ORDER BY section_no
                """, id));
    }

    @Transactional
    public void editDraft(long user, long id, Edit edit) {
        var task = store.task(id, user, true);
        if (!task.participating(user)) throw missing();
        task.checkVersion(edit.taskRevision());
        if (!Set.of("ACTIVE", "REVIEW", "RETURNED").contains(task.stage()))
            throw new BusinessException(403, "当前任务阶段只可查阅协同稿");
        if (edit.section() < 1 || edit.section() > 3 || edit.body() == null || edit.body().length() > 10000)
            throw new BusinessException(400, "请核对段落编号和字数");
        // Task lock serializes first insert with handover, revocation and other editors.
        var versions = db.queryForList("SELECT revision FROM studio_review_draft WHERE task_id=? AND section_no=? FOR UPDATE",
                Integer.class, id, edit.section());
        if (edit.revision() != (versions.isEmpty() ? 0 : versions.get(0)))
            throw new BusinessException(409, "该段已有新版本，请核对后合并");
        if (versions.isEmpty()) {
            db.update("INSERT INTO studio_review_draft(task_id,section_no,revision,editor_id,body) VALUES (?,?,1,?,?)",
                    id, edit.section(), user, edit.body());
        } else {
            db.update("UPDATE studio_review_draft SET revision=revision+1,editor_id=?,body=? WHERE task_id=? AND section_no=?",
                    user, edit.body(), id, edit.section());
        }
    }
}
