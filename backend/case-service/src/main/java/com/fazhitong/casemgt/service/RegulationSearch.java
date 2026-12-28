package com.fazhitong.casemgt.service;

import com.fazhitong.casemgt.util.ArticleNumber;
import com.fazhitong.common.exception.BusinessException;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** The public and maintenance lists share the same filters and ordering before pagination. */
record RegulationSearch(String scope, String order, Map<String, Object> params,
                        List<String> terms, List<String> numbers) {
    // Shared by search, detail, comparison and citation resolution. A catalogue entry is not
    // by itself a statement of current legal validity.
    static final String OFFICIAL = "r.source_url LIKE 'https://flk.npc.gov.cn/detail?id=%'";
    static final String LABEL = """
            CASE WHEN r.status IN ('历史版本','已失效','已废止','失效','废止') THEN '历史版本'
                 WHEN r.effective_date>DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR),'%Y-%m-%d') THEN '尚未施行'
                 WHEN r.source_url LIKE 'https://flk.npc.gov.cn/detail?id=%' AND EXISTS (
                   SELECT 1 FROM regulation n WHERE n.title=r.title AND n.law_type=r.law_type
                   AND (r.law_type<>'地方性法规' OR r.issuing_authority=n.issuing_authority)
                   AND n.publish_date>r.publish_date AND n.source_url LIKE 'https://flk.npc.gov.cn/detail?id=%'
                   AND n.effective_date<>'' AND n.effective_date<=DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR),'%Y-%m-%d')
                 ) THEN '历史版本'
                 WHEN EXISTS (SELECT 1 FROM library_sync_item s
                   WHERE s.source_url=CONVERT(r.source_url USING ascii) AND s.state='changed') THEN '效力已变更'
            END
            """;

    static RegulationSearch of(String keyword, String lawType) {
        return of(keyword, lawType, null, false);
    }

    static RegulationSearch of(String keyword, String lawType, String edition, boolean titleOnly) {
        String issuer = null;
        String text = keyword == null ? "" : keyword.strip();
        if (text.startsWith("机关：") || text.startsWith("机关:")) {
            String[] parts = text.substring(3).strip().split("[\\s　]+", 2);
            issuer = parts[0];
            if (issuer.isBlank()) throw new BusinessException(400, "请输入发布机关");
            text = parts.length > 1 ? parts[1] : "";
        }
        ArticleNumber.Query query = ArticleNumber.query(text);
        List<String> terms = Arrays.stream(query.text().split("[\\s,，、;；]+"))
                .filter(t -> !t.isBlank()).distinct().toList();
        if (terms.size() > 12) throw new BusinessException(400, "最多同时检索 12 个关键词");
        List<String> numbers = query.number() == null ? List.of() : query.number().variants();
        var scope = new StringBuilder("FROM regulation r WHERE 1=1");
        var params = new HashMap<String, Object>();
        if (issuer != null) {
            scope.append(" AND LOCATE(:issuer,r.issuing_authority)>0");
            params.put("issuer", issuer);
        }
        if (lawType != null && !lawType.isBlank()) {
            scope.append(" AND r.law_type=:lawType");
            params.put("lawType", lawType.strip());
        }
        if (edition != null && !edition.isBlank()) {
            scope.append(switch (edition) {
                case "history" -> " AND (" + LABEL + ") IN ('历史版本','效力已变更')";
                case "recent" -> " AND COALESCE((" + LABEL + "),'') NOT IN ('历史版本','效力已变更')";
                default -> throw new BusinessException(400, "未知版本筛选方式");
            });
        }
        if (!numbers.isEmpty()) {
            scope.append(" AND EXISTS (SELECT 1 FROM regulation_article n"
                    + " WHERE n.regulation_id=r.id AND n.article_no IN (:numbers))");
            params.put("numbers", numbers);
        }
        // Bind all values. LOCATE leaves literal % and _ characters untouched.
        for (int i = 0; i < terms.size(); i++) {
            String name = "term" + i;
            String term = terms.get(i);
            params.put(name, term);
            if (!numbers.isEmpty() && terms.size() == 1
                    && term.matches(".*(?:法|法典|条例|公约|办法|规则|规定|细则|解释)$")) {
                // A named provision must not resolve to a different law that cites it.
                scope.append(" AND r.title IN (:term0, CONCAT('中华人民共和国',:term0))");
            } else if (titleOnly) {
                scope.append(" AND LOCATE(:").append(name).append(",r.title)>0");
            } else {
                scope.append("""
                         AND (LOCATE(:%1$s,r.title)>0 OR LOCATE(:%1$s,r.keywords)>0 OR LOCATE(:%1$s,r.content)>0
                           OR EXISTS (SELECT 1 FROM regulation_article a
                               WHERE a.regulation_id=r.id AND LOCATE(:%1$s,a.content)>0))
                        """.formatted(name));
            }
        }
        String order = "CASE WHEN (" + LABEL + ") IS NULL THEN 0 ELSE 1 END,r.publish_date DESC,r.id DESC";
        if (!terms.isEmpty()) {
            order = """
                    CASE WHEN r.title=:term0 THEN 0 WHEN r.title=CONCAT('中华人民共和国',:term0) THEN 1
                         WHEN LOCATE(:term0,r.title)>0 THEN 2
                         WHEN LOCATE(:term0,r.keywords)>0 THEN 3 ELSE 4 END,
                    """ + order;
        }
        return new RegulationSearch(scope.toString(), order, params, terms, numbers);
    }
}
