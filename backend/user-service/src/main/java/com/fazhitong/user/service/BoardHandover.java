package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.util.*;

import static com.fazhitong.common.db.BusinessNotice.*;
import static com.fazhitong.user.service.BoardStore.missing;
import static com.fazhitong.user.service.StudioFlow.field;

/** The case owner selects specific revisions. Membership changes never silently transfer a task. */
@Service
@RequiredArgsConstructor
public class BoardHandover {
    private final JdbcTemplate db;
    private final BoardStore store;
    private final BoardTeam team;
    private final BoardReviews reviews;
    private final HandoverReport report;
    private final ObjectMapper json;

    public record Line(long taskId, int revision) {}
    public record Request(String requestId, long sourceId, String operation, Long targetId, String reason,
                          boolean confirmed, List<Line> items) {}
    record Plan(String duty, long handler, Long reviewer, String stage, boolean reviewOpen, boolean seal) {}

    static void validate(long owner, Request request) {
        BoardBatch.validateKey(request.requestId);
        if (request.sourceId <= 0 || request.sourceId == owner)
            throw new BusinessException(400, "请选择一位其他协作账号");
        if (request.operation == null || !Set.of("FILES", "TRANSFER", "SEAL").contains(request.operation))
            throw new BusinessException(400, "未知交接操作");
        if (!request.confirmed) throw new BusinessException(400, "请先确认任务清单和访问范围");
        if (request.reason == null || request.reason.isBlank() || request.reason.length() > 300)
            throw new BusinessException(400, "请填写 300 字以内的操作原因");
        if ("TRANSFER".equals(request.operation)) {
            if (request.targetId == null || request.targetId <= 0 || request.targetId == request.sourceId)
                throw new BusinessException(400, "请指定其他成员或本人接手");
        } else if (request.targetId != null) {
            throw new BusinessException(400, "此操作不能同时更换任务参与人");
        }
        if (request.items == null || request.items.isEmpty() || request.items.size() > 30)
            throw new BusinessException(400, "每批请选择 1 至 30 项任务");
        var ids = new HashSet<Long>();
        for (var line : request.items) {
            if (line == null || line.taskId <= 0 || line.revision <= 0 || !ids.add(line.taskId))
                throw new BusinessException(400, "任务编号或版本无效，不能重复选择");
        }
    }

    static Plan plan(BoardTask task, long source, String operation, Long target, BoardTeam.Entry member,
                     boolean unresolved) {
        boolean handler = task.handler() == source;
        if (task.closed() || source == task.owner()
                || (handler ? task.handlerSealed() : !Objects.equals(source, task.reviewer()) || task.reviewerSealed()))
            throw missing();
        String duty = handler ? "HANDLER" : "REVIEWER";
        boolean done = "DONE".equals(task.stage());
        if ("SEAL".equals(operation) && !done)
            throw new BusinessException(409, "只能关闭已办结任务的访问");
        if (!"TRANSFER".equals(operation))
            return new Plan(duty, task.handler(), task.reviewer(), task.stage(), task.reviewOpen(), "SEAL".equals(operation));
        if (done) throw new BusinessException(409, "已办结任务不能转交");
        if (target != task.owner() && (member == null || member.owner() != task.owner()
                || member.member() != target || !member.eligible(duty)))
            throw new BusinessException(400, "接手人未确认或分工不匹配");
        Long other = handler ? task.reviewer() : Long.valueOf(task.handler());
        if (Objects.equals(other, target))
            throw new BusinessException(400, "经办人和复核人不能是同一账号");
        // A new handler must accept before seeing the brief and prior review. A replacement
        // reviewer is not admitted until a submission is waiting for review.
        if (handler) {
            String stage = target == task.owner() ? (unresolved ? "RETURNED" : "ACTIVE") : "OFFERED";
            return new Plan(duty, target, task.reviewer(), stage, task.reviewOpen(), false);
        }
        return new Plan(duty, task.handler(), target, task.stage(), "REVIEW".equals(task.stage()), false);
    }

    static String remainingAudience(BoardTask task, String duty) {
        if ("HANDLER".equals(duty)) {
            return task.reviewer() != null && task.reviewer() != task.owner() && !task.reviewerSealed()
                    ? "REVIEWER" : "OWNER";
        }
        return task.handler() != task.owner() && !task.handlerSealed() ? "HANDLER" : "OWNER";
    }

    private int withdraw(BoardTask task, String duty, int revision, long batch) {
        // Read names and bodies nowhere in this operation. The task lock also serializes single-file changes.
        var files = db.queryForList("""
                SELECT id,audience FROM studio_material WHERE task_id=? AND audience IN (?,'BOTH')
                ORDER BY id FOR UPDATE
                """, task.id(), duty);
        if (files.isEmpty()) return 0;
        String keep = remainingAudience(task, duty);
        db.update("""
                UPDATE studio_material SET audience=IF(audience='BOTH',?,'OWNER')
                WHERE task_id=? AND audience IN (?,'BOTH')
                """, keep, task.id(), duty);
        for (var file : files) {
            var before = file.get("audience").toString();
            store.log(task.id(), revision, task.owner(), "PERMIT", "材料 #" + file.get("id") + "　" + before + " → "
                    + ("BOTH".equals(before) ? keep : "OWNER") + "　交接 #" + batch, true);
        }
        return files.size();
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Map<String,Object> apply(long owner, Request request) {
        validate(owner, request);
        String fingerprint = BoardBatch.fingerprint(json, request);
        // A duplicate key waits for the first transaction. Check for replay before re-checking
        // membership or task revisions, which are expected to have changed after a success.
        db.update("""
                INSERT INTO studio_handover(owner_id,request_id,fingerprint,source_id,operation,reason)
                SELECT ?,?,?,u.id,?,? FROM `user` u WHERE u.id=?
                ON DUPLICATE KEY UPDATE request_id=studio_handover.request_id
                """, owner, request.requestId, fingerprint, request.operation, field(request.reason,300), request.sourceId);
        var receipts = db.queryForList("""
                SELECT id,fingerprint FROM studio_handover WHERE owner_id=? AND request_id=? FOR UPDATE
                """, owner, request.requestId);
        if (receipts.isEmpty()) throw missing();
        var receipt = receipts.get(0);
        if (!fingerprint.equals(receipt.get("fingerprint")))
            throw new BusinessException(409, "此批次编号已使用，请先核对原回执");
        long batch = ((Number) receipt.get("id")).longValue();
        if (db.queryForObject("SELECT EXISTS(SELECT 1 FROM studio_handover_item WHERE handover_id=?)",
                Boolean.class, batch)) return report.receipt(owner, batch, true);

        BoardTeam.Entry member = null;
        if (request.targetId != null) {
            if (request.targetId != owner) member = team.replacement(owner, request.targetId);
            db.update("UPDATE studio_handover SET target_id=? WHERE id=?", request.targetId, batch);
        }
        for (var line : request.items.stream().sorted(Comparator.comparingLong(Line::taskId)).toList()) {
            try {
                change(owner, batch, request, line, member);
            } catch (BusinessException ex) {
                throw new BusinessException(ex.getCode(), "任务 #" + line.taskId + " 未处理，整批未更改。" + ex.getMessage());
            }
        }
        return report.receipt(owner, batch, false);
    }

    private void change(long owner, long batch, Request request, Line line, BoardTeam.Entry member) {
        BoardTask task = store.task(line.taskId, owner, true);
        if (task.owner() != owner) throw missing();
        task.checkVersion(line.revision);
        String operation = request.operation;
        Plan plan = plan(task, request.sourceId, operation, request.targetId, member,
                Objects.equals(request.targetId, owner) && reviews.hasPending(task.id()));
        int revision = line.revision + 1;
        int count = withdraw(task, plan.duty, revision, batch);
        if ("FILES".equals(operation) && count == 0)
            throw new BusinessException(409, "该账号在此任务中已没有材料授权");
        db.update("""
                UPDATE studio_task SET handler_id=?,reviewer_id=?,stage=?,review_open=?,revision=? WHERE id=?
                """, plan.handler, plan.reviewer, plan.stage, plan.reviewOpen, revision, task.id());
        db.update("""
                INSERT INTO studio_handover_item(handover_id,task_id,duty,before_stage,after_stage,revision,file_count,sealed_user_id)
                VALUES (?,?,?,?,?,?,?,?)
                """, batch, task.id(), plan.duty, task.stage(), plan.stage, revision, count,
                plan.seal ? request.sourceId : null);
        String summary = "交接 #" + batch + "　账号 #" + request.sourceId
                + (request.targetId == null ? "" : " → #" + request.targetId) + "　收回材料 " + count + " 份";
        store.log(task.id(), revision, owner, operation, summary, true);
        if ("TRANSFER".equals(operation)) {
            boolean handler = "HANDLER".equals(plan.duty);
            store.log(task.id(), revision, owner, "REASSIGN", (handler ? "经办人" : "复核人")
                    + "已变更为 #" + request.targetId, false);
            if (task.recipients().contains(request.sourceId)) TASK_TRANSFERRED.send(db, request.sourceId, task.id());
            if (request.targetId != owner && (handler || plan.reviewOpen))
                (handler ? TASK_OFFER : TASK_REVIEW).send(db, request.targetId, task.id());
            for (long person : task.recipients()) {
                if (person != owner && person != request.sourceId) TASK_CHANGE.send(db, person, task.id());
            }
        } else if (plan.seal) {
            TASK_SEALED.send(db, request.sourceId, task.id());
        } else if (task.participating(request.sourceId)) {
            TASK_CHANGE.send(db, request.sourceId, task.id());
        }
    }
}
