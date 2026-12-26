package com.fazhitong.casemgt.service;

import com.fazhitong.common.exception.BusinessException;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.ai.AiClient;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.casemgt.entity.CaseGovernment;
import com.fazhitong.casemgt.util.ArticleNumber;
import java.util.regex.Pattern;
import com.fazhitong.casemgt.mapper.CaseGovernmentMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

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

    public PageResult<CaseGovernment> search(String keyword, String causeName,
                                              String courtName, String caseYear,
                                              String lawArticle, String courtLevel,
                                              String sourceType, PageParam pageParam) {
        LambdaQueryWrapper<CaseGovernment> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(CaseGovernment::getStatus, 1);
        if (sourceType != null && !sourceType.isBlank()) {
            String pattern = switch (sourceType) {
                case "guidance" -> "https://www.court.gov.cn/shenpan/xiangqing/%.html";
                case "court" -> "https://www.court.gov.cn/zixun/xiangqing/%.html#case-%";
                case "procuratorial" -> "https://www.spp.gov.cn/%.shtml#procuratorial-%";
                case "spp" -> "https://www.spp.gov.cn/%.shtml#case-%";
                default -> throw new BusinessException(400, "未知案例来源");
            };
            wrapper.apply("source LIKE {0}", pattern);
        }
        // 多关键词（空格分隔）AND 召回：每个关键词需命中任一检索字段，关键词之间取交集
        List<String> terms = splitTerms(keyword);
        if (keyword != null && keyword.contains("条") && ArticleNumber.query(keyword).number() != null) {
            filterCitation(wrapper, keyword);
            terms = List.of();
        }
        for (String term : terms) {
            wrapper.and(w -> w
                    .like(CaseGovernment::getCauseName, term)
                    .or().like(CaseGovernment::getCourtName, term)
                    .or().like(CaseGovernment::getJudgmentBasis, term)
                    .or().like(CaseGovernment::getKeywords, term)
                    .or().like(CaseGovernment::getAbstractText, term)
                    .or().like(CaseGovernment::getFocusPoints, term)
                    .or().like(CaseGovernment::getFullText, term)
                    .or().like(CaseGovernment::getJudgmentResult, term));
        }
        if (causeName != null && !causeName.isBlank()) wrapper.eq(CaseGovernment::getCauseName, causeName);
        if (courtName != null && !courtName.isBlank()) wrapper.like(CaseGovernment::getCourtName, courtName);
        if (caseYear != null && !caseYear.isBlank()) wrapper.eq(CaseGovernment::getCaseYear, caseYear);
        // 法条筛选：匹配全文或判决依据
        if (lawArticle != null && !lawArticle.isBlank()) {
            filterCitation(wrapper, lawArticle);
        }
        // 法院层级筛选：按法院名称关键词匹配
        if (courtLevel != null && !courtLevel.isBlank()) {
            String prefix = levelPrefix(courtLevel);
            if ("BASE".equalsIgnoreCase(courtLevel)) {
                wrapper.apply("court_name REGEXP '(基层|区|县|旗|市)人民法院$|互联网法院$|铁路运输法院$'");
            } else if ("INTERMEDIATE".equalsIgnoreCase(courtLevel)) {
                wrapper.apply("court_name REGEXP '中级人民法院$|海事法院$|知识产权法院$'");
            } else if (prefix != null) {
                wrapper.like(CaseGovernment::getCourtName, prefix);
            }
        }

        wrapper.orderByDesc(CaseGovernment::getId);
        Page<CaseGovernment> page = caseMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);

        List<CaseGovernment> records = page.getRecords();
        markRetired(records);

        // Score results on current page for relevance ranking（多关键词，取各词命中次数之和）
        if (!terms.isEmpty()) {
            for (CaseGovernment cg : records) {
                double count = 0;
                for (String t : terms) {
                    count += countOccurrences(cg.getFullText(), t);
                    count += countOccurrences(cg.getAbstractText(), t);
                    count += countOccurrences(cg.getFocusPoints(), t);
                    count += countOccurrences(cg.getCauseName(), t);
                    count += countOccurrences(cg.getKeywords(), t);
                    count += countOccurrences(cg.getCourtName(), t);
                    count += countOccurrences(cg.getJudgmentBasis(), t);
                    count += countOccurrences(cg.getJudgmentResult(), t);
                }
                cg.setScore(count);
            }
            records.sort(Comparator.comparingDouble(
                    (CaseGovernment cg) -> cg.getScore() != null ? cg.getScore() : 0).reversed());
        } else {
            records.forEach(cg -> cg.setScore(0.0));
        }

        return PageResult.of(records, page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    private void filterCitation(LambdaQueryWrapper<CaseGovernment> wrapper, String input) {
        if (input.length() > 256) throw new BusinessException("法条关键词最多 256 个字符");
        ArticleNumber.Query query = ArticleNumber.query(input);
        if (query.number() == null) {
            wrapper.and(w -> w.like(CaseGovernment::getJudgmentBasis, input)
                    .or().like(CaseGovernment::getFullText, input));
            return;
        }
        // Match a citation in the same law segment, including lists such as 第7条、第10条.
        String title = query.text().replaceFirst("^中华人民共和国", "");
        String prefix = title.isBlank() ? "" : "(?:^|[《\\s，。；]|依照|根据)(?:中华人民共和国)?"
                + Pattern.quote(title) + "[^《。；;\\n]{0,160}";
        String pattern = prefix + "(?:" + String.join("|", query.number().variants()) + ")"
                + (query.number().suffix() == 0 ? "(?!之)" : "(?![0-9一二三四五六七八九十])");
        wrapper.and(w -> w.apply("REGEXP_LIKE(judgment_basis, {0})", pattern)
                .or().apply("REGEXP_LIKE(full_text, {0})", pattern));
    }

    /** 空白分隔多关键词，剔除空白项 */
    private List<String> splitTerms(String keyword) {
        if (keyword == null || keyword.isBlank()) {
            return java.util.Collections.emptyList();
        }
        if (keyword.length() > 256) throw new BusinessException("查询关键词最多 256 个字符");
        return Arrays.stream(keyword.trim().split("[\\s,，、;；]+"))
                .filter(t -> !t.isBlank())
                .collect(Collectors.toList());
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
                       COUNT(CASE WHEN source IN ('本地演示案例','SEED_REF') THEN 1 END) AS demo
                FROM case_government WHERE status=1
                """));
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

    /** 法院层级 → 法院名称关键词 */
    private String levelPrefix(String courtLevel) {
        switch (courtLevel.toUpperCase()) {
            case "SUPREME": return "最高";
            case "HIGH": return "高级";
            default: return null;
        }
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

    private int countOccurrences(String text, String keyword) {
        if (text == null || keyword.isEmpty()) return 0;
        int count = 0;
        int idx = 0;
        String lower = text.toLowerCase();
        while ((idx = lower.indexOf(keyword, idx)) != -1) {
            count++;
            idx += keyword.length();
        }
        return count;
    }
}
