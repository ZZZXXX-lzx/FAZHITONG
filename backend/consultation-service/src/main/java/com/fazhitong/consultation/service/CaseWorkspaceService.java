package com.fazhitong.consultation.service;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.db.JdbcPages;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.utils.BusinessDate;
import com.fazhitong.consultation.entity.LawyerCase;
import com.fazhitong.consultation.mapper.LawyerCaseMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class CaseWorkspaceService {
    private final LawyerCaseMapper cases;
    private final NamedParameterJdbcTemplate db;

    public record Overview(LawyerCase matter, Counts counts) {}
    public record Counts(long pending, long overdue, LocalDate nextDue, long documents, long notes) {}
    public record Activity(long id, String kind, String content, int revision,
                           LocalDateTime createTime, LocalDateTime editTime) {}
    public record Document(long id, String docName, LocalDateTime createTime, LocalDateTime linkedAt) {}

    private BusinessException missing() {
        return new BusinessException(404, "案件不存在或已删除");
    }

    private void requireCase(Long owner, Long id, boolean lock) {
        String sql = "SELECT id FROM lawyer_case WHERE id=:id AND lawyer_id=:owner";
        if (db.queryForList(sql + (lock ? " FOR SHARE" : ""), Map.of("owner", owner, "id", id),
                Long.class).isEmpty()) throw missing();
    }

    @Transactional(readOnly = true)
    public Overview overview(Long owner, Long id) {
        var matter = cases.list(new Page<>(1, 1, false), owner, null, null, null, id)
                .getRecords().stream().findFirst().orElseThrow(this::missing);
        var counts = db.queryForObject("""
                SELECT COUNT(*) AS pending, COUNT(CASE WHEN due_date < :today THEN 1 END) AS overdue,
                    MIN(due_date) AS next_due,
                    (SELECT COUNT(*) FROM lawyer_case_document l JOIN document_record d ON d.id=l.record_id
                     WHERE l.case_id=:id AND d.user_id=:owner) AS documents,
                    (SELECT COUNT(*) FROM lawyer_case_activity
                     WHERE case_id=:id AND lawyer_id=:owner AND kind='NOTE') AS notes
                FROM lawyer_task WHERE lawyer_id=:owner AND case_id=:id AND done=0
                """, Map.of("owner", owner, "id", id, "today", BusinessDate.today()), new DataClassRowMapper<>(Counts.class));
        return new Overview(matter, counts);
    }

    @Transactional(readOnly = true)
    public PageResult<Activity> activities(Long owner, Long id, String kind, String keyword, PageParam page) {
        requireCase(owner, id, false);
        if (!Set.of("", "CASE", "TASK", "DOCUMENT", "NOTE").contains(kind)) {
            throw new BusinessException(400, "未知进展类型");
        }
        String scope = "FROM lawyer_case_activity WHERE lawyer_id=:owner AND case_id=:id";
        if (!kind.isEmpty()) scope += " AND kind=:kind";
        if (!keyword.isBlank()) scope += " AND LOCATE(:q,content)>0";
        return JdbcPages.select(db, Activity.class, page, "id,kind,content,revision,create_time,edit_time",
                scope, "id DESC", Map.of("id", id, "owner", owner, "kind", kind, "q", keyword.strip()));
    }

    // The caller has already checked ownership. Events share the transaction of the underlying change.
    void record(Long owner, Long id, String kind, String content) {
        db.update("""
                INSERT INTO lawyer_case_activity (case_id,lawyer_id,kind,content)
                VALUES (:id,:owner,:kind,:content)
                """, Map.of("id", id, "owner", owner, "kind", kind, "content", content));
    }

    @Transactional
    public void addNote(Long owner, Long id, String content) {
        requireCase(owner, id, true);
        record(owner, id, "NOTE", content.strip());
    }

    @Transactional
    public void changeNote(Long owner, Long id, Long note, int revision, String content) {
        requireCase(owner, id, true);
        String sql = content == null ? "DELETE FROM lawyer_case_activity" :
                "UPDATE lawyer_case_activity SET content=:content, edit_time=NOW(), revision=revision+1";
        int rows = db.update(sql + """
                 WHERE case_id=:id AND lawyer_id=:owner AND kind='NOTE' AND id=:note AND revision=:revision
                """, Map.of("id", id, "owner", owner, "note", note, "revision", revision,
                "content", content == null ? "" : content.strip()));
        if (rows != 1) throw new BusinessException(409, "笔记已更改或不存在，请刷新后重试");
    }

    @Transactional(readOnly = true)
    public PageResult<Document> documents(Long owner, Long id, boolean linked, String keyword, PageParam page) {
        requireCase(owner, id, false);
        String scope = """
                FROM document_record d LEFT JOIN lawyer_case_document l ON l.record_id=d.id AND l.case_id=:id
                WHERE d.user_id=:owner
                """ + (linked ? " AND l.record_id IS NOT NULL" : " AND l.record_id IS NULL");
        if (!keyword.isBlank()) scope += " AND LOCATE(:q,d.doc_name)>0";
        return JdbcPages.select(db, Document.class, page,
                "d.id,d.doc_name,d.create_time,l.create_time AS linked_at", scope,
                linked ? "l.create_time DESC,d.id DESC" : "d.create_time DESC,d.id DESC",
                Map.of("id", id, "owner", owner, "q", keyword.strip()));
    }

    @Transactional
    public void link(Long owner, Long id, Long document, boolean add) {
        requireCase(owner, id, true);
        var args = Map.of("owner", owner, "id", id, "document", document);
        if (db.queryForList("SELECT id FROM document_record WHERE id=:document AND user_id=:owner FOR SHARE",
                args, Long.class).isEmpty()) throw new BusinessException(404, "文书不存在或已删除");
        if (add) {
            try {
                db.update("INSERT INTO lawyer_case_document (case_id,record_id) VALUES (:id,:document)", args);
            } catch (DuplicateKeyException e) {
                throw new BusinessException(409, "该文书已关联");
            }
        } else if (db.update("DELETE FROM lawyer_case_document WHERE case_id=:id AND record_id=:document", args) != 1) {
            throw new BusinessException(409, "文书关联已解除");
        }
        record(owner, id, "DOCUMENT", (add ? "关联" : "移出") + "文书 #" + document);
    }
}
