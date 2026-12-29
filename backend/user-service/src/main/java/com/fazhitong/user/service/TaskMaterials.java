package com.fazhitong.user.service;

import com.fazhitong.common.db.BusinessNotice;
import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.Set;

import static com.fazhitong.user.service.BoardStore.missing;
import static com.fazhitong.user.service.StudioFlow.field;

@Service
@RequiredArgsConstructor
public class TaskMaterials {
    private final JdbcTemplate db;
    private final BoardStore store;
    public record Upload(int revision, String name, String body, String audience) {}
    public record Permission(int revision, String audience) {}

    private BoardTask owned(long id, long user, int revision) {
        BoardTask task = store.task(id, user, true);
        if (task.owner() != user) throw new BusinessException(403, "只有发起人能管理材料");
        task.checkVersion(revision);
        return task;
    }

    static String audience(BoardTask task, String value) {
        String choice = field(value, 16);
        if (!Set.of("OWNER", "HANDLER", "REVIEWER", "BOTH").contains(choice)
                || (task.closed() && !"OWNER".equals(choice))
                || ("REVIEWER".equals(choice) && task.reviewer() == null)
                || (task.handlerSealed() && ("HANDLER".equals(choice) || "BOTH".equals(choice)))
                || (task.reviewerSealed() && ("REVIEWER".equals(choice) || "BOTH".equals(choice)))) {
            throw new BusinessException(400, "请核对任务参与人和授权范围");
        }
        return choice;
    }

    private void changed(BoardTask task, String action, long materialId, String from, String to) {
        db.update("UPDATE studio_task SET revision=revision+1 WHERE id=?", task.id());
        String note = "材料 #" + materialId + "　" + (from == null ? "" : from + " → ") + (to == null ? "已移除" : to);
        store.log(task.id(), task.revision()+1, task.owner(), action, note, true);
        for (long person : task.recipients()) {
            if (person != task.owner() && ((from != null && task.canRead(person, from))
                    || (to != null && task.canRead(person, to)))) {
                BusinessNotice.TASK_CHANGE.send(db, person, task.id());
            }
        }
    }

    @Transactional
    public long add(long user, long id, Upload upload) {
        var task = owned(id, user, upload.revision);
        if (task.closed()) throw new BusinessException(409, "请在有效任务下添加材料");
        String audience = audience(task, upload.audience);
        db.update("INSERT INTO studio_material(task_id,name,body,audience) VALUES(?,?,?,?)",
                id, field(upload.name, 180), field(upload.body, 50000), audience);
        long mid = store.insertedId();
        changed(task, "ADD_FILE", mid, null, audience);
        return mid;
    }

    private String access(long id, long mid) {
        var rows = db.queryForList("SELECT audience FROM studio_material WHERE task_id=? AND id=?",
                String.class, id, mid);
        if (rows.isEmpty()) throw missing();
        return rows.get(0);
    }

    @Transactional
    public void permit(long user, long id, long mid, Permission p) {
        var task = owned(id, user, p.revision);
        String from = access(id, mid);
        String to = audience(task, p.audience);
        if (Objects.equals(from, to)) throw new BusinessException(400, "授权范围没有变化");
        db.update("UPDATE studio_material SET audience=? WHERE task_id=? AND id=?", to, id, mid);
        changed(task, "PERMIT", mid, from, to);
    }

    @Transactional
    public void remove(long user, long id, long mid, int revision) {
        var task = owned(id, user, revision);
        String from = access(id, mid);
        db.update("DELETE FROM studio_material WHERE task_id=? AND id=?", id, mid);
        changed(task, "REMOVE_FILE", mid, from, null);
    }

    @Transactional
    public String read(long user, long id, long mid) {
        // A concurrent withdrawal or permission edit takes the same task lock.
        var task = store.task(id, user, true);
        if (!task.canRead(user, access(id, mid))) throw missing();
        String body = db.queryForObject("SELECT body FROM studio_material WHERE task_id=? AND id=?",
                String.class, id, mid);
        store.log(id, task.revision(), user, "READ_FILE", "材料 #" + mid, true);
        return body;
    }
}
