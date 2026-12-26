package com.fazhitong.contract.service;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.utils.BusinessDate;
import com.fazhitong.contract.dto.ObligationAction;
import com.fazhitong.contract.dto.ObligationInput;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

@Service
@RequiredArgsConstructor
public class ObligationService {
    private final NamedParameterJdbcTemplate db;

    private record Signed(String status, int revision) {}
    private record Current(long contractId, int contractRevision, String status, int revision) {}

    private Signed signed(Long workspace, Long contract) {
        var record = db.query("""
                SELECT status,revision FROM enterprise_contract
                WHERE id=:contract AND enterprise_id=:workspace FOR SHARE
                """, Map.of("contract", contract, "workspace", workspace), new DataClassRowMapper<>(Signed.class))
                .stream().findFirst().orElseThrow(() -> new BusinessException(404, "合同不存在"));
        if (!"SIGNED".equals(record.status()) && !"ARCHIVED".equals(record.status())) {
            throw new BusinessException(409, "请先登记签署，再建立履约计划");
        }
        return record;
    }

    // Browser textareas convert CRLF to LF. Compare with uniform breaks but retain the
    // exact signed excerpt (including every space and original line break) in the ledger.
    private static int originalOffset(String content, int offset) {
        for (int cr = content.indexOf("\r\n"); cr >= 0 && cr < offset; cr = content.indexOf("\r\n", cr + 2)) {
            offset++;
        }
        return offset;
    }

    static String requireUniqueClause(String content, String clause) {
        String text = content.replace("\r\n", "\n").replace('\r', '\n');
        String value = clause.replace("\r\n", "\n").replace('\r', '\n');
        int position = text.indexOf(value);
        if (value.isBlank() || position < 0 || text.indexOf(value, position + 1) >= 0) {
            throw new BusinessException(400, "请摘录一段在签署版本中仅出现一次的原文");
        }
        return content.substring(originalOffset(content, position), originalOffset(content, position + value.length()));
    }

    private MapSqlParameterSource planValues(Long workspace, Long contract, int revision, ObligationInput input) {
        var values = input.values();
        String clause = ObligationInput.clean(input.clause());
        if (clause == null) return values.addValue("clause", null);
        String content = db.queryForList("""
                SELECT v.content FROM contract_version v JOIN enterprise_contract c ON c.id=v.contract_id
                WHERE c.enterprise_id=:workspace AND v.contract_id=:contract AND v.revision=:revision
                """, Map.of("workspace", workspace, "contract", contract, "revision", revision), String.class)
                .stream().findFirst().orElseThrow(() -> new BusinessException(400, "此合同没有可引用的签署正文"));
        return values.addValue("clause", requireUniqueClause(content, clause));
    }

    private BusinessException changed() {
        return new BusinessException(409, "履约计划已变化，请刷新后重试");
    }

    private Current current(Long workspace, Long id, int revision) {
        var item = db.query("""
                SELECT o.contract_id,o.contract_revision,o.status,o.revision
                FROM contract_obligation o JOIN enterprise_contract c
                  ON c.id=o.contract_id AND c.enterprise_id=o.enterprise_id
                WHERE o.id=:id AND o.enterprise_id=:workspace FOR UPDATE
                """, Map.of("workspace", workspace, "id", id), new DataClassRowMapper<>(Current.class))
                .stream().findFirst().orElseThrow(() -> new BusinessException(404, "履约计划不存在"));
        if (revision != item.revision()) throw changed();
        return item;
    }

    private void record(Long workspace, Long author, long id, String action, String note) {
        int saved = db.update("""
                INSERT INTO contract_obligation_event (obligation_id,revision,actor_id,action,title,category,
                    assignee,due_date,remind_days,amount,clause,description,completed_on,note)
                SELECT id,revision,:actor,:action,title,category,assignee,due_date,remind_days,amount,clause,
                    description,completed_on,:note FROM contract_obligation
                WHERE id=:id AND enterprise_id=:workspace
                """, new MapSqlParameterSource("id", id).addValue("workspace", workspace)
                .addValue("actor", author).addValue("action", action).addValue("note", ObligationInput.clean(note)));
        if (saved != 1) throw changed();
    }

    @Transactional
    public long create(Long workspace, Long author, Long contract, int contractRevision, ObligationInput input) {
        var signed = signed(workspace, contract);
        if (signed.revision() != contractRevision) throw changed();
        var values = planValues(workspace, contract, signed.revision(), input);
        var keys = new GeneratedKeyHolder();
        db.update("""
                INSERT INTO contract_obligation (enterprise_id,contract_id,contract_revision,title,category,
                    assignee,due_date,remind_days,amount,clause,description)
                VALUES (:workspace,:contract,:version,:title,:category,:assignee,:due,:days,:amount,:clause,:description)
                """, values.addValue("workspace", workspace).addValue("contract", contract)
                .addValue("version", signed.revision()), keys, new String[]{"id"});
        long id = keys.getKey().longValue();
        record(workspace, author, id, "CREATE", null);
        return id;
    }

    @Transactional
    public void edit(Long workspace, Long author, Long id, int revision, ObligationInput input) {
        var item = current(workspace, id, revision);
        if (!"OPEN".equals(item.status())) throw changed();
        var values = planValues(workspace, item.contractId(), item.contractRevision(), input);
        int rows = db.update("""
                UPDATE contract_obligation SET title=:title,category=:category,assignee=:assignee,
                    due_date=:due,remind_days=:days,amount=:amount,clause=:clause,
                    description=:description,revision=revision+1
                WHERE enterprise_id=:workspace AND id=:id AND revision=:revision AND status='OPEN'
                """, values.addValue("workspace", workspace).addValue("id", id).addValue("revision", revision));
        if (rows != 1) throw changed();
        record(workspace, author, id, "EDIT", null);
    }

    @Transactional
    public void transition(Long workspace, Long author, Long id, int revision, ObligationAction action) {
        var item = current(workspace, id, revision);
        String next = action.target(item.status(), BusinessDate.today());
        int rows = db.update("""
                UPDATE contract_obligation SET status=:status,completed_on=:completed,revision=revision+1
                WHERE enterprise_id=:workspace AND id=:id AND revision=:revision
                """, new MapSqlParameterSource("workspace", workspace).addValue("id", id).addValue("revision", revision)
                .addValue("status", next).addValue("completed", action.completedOn()));
        if (rows != 1) throw changed();
        record(workspace, author, id, action.action(), action.note());
    }
}
