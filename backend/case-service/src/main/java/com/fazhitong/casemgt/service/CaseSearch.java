package com.fazhitong.casemgt.service;

import com.fazhitong.casemgt.util.ArticleNumber;
import com.fazhitong.common.exception.BusinessException;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Build one bound filter for count and rows. Rank the entire matching set before LIMIT. */
record CaseSearch(String scope, String order, String score, Map<String, Object> params) {
    static final String REFERENCE = "人民法院案例库参考案例（CaseReaderCN 整理版，待对照官方原文） ";
    private static final Pattern ENTRY = Pattern.compile("(?:入库编号[:：]?)?([0-9]{4}-[0-9]{2}-[0-9]-[0-9]{3}-[0-9]{3})");
    private static final String TITLE = "SUBSTRING_INDEX(c.abstract,CHAR(10),1)";
    private static final String[] FIELDS = {"cause_name", "court_name", "keywords", "abstract",
            "focus_points", "judgment_basis", "judgment_result", "full_text"};
    static final String DIRECTORY = """
            FROM library_sync_item WHERE published_on IS NOT NULL AND (
                (state='listed' AND (
                    (feed='jiangsu' AND source_url REGEXP '^https://www[.]jsfy[.]gov[.]cn/article/[0-9]+[.]html$')
                    OR (feed='ipc' AND source_url REGEXP '^https://ipc[.]court[.]gov[.]cn/zh-cn/news/view-[0-9]+[.]html$')))
                OR (state='ok' AND feed='guidance'
                    AND source_url REGEXP '^https://www[.]court[.]gov[.]cn/shenpan/xiangqing/[0-9]+[.]html$')
                OR ((state='ok' OR (state='review' AND review_reason='CASE_SPLIT')
                     OR (state='topic' AND feed='court' AND review_reason IN ('PRACTICE_TOPIC','IP_TOPIC'))) AND (
                    (feed='court' AND source_url REGEXP '^https://www[.]court[.]gov[.]cn/zixun/xiangqing/[0-9]+[.]html$')
                    OR (feed IN ('spp','procuratorial') AND source_url REGEXP
                        '^https://www[.]spp[.]gov[.]cn/([a-z0-9_]+/){1,4}[0-9]{6}/t[0-9]{8}_[0-9]+[.]shtml$'))))
            """;

    static CaseSearch of(String keyword, String cause, String court, String year, String law,
                         String level, String source, String sort) {
        var sql = new StringBuilder("FROM case_government c WHERE c.status=1");
        Map<String, Object> params = new HashMap<>();
        if (present(source)) {
            params.put("source", switch (source) {
                case "reference" -> REFERENCE + "%";
                case "guidance" -> "https://www.court.gov.cn/shenpan/xiangqing/%.html";
                case "court" -> "https://www.court.gov.cn/zixun/xiangqing/%.html#case-%";
                case "procuratorial" -> "https://www.spp.gov.cn/%.shtml#procuratorial-%";
                case "spp" -> "https://www.spp.gov.cn/%.shtml#case-%";
                default -> throw new BusinessException(400, "未知案例来源");
            });
            sql.append(" AND c.source LIKE :source");
        }
        if (present(cause)) {
            sql.append(" AND c.cause_name=:cause");
            params.put("cause", cause.strip());
        }
        if (present(court)) {
            sql.append(" AND LOCATE(:court,c.court_name)>0");
            params.put("court", court.strip());
        }
        if (present(year)) {
            sql.append(" AND c.case_year=:year");
            params.put("year", year.strip());
        }
        if (present(level)) {
            sql.append(switch (level.toUpperCase(Locale.ROOT)) {
                case "BASE" -> " AND c.court_name REGEXP '(基层|区|县|旗|市)人民法院$|互联网法院$|铁路运输法院$'";
                case "INTERMEDIATE" -> " AND c.court_name REGEXP '中级人民法院$|海事法院$|知识产权法院$'";
                case "SUPREME" -> " AND LOCATE('最高',c.court_name)>0";
                case "HIGH" -> " AND LOCATE('高级',c.court_name)>0";
                default -> throw new BusinessException(400, "未知法院层级");
            });
        }
        var weights = new ArrayList<String>();
        if (present(law)) citation(sql, params, law.strip(), "law");
        if (present(keyword)) {
            if (keyword.length() > 256) throw new BusinessException(400, "查询关键词最多 256 个字符");
            var entry = ENTRY.matcher(keyword.replaceAll("[\\s　]", "").replace('－', '-').replace('–', '-'));
            if (entry.matches()) {
                params.put("entry", REFERENCE + entry.group(1));
                sql.append(" AND c.source=:entry");
            } else if (keyword.contains("条") && ArticleNumber.query(keyword).number() != null) {
                citation(sql, params, keyword.strip(), "ref");
            } else {
                String normalized = keyword.replaceAll("(指导性?案例|检例)\\s*(第?)\\s*(\\d+)\\s*号", "$1$2$3号");
                for (String term : terms(normalized)) {
                    String name = "term" + weights.size();
                    params.put(name, term);
                    sql.append(" AND (");
                    for (int i = 0; i < FIELDS.length; i++) {
                        if (i > 0) sql.append(" OR ");
                        sql.append("LOCATE(:").append(name).append(",c.").append(FIELDS[i]).append(")>0");
                    }
                    sql.append(")");
                    weights.add("""
                            (CASE WHEN %1$s=:%2$s THEN 100 WHEN LOCATE(:%2$s,%1$s)=1 THEN 60
                             WHEN LOCATE(:%2$s,%1$s)>0 THEN 45 WHEN c.cause_name=:%2$s THEN 35
                             WHEN LOCATE(:%2$s,c.keywords)>0 OR LOCATE(:%2$s,c.cause_name)>0 THEN 24
                             WHEN LOCATE(:%2$s,c.judgment_basis)>0 OR LOCATE(:%2$s,c.focus_points)>0 THEN 15
                             WHEN LOCATE(:%2$s,c.abstract)>0 OR LOCATE(:%2$s,c.judgment_result)>0 THEN 8
                             ELSE 1 END)
                            """.formatted(TITLE, name));
                }
            }
        }
        String score = weights.isEmpty() ? "0" : String.join(" + ", weights);
        String order = switch (present(sort) ? sort : "relevance") {
            case "relevance" -> "score DESC,c.case_year DESC,c.id DESC";
            case "newest" -> "c.case_year DESC,c.id DESC";
            case "oldest" -> "c.case_year ASC,c.id ASC";
            default -> throw new BusinessException(400, "未知排序方式");
        };
        return new CaseSearch(sql.toString(), order, score, params);
    }

    static CaseSearch directory(String keyword, String feed, String year, String coverage) {
        var sql = new StringBuilder(DIRECTORY);
        if (present(coverage)) {
            sql.append(switch (coverage) {
                case "batch" -> " AND state<>'listed'";
                case "listed" -> " AND state='listed'";
                case "practice" -> " AND state='topic' AND review_reason='PRACTICE_TOPIC'";
                case "ip" -> " AND state='topic' AND review_reason='IP_TOPIC'";
                case "original" -> " AND state='review' AND review_reason='CASE_SPLIT'";
                default -> throw new BusinessException(400, "未知原文收录类型");
            });
        }
        Map<String, Object> params = new HashMap<>();
        if (present(feed)) {
            if (!List.of("ipc", "jiangsu", "guidance", "court", "spp", "procuratorial").contains(feed))
                throw new BusinessException(400, "未知原文索引来源");
            sql.append(" AND feed=:feed");
            params.put("feed", feed);
        }
        if (present(year)) {
            if (!year.matches("[12][0-9]{3}")) throw new BusinessException(400, "年份须为四位数字");
            sql.append(" AND YEAR(published_on)=:year");
            params.put("year", Integer.parseInt(year));
        }
        int i = 0;
        for (String term : terms(keyword)) {
            sql.append(" AND LOCATE(:term").append(i).append(",title)>0");
            params.put("term" + i++, term);
        }
        return new CaseSearch(sql.toString(), "published_on DESC,source_url DESC", "0", params);
    }

    private static List<String> terms(String text) {
        if (!present(text)) return List.of();
        if (text.length() > 256) throw new BusinessException(400, "查询关键词最多 256 个字符");
        var terms = Arrays.stream(text.strip().split("[\\s,，、;；]+")).filter(t -> !t.isBlank()).distinct().toList();
        if (terms.size() > 12) throw new BusinessException(400, "最多同时检索 12 个关键词");
        return terms;
    }

    private static boolean present(String s) {
        return s != null && !s.isBlank();
    }

    private static void citation(StringBuilder sql, Map<String, Object> params, String input, String key) {
        if (input.length() > 256) throw new BusinessException(400, "法条关键词最多 256 个字符");
        var query = ArticleNumber.query(input);
        if (query.number() == null) {
            params.put(key, input);
            sql.append((" AND (LOCATE(:%1$s,c.judgment_basis)>0 OR LOCATE(:%1$s,c.full_text)>0)").formatted(key));
            return;
        }
        String title = query.text().replaceFirst("^中华人民共和国", "");
        if (!title.isBlank()) {
            sql.append((" AND (LOCATE(:%1$sName,c.judgment_basis)>0 OR LOCATE(:%1$sName,c.full_text)>0)").formatted(key));
            params.put(key + "Name", title);
        }
        params.put(key, referencePattern(title, query.number()));
        sql.append((" AND (REGEXP_LIKE(c.judgment_basis,:%1$s) OR REGEXP_LIKE(c.full_text,:%1$s))").formatted(key));
    }

    static String referencePattern(String title, ArticleNumber number) {
        // A citation can contain a revision year and a list of articles, but not another law.
        String prefix = title.isBlank() ? "" : "(?:^|[《\\s，。；：、]|依照|根据|适用|违反|依据)(?:中华人民共和国)?"
                + Pattern.quote(title) + "(?:[（(][^()（）《》\\n]{1,24}[）)])?》?"
                + "(?:[（(][^()（）《》\\n]{1,24}[）)])?"
                + "[\\s、第0-9０-９一二三四五六七八九十百千零〇两条款项之（）()，,和及至与或]{0,160}?";
        return prefix + "(?:" + String.join("|", number.variants()) + ")"
                + (number.suffix() == 0 ? "(?!之)" : "(?![0-9０-９一二三四五六七八九十百千])");
    }
}
