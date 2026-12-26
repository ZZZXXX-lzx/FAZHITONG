package com.fazhitong.casemgt.service;

import com.fazhitong.common.db.JdbcPages;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ResearchLibrary {
    private final NamedParameterJdbcTemplate db;

    public record Annotation(@Size(max = 48) String folder, @Size(max = 4000) String note) {}
    public record Review(@NotBlank @Pattern(regexp = "[a-f0-9]{64}") String stamp) {}
    public record Filter(String kind, String folder, String keyword, Boolean unfiled, Boolean attention,
                         Long caseId, Boolean excludeLinked) {}
    public record Entry(long id, String kind, long targetId, String savedTitle, String title, String origin,
                        String provider, String lawStatus, String folder, String note, String excerpt, String state,
                        int revision, LocalDateTime createTime, LocalDateTime updateTime) {}
    public record Source(String title, String origin, String provider, String lawStatus, String sourceUrl,
                         String publishDate, String effectiveDate, String content, String fullText,
                         String focusPoints, String judgmentBasis, String judgmentResult, String stamp, String state) {}
    public record Folder(String name, long total) {}
    private record Reference(String title, String stamp) {}

    private static final Set<String> KINDS = Set.of("CASE", "REGULATION", "ARTICLE");
    private static final String JOIN = """
            LEFT JOIN case_government c ON r.kind='CASE' AND r.target_id=c.id AND c.status=1
            LEFT JOIN regulation_article a ON r.kind='ARTICLE' AND r.target_id=a.id
            LEFT JOIN regulation g ON g.id=IF(r.kind='REGULATION', r.target_id, a.regulation_id)
            """;
    private static final String TITLE = """
            CASE WHEN c.id IS NOT NULL THEN COALESCE(NULLIF(c.cause_name,''), CONCAT('案例 #',c.id))
                 WHEN g.id IS NOT NULL THEN CONCAT_WS(' · ',g.title,NULLIF(a.article_no,'')) END
            """;
    private static final String ORIGIN = """
            CASE WHEN c.id IS NOT NULL THEN CONCAT_WS(' · ',c.court_name,c.case_year)
                 WHEN g.id IS NOT NULL THEN CONCAT_WS(' · ',g.issuing_authority,g.law_type) END
            """;
    private static final String CONTENT = "CASE WHEN c.id IS NOT NULL THEN c.`abstract` "
            + "WHEN g.id IS NOT NULL THEN IF(r.kind='ARTICLE',a.content,g.content) END";

    // Track changes in this database, not the legal validity of a source. A saved article follows its exact ID.
    private static final String STAMP = """
            CASE WHEN c.id IS NOT NULL THEN SHA2(JSON_ARRAY(c.cause_name,c.court_name,c.case_year,c.source,
                      c.`abstract`,c.focus_points,c.judgment_basis,c.judgment_result,SHA2(c.full_text,256)),256)
                 WHEN g.id IS NOT NULL THEN SHA2(JSON_ARRAY(g.id,g.title,g.law_type,g.issuing_authority,
                      g.publish_date,g.effective_date,g.status,g.source_url,a.article_no,
                      SHA2(IF(r.kind='ARTICLE',a.content,g.content),256)),256) END
            """;
    private static final String STATE = "CASE WHEN c.id IS NULL AND g.id IS NULL THEN 'UNAVAILABLE'"
            + " WHEN r.source_stamp = (" + STAMP + ") THEN 'SAVED' ELSE 'CHANGED' END";
    private static final String ENTRY = "r.id,r.kind,r.target_id,r.saved_title," + TITLE + " AS title,"
            + ORIGIN + " AS origin,c.source AS provider,g.status AS law_status,r.folder,r.note,"
            + "LEFT(" + CONTENT + ",180) AS excerpt," + STATE + " AS state,r.revision,r.create_time,r.update_time";
    private static final String FROM = "FROM research_entry r " + JOIN + " WHERE r.user_id=:owner";

    private static String text(String value) {
        return value == null ? "" : value.strip();
    }

    private static void check(String kind, Long target) {
        if (!KINDS.contains(kind) || target <= 0) throw new BusinessException(400, "无效的资料来源");
    }

    private BusinessException changed() {
        return new BusinessException(409, "研究资料已更新或删除，请刷新后重试");
    }

    private Reference reference(String kind, Long target) {
        check(kind, target);
        var ref = db.queryForObject("SELECT " + TITLE + " AS title," + STAMP + " AS stamp "
                + "FROM (SELECT :kind AS kind,:target AS target_id) r " + JOIN + " FOR SHARE",
                Map.of("kind", kind, "target", target), new DataClassRowMapper<>(Reference.class));
        if (ref == null || ref.stamp() == null) throw new BusinessException(404, "资料已下架或不存在");
        return ref;
    }

    private void requireCase(Long owner, Long id, boolean lock) {
        if (db.queryForList("SELECT id FROM lawyer_case WHERE lawyer_id=:owner AND id=:id" + (lock ? " FOR SHARE" : ""),
                Map.of("owner", owner, "id", id), Long.class).isEmpty()) {
            throw new BusinessException(404, "承办案件不存在");
        }
    }

    public List<Folder> folders(Long owner) {
        return db.query("""
                SELECT folder AS name,COUNT(*) AS total FROM research_entry WHERE user_id=:owner
                GROUP BY folder ORDER BY folder='',folder
                """, Map.of("owner", owner), new DataClassRowMapper<>(Folder.class));
    }

    public Entry find(Long owner, String kind, Long target) {
        check(kind, target);
        return db.query("SELECT " + ENTRY + " " + FROM + " AND r.kind=:kind AND r.target_id=:target",
                Map.of("owner", owner, "kind", kind, "target", target), new DataClassRowMapper<>(Entry.class))
                .stream().findFirst().orElse(null);
    }

    @Transactional(readOnly = true)
    public PageResult<Entry> list(Long owner, Filter filters, PageParam page) {
        var params = new HashMap<String, Object>();
        params.put("owner", owner);
        String where = FROM;
        if (!text(filters.kind()).isEmpty()) {
            if (!KINDS.contains(filters.kind())) throw new BusinessException(400, "未知资料类型");
            params.put("kind", filters.kind());
            where += " AND r.kind=:kind";
        }
        if (Boolean.TRUE.equals(filters.unfiled()) || !text(filters.folder()).isEmpty()) {
            params.put("folder", Boolean.TRUE.equals(filters.unfiled()) ? "" : text(filters.folder()));
            where += " AND r.folder=:folder";
        }
        if (!text(filters.keyword()).isEmpty()) {
            params.put("q", text(filters.keyword()));
            where += " AND (LOCATE(:q,r.saved_title)>0 OR LOCATE(:q,r.note)>0 OR LOCATE(:q," + TITLE + ")>0)";
        }
        if (Boolean.TRUE.equals(filters.attention())) where += " AND (" + STATE + ") <> 'SAVED'";
        if (filters.caseId() != null) {
            requireCase(owner, filters.caseId(), false);
            params.put("case", filters.caseId());
            boolean exclude = Boolean.TRUE.equals(filters.excludeLinked());
            where += exclude ? " AND NOT EXISTS " : " AND EXISTS ";
            where += "(SELECT 1 FROM lawyer_case_reference l WHERE l.entry_id=r.id AND l.case_id=:case)";
            if (exclude) where += " AND (c.id IS NOT NULL OR g.id IS NOT NULL)";
        }
        return JdbcPages.select(db, Entry.class, page, ENTRY, where, "r.update_time DESC,r.id DESC", params);
    }

    public Source source(Long owner, Long id) {
        return db.query("SELECT " + TITLE + " AS title," + ORIGIN + " AS origin,c.source AS provider,"
                        + "g.status AS law_status,g.source_url,g.publish_date,g.effective_date," + CONTENT
                        + " AS content,c.full_text,c.focus_points,c.judgment_basis,c.judgment_result,"
                        + STAMP + " AS stamp," + STATE + " AS state " + FROM
                        + " AND r.id=:id AND (c.id IS NOT NULL OR g.id IS NOT NULL)",
                Map.of("owner", owner, "id", id), new DataClassRowMapper<>(Source.class))
                .stream().findFirst().orElseThrow(() -> new BusinessException(404, "资料不可用"));
    }

    @Transactional
    public Entry save(Long owner, String kind, Long target, Annotation body) {
        var ref = reference(kind, target);
        try {
            db.update("""
                    INSERT INTO research_entry (user_id,kind,target_id,saved_title,source_stamp,folder,note)
                    VALUES (:owner,:kind,:target,:title,:stamp,:folder,:note)
                    """, Map.of("owner", owner, "kind", kind, "target", target, "title", ref.title(),
                    "stamp", ref.stamp(), "folder", text(body.folder()), "note", text(body.note())));
        } catch (DuplicateKeyException duplicate) {
            throw new BusinessException(409, "此资料已保存，可在研究资料夹中修改批注");
        }
        return find(owner, kind, target);
    }

    public void edit(Long owner, Long id, int revision, Annotation body) {
        if (db.update("""
                UPDATE research_entry SET folder=:folder,note=:note,revision=revision+1
                WHERE user_id=:owner AND id=:id AND revision=:revision
                """, Map.of("owner", owner, "id", id, "revision", revision,
                "folder", text(body.folder()), "note", text(body.note()))) != 1) throw changed();
    }

    @Transactional
    public void acknowledge(Long owner, Long id, int revision, Review review) {
        var args = Map.of("owner", owner, "id", id, "revision", revision);
        var current = db.queryForList("SELECT kind,target_id FROM research_entry "
                + "WHERE user_id=:owner AND id=:id AND revision=:revision FOR UPDATE", args)
                .stream().findFirst().orElseThrow(this::changed);
        var ref = reference((String) current.get("kind"), ((Number) current.get("target_id")).longValue());
        if (!ref.stamp().equals(review.stamp())) {
            throw new BusinessException(409, "资料再次变更，请重新查看库内内容");
        }
        if (db.update("""
                UPDATE research_entry SET saved_title=:title,source_stamp=:stamp,revision=revision+1
                WHERE user_id=:owner AND id=:id AND revision=:revision
                """, Map.of("owner", owner, "id", id, "revision", revision,
                "title", ref.title(), "stamp", ref.stamp())) != 1) throw changed();
    }

    public void remove(Long owner, Long id, int revision) {
        if (db.update("DELETE FROM research_entry WHERE user_id=:owner AND id=:id AND revision=:revision",
                Map.of("owner", owner, "id", id, "revision", revision)) != 1) throw changed();
    }

    @Transactional
    public void link(Long owner, Long id, Long caseId, boolean add) {
        requireCase(owner, caseId, true);
        var args = Map.of("owner", owner, "id", id, "case", caseId);
        if (db.queryForList("SELECT r.id " + FROM + " AND r.id=:id"
                + (add ? " AND (c.id IS NOT NULL OR g.id IS NOT NULL)" : "") + " FOR SHARE",
                args, Long.class).isEmpty()) throw new BusinessException(404, "研究资料不可用");
        if (add) {
            try {
                db.update("INSERT INTO lawyer_case_reference (case_id,entry_id) VALUES (:case,:id)", args);
            } catch (DuplicateKeyException duplicate) {
                throw new BusinessException(409, "该资料已关联本案");
            }
        } else if (db.update("DELETE FROM lawyer_case_reference WHERE case_id=:case AND entry_id=:id", args) != 1) {
            throw new BusinessException(409, "已解除该关联");
        }
    }
}
