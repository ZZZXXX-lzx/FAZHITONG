package com.fazhitong.casemgt.service;

import com.fazhitong.casemgt.util.ArticleNumber;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** The public and maintenance lists share the same filters and ordering before pagination. */
record RegulationSearch(String scope, String order, Map<String, Object> params,
                        List<String> terms, List<String> numbers) {
    static RegulationSearch of(String keyword, String lawType) {
        ArticleNumber.Query query = ArticleNumber.query(keyword);
        List<String> terms = Arrays.stream(query.text().split("[\\s,，、;；]+"))
                .filter(t -> !t.isBlank()).distinct().toList();
        List<String> numbers = query.number() == null ? List.of() : query.number().variants();
        var scope = new StringBuilder("FROM regulation r WHERE 1=1");
        var params = new HashMap<String, Object>();
        if (lawType != null && !lawType.isBlank()) {
            scope.append(" AND r.law_type=:lawType");
            params.put("lawType", lawType.strip());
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
            } else {
                scope.append("""
                         AND (LOCATE(:%1$s,r.title)>0 OR LOCATE(:%1$s,r.keywords)>0 OR LOCATE(:%1$s,r.content)>0
                           OR EXISTS (SELECT 1 FROM regulation_article a
                               WHERE a.regulation_id=r.id AND LOCATE(:%1$s,a.content)>0))
                        """.formatted(name));
            }
        }
        String order = "r.publish_date DESC,r.id DESC";
        if (!terms.isEmpty()) {
            order = """
                    CASE WHEN r.title=:term0 THEN 0 WHEN r.title=CONCAT('中华人民共和国',:term0) THEN 1
                         WHEN LOCATE(:term0,r.title)>0 THEN 2
                         WHEN LOCATE(:term0,r.keywords)>0 THEN 3 ELSE 4 END,
                    """ + "CASE WHEN r.effective_date>DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR),'%Y-%m-%d')"
                    + " THEN 1 ELSE 0 END," + order;
        }
        return new RegulationSearch(scope.toString(), order, params, terms, numbers);
    }
}
