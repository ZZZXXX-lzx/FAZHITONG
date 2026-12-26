package com.fazhitong.casemgt.service;

import com.fazhitong.common.db.JdbcPages;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class RegulationMaintenance {
    private final NamedParameterJdbcTemplate db;
    public record Row(long id, String title, String lawType, String issuingAuthority, String publishDate,
                      String effectiveDate, String status, String content, String keywords,
                      String sourceUrl, long articleCount, int revision) {}
    public record Counts(long total, long missingSource, long missingStatus, long missingAuthority, long noArticles) {}
    public record Result(Counts counts, PageResult<Row> records) {}

    private static final String LINK = "COALESCE(TRIM(r.source_url),'')=''";
    private static final String STATUS = "COALESCE(TRIM(r.status),'')=''";
    private static final String ISSUER = "COALESCE(TRIM(r.issuing_authority),'')=''";
    private static final String EMPTY = "NOT EXISTS (SELECT 1 FROM regulation_article a WHERE a.regulation_id=r.id)";
    private static final Map<String, String> ISSUES = Map.of(
            "ALL", "1=1", "SOURCE", LINK, "STATUS", STATUS, "AUTHORITY", ISSUER, "ARTICLES", EMPTY);

    @Transactional(readOnly = true)
    public Result list(String keyword, String lawType, String issue, PageParam page) {
        if (!ISSUES.containsKey(issue)) throw new BusinessException(400, "未知的法规缺项");
        StringBuilder scope = new StringBuilder("FROM regulation r WHERE 1=1");
        var params = new HashMap<String, Object>();
        if (!lawType.isBlank()) {
            scope.append(" AND r.law_type=:lawType");
            params.put("lawType", lawType.strip());
        }
        if (keyword.length() > 200) throw new BusinessException(400, "关键词最多 200 个字符");
        int index = 0;
        for (String term : keyword.strip().split("[\\s,，、;；]+")) {
            if (term.isBlank()) continue;
            String name = "term" + index++;
            params.put(name, term);
            scope.append("""
                     AND (LOCATE(:%1$s,r.title)>0 OR LOCATE(:%1$s,r.keywords)>0 OR LOCATE(:%1$s,r.content)>0
                       OR EXISTS (SELECT 1 FROM regulation_article a
                           WHERE a.regulation_id=r.id AND LOCATE(:%1$s,a.content)>0))
                    """.formatted(name));
        }
        String metrics = """
                SELECT COUNT(*) AS total,COUNT(CASE WHEN %s THEN 1 END) AS missing_source,
                    COUNT(CASE WHEN %s THEN 1 END) AS missing_status,
                    COUNT(CASE WHEN %s THEN 1 END) AS missing_authority,
                    COUNT(CASE WHEN %s THEN 1 END) AS no_articles
                """.formatted(LINK, STATUS, ISSUER, EMPTY);
        var counts = db.queryForObject(metrics + scope, params, new DataClassRowMapper<>(Counts.class));
        var records = JdbcPages.select(db, Row.class, page, """
                r.id,r.title,r.law_type,r.issuing_authority,r.publish_date,r.effective_date,
                r.status,r.content,r.keywords,r.source_url,r.revision,
                (SELECT COUNT(*) FROM regulation_article a WHERE a.regulation_id=r.id) AS article_count
                """, scope + " AND " + ISSUES.get(issue), "r.publish_date DESC,r.id DESC", params);
        return new Result(counts, records);
    }
}
