package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import java.util.stream.Collectors;

import static com.fazhitong.user.service.StudioFlow.field;

@Service
@RequiredArgsConstructor
public class BoardBatch {
    private final JdbcTemplate db;
    private final TaskBoard board;
    private final BoardStore store;
    private final ObjectMapper json;

    public record Line(String title, String brief, String due, Long handlerMember, Long reviewerMember) {}
    public record Request(String requestId, Long caseId, String caseName, List<Line> items) {}
    public record Receipt(long caseId, List<Long> taskIds, boolean replayed) {}

    static void validateKey(String key) {
        if (key == null || !key.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))
            throw new BusinessException(400, "请重新生成批次编号");
    }

    static void validate(Request batch) {
        validateKey(batch.requestId);
        if (batch.items == null || batch.items.isEmpty() || batch.items.size() > 30 || batch.items.stream().anyMatch(Objects::isNull))
            throw new BusinessException(400, "每批请提交 1 至 30 项任务");
        if (batch.caseId == null) field(batch.caseName, 120);
    }

    static String fingerprint(ObjectMapper json, Object batch) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(json.writeValueAsBytes(batch)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional
    public Receipt assign(long owner, Request batch) {
        validate(batch);
        var fingerprint = fingerprint(json, batch);
        // A matching concurrent POST waits for the first commit. A rollback frees the key for retry.
        db.update("""
                INSERT INTO studio_batch(owner_id,request_id,fingerprint) VALUES(?,?,?)
                ON DUPLICATE KEY UPDATE request_id=request_id
                """, owner, batch.requestId, fingerprint);
        var record = db.queryForMap("""
                SELECT fingerprint,case_id,task_ids FROM studio_batch
                WHERE owner_id=? AND request_id=? FOR UPDATE
                """, owner, batch.requestId);
        if (!fingerprint.equals(record.get("fingerprint")))
            throw new BusinessException(409, "该批次已经提交且内容不同，请先核对任务看板");
        if (record.get("task_ids") != null)
            return new Receipt(((Number)record.get("case_id")).longValue(),
                    Arrays.stream(record.get("task_ids").toString().split(",")).map(Long::valueOf).toList(), true);

        Long caseId = batch.caseId;
        if (caseId == null) {
            db.update("INSERT INTO studio_case(owner_id,name) VALUES(?,?)", owner, field(batch.caseName, 120));
            caseId = store.insertedId();
        }
        List<Long> ids = new ArrayList<>();
        for (var row : batch.items) {
            try {
                ids.add(board.assign(owner, new TaskBoard.Assignment(caseId, null, row.title, row.brief, row.due,
                        null, null, row.handlerMember, row.reviewerMember)));
            } catch (BusinessException e) {
                throw new BusinessException(e.getCode(), "第 " + (ids.size() + 1) + " 项分派失败，整批未提交。" + e.getMessage());
            }
        }
        db.update("UPDATE studio_batch SET case_id=?,task_ids=? WHERE owner_id=? AND request_id=?",
                caseId, ids.stream().map(String::valueOf).collect(Collectors.joining(",")), owner, batch.requestId);
        return new Receipt(caseId, ids, false);
    }
}
