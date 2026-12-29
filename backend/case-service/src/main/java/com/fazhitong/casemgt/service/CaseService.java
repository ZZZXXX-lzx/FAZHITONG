package com.fazhitong.casemgt.service;

import com.fazhitong.common.exception.BusinessException;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fazhitong.common.db.JdbcPages;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import com.fazhitong.common.ai.AiClient;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.casemgt.entity.CaseGovernment;
import com.fazhitong.casemgt.util.ArticleNumber;
import com.fazhitong.casemgt.mapper.CaseGovernmentMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class CaseService {

    private static final String FOCUS_SYSTEM =
            "你是法律案例分析师。请根据裁判文书内容提炼两个要点："
                    + "1）争议焦点；2）判决依据（法院援引的法条或裁判规则）。"
                    + "严格按 JSON 输出：{\"focus\":\"争议焦点\",\"basis\":\"判决依据\"}，"
                    + "不要输出多余文字，无法提炼的字段填空字符串。";

    private final CaseGovernmentMapper caseMapper;
    private final JdbcTemplate db;
    private final CaseSimilarity similarity = new CaseSimilarity(java.nio.file.Path.of(
            System.getenv().getOrDefault("CASE_INDEX", "../.runtime/case-lsa.bin")));

    public PageResult<CaseGovernment> search(String keyword, String causeName, String courtName, String caseYear,
                                              String lawArticle, String courtLevel, String sourceType,
                                              String sort, PageParam pageParam) {
        if ("semantic".equals(sort)) {
            var filter = CaseSearch.of(null, causeName, courtName, caseYear, lawArticle, courtLevel, sourceType, null);
            var ids = similarity.nearest(keyword);
            var params = new LinkedHashMap<>(filter.params());
            params.put("ids", ids.isEmpty() ? List.of(-1L) : ids);
            String issue = CaseSimilarity.issue(keyword);
            String order = "FIELD(c.id,:ids)";
            if (issue != null) {
                params.put("issue", issue);
                order = "(CONCAT_WS(' ',c.keywords,c.focus_points,c.abstract) REGEXP :issue) DESC," + order;
            }
            var results = JdbcPages.select(new NamedParameterJdbcTemplate(db), CaseGovernment.class, pageParam,
                    "c.*, c.abstract AS abstract_text, 0 AS score", filter.scope() + " AND c.id IN (:ids)",
                    order, params);
            markRetired(results.getList());
            return results;
        }
        var query = CaseSearch.of(keyword, causeName, courtName, caseYear, lawArticle, courtLevel, sourceType, sort);
        var page = JdbcPages.select(new NamedParameterJdbcTemplate(db), CaseGovernment.class, pageParam,
                "c.*, c.abstract AS abstract_text, " + query.score() + " AS score",
                query.scope(), query.order(), query.params());
        markRetired(page.getList());
        return page;
    }

    public record CaseLink(String feed, String title, String sourceUrl, String publishedOn,
                           String coverage, long linkedCount) {
        CaseLink counted(long count) {
            return new CaseLink(feed, title, sourceUrl, publishedOn,
                    count == 0 && "INDEXED".equals(coverage) ? "UNLINKED" : coverage, count);
        }
    }
    private static final String RECORDS = """
            FROM case_government c WHERE c.status=1
              AND (LOCATE('#',c.source)=0 OR c.source REGEXP '^[^#]+#(case|procuratorial)-[0-9a-f]{32}$')
            """;
    public record LinkedCase(long id, String title, String causeName, String caseYear) {}

    /** Resolve only already indexed official sources, never open a URL supplied by the caller. */
    @org.springframework.transaction.annotation.Transactional(readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public PageResult<LinkedCase> linkedCases(String sourceUrl, PageParam page) {
        if (sourceUrl == null || sourceUrl.isBlank() || sourceUrl.length() > 512)
            throw new BusinessException(400, "请选择已收录的发布原文");
        var feeds = db.queryForList("SELECT feed " + CaseSearch.DIRECTORY
                + " AND state='ok' AND source_url=?", String.class, sourceUrl);
        if (feeds.size() != 1) throw new BusinessException(404, "此原文暂无可关联的站内案例");
        // The same official bulletin can contain both guidance and typical cases.
        String scope = RECORDS + " AND CAST(SUBSTRING_INDEX(c.source,'#',1) AS BINARY)=CAST(:url AS BINARY)";
        return JdbcPages.select(new NamedParameterJdbcTemplate(db), LinkedCase.class, page,
                "id,LEFT(SUBSTRING_INDEX(abstract,CHAR(10),1),160) AS title,cause_name,case_year",
                scope, "id ASC", Map.of("url", sourceUrl));
    }

    @org.springframework.transaction.annotation.Transactional(readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public PageResult<CaseLink> links(String keyword, String feed, String year, String coverage, PageParam page) {
        var query = CaseSearch.directory(keyword, feed, year, coverage);
        var named = new NamedParameterJdbcTemplate(db);
        var result = JdbcPages.select(named, CaseLink.class, page,
                "feed,title,source_url,DATE_FORMAT(published_on,'%Y-%m-%d') AS published_on,"
                + " CASE WHEN state='ok' THEN 'INDEXED'"
                + " WHEN state='topic' AND review_reason='PRACTICE_TOPIC' THEN 'TOPIC_PRACTICE'"
                + " WHEN state='topic' AND review_reason='IP_TOPIC' THEN 'TOPIC_IP'"
                + " WHEN state='review' THEN 'ORIGINAL' ELSE 'LINK' END AS coverage,"
                + " 0 AS linked_count",
                query.scope(), query.order(), query.params());
        var urls = result.getList().stream().filter(link -> "INDEXED".equals(link.coverage()))
                .map(CaseLink::sourceUrl).toList();
        if (!urls.isEmpty()) {
            var counts = new LinkedHashMap<String, Long>();
            named.query("SELECT SUBSTRING_INDEX(c.source,'#',1) AS original,COUNT(*) " + RECORDS
                    + " AND SUBSTRING_INDEX(c.source,'#',1) IN (:urls) GROUP BY original,CAST(original AS BINARY)",
                    Map.of("urls", urls), rs -> { counts.put(rs.getString(1), rs.getLong(2)); });
            result.setList(result.getList().stream().map(link ->
                    link.counted(counts.getOrDefault(link.sourceUrl(), 0L))).toList());
        }
        return result;
    }

    /** 案例分维度聚合统计：总量 + 案由/法院 TOP + 年份分布 */
    public Map<String, Object> stats() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("total", caseMapper.selectCount(
                new LambdaQueryWrapper<CaseGovernment>().eq(CaseGovernment::getStatus, 1)));
        result.put("sourceCounts", db.queryForMap("""
                SELECT COUNT(CASE WHEN source LIKE 'https://www.court.gov.cn/shenpan/xiangqing/%.html' THEN 1 END) AS guidance,
                       COUNT(CASE WHEN source LIKE 'https://www.court.gov.cn/zixun/xiangqing/%.html#case-%' THEN 1 END) AS court,
                       COUNT(CASE WHEN source LIKE 'https://www.spp.gov.cn/%.shtml#case-%' THEN 1 END) AS spp,
                       COUNT(CASE WHEN source LIKE 'https://www.spp.gov.cn/%.shtml#procuratorial-%' THEN 1 END) AS procuratorial,
                       COUNT(CASE WHEN source LIKE ? THEN 1 END) AS `reference`,
                       COUNT(CASE WHEN source IN ('本地演示案例','SEED_REF') THEN 1 END) AS demo
                FROM case_government WHERE status=1
                """, CaseSearch.REFERENCE + "%"));
        result.put("linkCounts", db.queryForMap("""
                SELECT COUNT(CASE WHEN feed='jiangsu' THEN 1 END) AS jiangsu,
                       COUNT(CASE WHEN feed='ipc' THEN 1 END) AS ipc,
                       COUNT(CASE WHEN feed='guidance' THEN 1 END) AS guidance,
                       COUNT(CASE WHEN feed='court' THEN 1 END) AS court,
                       COUNT(CASE WHEN feed='spp' THEN 1 END) AS spp,
                       COUNT(CASE WHEN feed='procuratorial' THEN 1 END) AS procuratorial
                """ + CaseSearch.DIRECTORY));
        result.put("causeTop", groupCount("cause_name", 8));
        result.put("courtTop", groupCount("court_name", 8));
        result.put("yearDist", groupCount("case_year", 8));
        return result;
    }

    /** 对某列做分组计数，返回 [{name, count}]，按数量倒序 */
    private List<Map<String, Object>> groupCount(String column, int limit) {
        QueryWrapper<CaseGovernment> qw = new QueryWrapper<CaseGovernment>()
                .select(column + " as name", "count(*) as cnt")
                .eq("status", 1)
                .ne(column, "")
                .groupBy(column)
                .orderByDesc("cnt")
                .orderByAsc(column)
                .last("limit " + limit);
        List<Map<String, Object>> rows = caseMapper.selectMaps(qw);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Object nm = r.get("name");
            Object cnt = r.get("cnt");
            if (nm == null) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("name", nm);
            item.put("count", cnt == null ? 0L : ((Number) cnt).longValue());
            out.add(item);
        }
        return out;
    }

    private void markRetired(List<CaseGovernment> records) {
        if (records.stream().noneMatch(c -> c.getSource() != null && c.getSource().contains("/shenpan/"))) return;
        var retired = db.queryForList("SELECT source_url FROM library_sync_item WHERE state='retired'", String.class);
        for (var row : records) row.setRetired(retired.contains(row.getSource()));
    }

    public CaseGovernment getById(Long id) {
        CaseGovernment cg = caseMapper.selectById(id);
        if (cg == null || !Integer.valueOf(1).equals(cg.getStatus())) {
            throw new BusinessException(404, "案例不存在或已下架");
        }
        markRetired(List.of(cg));
        return cg;
    }

    /** 仅在用户主动请求时提炼，模型建议单独展示，禁止写回案卷原文。 */
    public Map<String, String> analyze(Long id) {
        CaseGovernment cg = getById(id);
        if (!AiClient.isEnabled()) throw new BusinessException(503, "尚未配置模型，请查看已录入的案例信息");
        if (cg.getFullText() == null || cg.getFullText().isBlank()) throw new BusinessException("案例未录入全文");
        String[] result = extractFocusAndBasis(cg.getFullText());
        if (result == null || result[0].isBlank() && result[1].isBlank()) {
            throw new BusinessException(503, "模型暂时未返回有效内容，请稍后重试");
        }
        return Map.of("focus", result[0], "basis", result[1]);
    }

    /** 提炼争议焦点与判决依据，返回 [focus, basis]，失败返回 null */
    private String[] extractFocusAndBasis(String fullText) {
        String raw = AiClient.chat(FOCUS_SYSTEM, fullText);
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            tools.jackson.databind.ObjectMapper mapper = new tools.jackson.databind.ObjectMapper();
            tools.jackson.databind.JsonNode node = mapper.readTree(raw.trim());
            String focus = node.path("focus").asString("");
            String basis = node.path("basis").asString("");
            return new String[]{focus, basis};
        } catch (Exception e) {
            return null;
        }
    }
}
