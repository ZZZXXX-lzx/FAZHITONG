package com.fazhitong.casemgt.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fazhitong.common.db.JdbcPages;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.casemgt.entity.Regulation;
import com.fazhitong.casemgt.entity.RegulationArticle;
import com.fazhitong.casemgt.mapper.RegulationArticleMapper;
import com.fazhitong.casemgt.mapper.RegulationMapper;
import com.fazhitong.casemgt.dto.RegulationImportRow;
import com.fazhitong.casemgt.dto.ImportResult;
import com.fazhitong.casemgt.util.ArticleNumber;
import com.fazhitong.casemgt.util.RegulationSourceUrl;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class RegulationService {

    private final NamedParameterJdbcTemplate db;
    private final RegulationMapper regulationMapper;
    private final RegulationArticleMapper articleMapper;

    /**
     * 法规检索：多关键词（空格分隔）AND 召回——
     * 命中：标题/关键词/内容摘要，或任意条文的正文。
     * 返回时填充该法规的条文总数（articleCount）与命中的条文片段（matchArticles，最多3条）。
     */
    public PageResult<Regulation> search(String keyword, String lawType, String edition,
                                         boolean titleOnly, PageParam pageParam) {
        if (keyword != null && keyword.length() > 256) throw new BusinessException("查询关键词最多 256 个字符");
        RegulationSearch search = RegulationSearch.of(keyword, lawType, edition, titleOnly);
        var page = JdbcPages.select(db, Regulation.class, pageParam, """
                r.*, (SELECT COUNT(*) FROM regulation_article a WHERE a.regulation_id=r.id) AS article_count
                """, search.scope(), search.order(), search.params());
        List<Regulation> records = page.getList();
        labelEditions(records);
        if (!records.isEmpty() && ((!titleOnly && !search.terms().isEmpty()) || !search.numbers().isEmpty())) {
            List<Long> ids = records.stream().map(Regulation::getId).toList();
            var hits = matchArticles(ids, search.terms(), search.numbers());
            for (Regulation r : records) r.setMatchArticles(hits.getOrDefault(r.getId(), List.of()));
        }
        return page;
    }

    /** A numbered search must show the requested article, not other provisions citing it. */
    private Map<Long, List<RegulationArticle>> matchArticles(List<Long> regulationIds, List<String> terms,
                                                              List<String> numbers) {
        Map<Long, List<RegulationArticle>> result = new HashMap<>();
        LambdaQueryWrapper<RegulationArticle> aw = new LambdaQueryWrapper<>();
        aw.in(RegulationArticle::getRegulationId, regulationIds);
        if (!numbers.isEmpty()) {
            aw.in(RegulationArticle::getArticleNo, numbers);
        } else {
            aw.and(w -> {
                for (String term : terms) w.or().apply("LOCATE({0}, content) > 0", term);
            });
        }
        // 只取号与正文，浅列；按法规分组后截取前3
        for (RegulationArticle a : articleMapper.selectList(aw
                .select(RegulationArticle::getRegulationId, RegulationArticle::getArticleNo, RegulationArticle::getContent)
                .orderByAsc(RegulationArticle::getId))) {
            result.computeIfAbsent(a.getRegulationId(), k -> new ArrayList<>()).add(a);
        }
        result.replaceAll((k, v) -> v.size() > 3 ? v.subList(0, 3) : v);
        return result;
    }

    // Never rewrite the saved legal status or bookmarked text when another edition is published.
    private void labelEditions(List<Regulation> rows) {
        if (rows.isEmpty()) return;
        var byId = rows.stream().collect(java.util.stream.Collectors.toMap(Regulation::getId, r -> r));
        db.query("SELECT r.id," + RegulationSearch.LABEL + " AS edition_label FROM regulation r WHERE r.id IN (:ids)",
                Map.of("ids", byId.keySet()), (org.springframework.jdbc.core.RowCallbackHandler)
                rs -> byId.get(rs.getLong("id")).setEditionLabel(rs.getString("edition_label")));
    }

    private List<Regulation.Edition> editions(Regulation row) {
        if (row.getSourceUrl() == null || !row.getSourceUrl().startsWith("https://flk.npc.gov.cn/detail?id=")) {
            return List.of();
        }
        String sql = """
                SELECT r.id,r.publish_date,r.effective_date,r.status,
                  (SELECT COUNT(*) FROM regulation_article a WHERE a.regulation_id=r.id) AS article_count,
                """ + RegulationSearch.LABEL + " AS edition_label FROM regulation r WHERE " + RegulationSearch.OFFICIAL
                + " AND r.title=:title AND r.law_type=:type"
                + " AND (r.law_type<>'地方性法规' OR r.issuing_authority=:issuer)"
                + " ORDER BY r.publish_date DESC,r.id DESC";
        return db.query(sql, Map.of("title", row.getTitle(), "type", Objects.toString(row.getLawType(), ""),
                        "issuer", Objects.toString(row.getIssuingAuthority(), "")),
                new org.springframework.jdbc.core.DataClassRowMapper<>(Regulation.Edition.class));
    }

    // A missing local issuer cannot establish a relationship between same-title records.
    private static final String SERIES = """
        CASE WHEN r.law_type='地方性法规'
             THEN COALESCE(NULLIF(TRIM(r.issuing_authority),''),CONCAT('#',r.id))
             ELSE '' END
        """;

    public List<Map<String, Object>> timeline(Long id, String keyword) {
        if (id == null) {
            String word = keyword.strip();
            if (word.isEmpty() || word.length() > 100) throw new BusinessException(400, "请输入法规名称");
            return db.queryForList("""
                SELECT MAX(r.id) AS id,r.title,r.law_type AS lawType, %s AS issuer,COUNT(*) AS editions
                FROM regulation r WHERE LOCATE(:word,r.title)>0
                GROUP BY r.title,r.law_type,issuer
                ORDER BY CASE WHEN r.title=:word THEN 0 WHEN r.title=CONCAT('中华人民共和国',:word)
                              THEN 1 ELSE 2 END,CHAR_LENGTH(r.title),r.title,r.law_type,issuer LIMIT 51
                """.formatted(SERIES), Map.of("word",word));
        }
        if (id <= 0) throw new BusinessException(400, "法规编号无效");
        var rows = db.queryForList("""
            SELECT r.id,r.title,r.law_type AS lawType,r.issuing_authority AS issuingAuthority,
                   r.publish_date AS publishDate,r.effective_date AS effectiveDate,
                   r.source_url AS sourceUrl,r.status,r.revision,s.state AS sourceState,
                   s.checked_at AS checkedAt,
                   (SELECT COUNT(*) FROM regulation_article a WHERE a.regulation_id=r.id) AS articleCount,
                   %s AS editionLabel
            FROM regulation r JOIN regulation anchor
              ON r.title=anchor.title AND r.law_type <=> anchor.law_type AND (%s)=(%s)
            LEFT JOIN library_sync_item s ON s.source_url=CONVERT(r.source_url USING ascii)
            WHERE anchor.id=:id ORDER BY r.effective_date DESC,r.publish_date DESC,r.id DESC
            """.formatted(RegulationSearch.LABEL, SERIES, SERIES.replace("r.", "anchor.")), Map.of("id",id));
        if (rows.isEmpty()) throw new BusinessException(404, "未找到该法规");
        return rows;
    }

    private Regulation findStatute(String name) {
        // Avoid mapping a historical title such as 合同法 to 劳动合同法, or picking an arbitrary edition.
        String title = name.strip().replace('〈', '《').replace('〉', '》');
        List<Regulation> matches = regulationMapper.selectList(new LambdaQueryWrapper<Regulation>()
                .select(Regulation::getId, Regulation::getTitle, Regulation::getStatus)
                .in(Regulation::getTitle, title, "中华人民共和国" + title));
        labelEditions(matches);
        var eligible = matches.stream().filter(r -> r.getEditionLabel() == null)
                .filter(r -> r.getStatus() == null || !r.getStatus().matches(".*(失效|废止|历史版本|尚未施行).*"))
                .toList();
        return eligible.size() == 1 ? eligible.get(0) : null;
    }

    public Regulation getById(Long id) {
        Regulation result = regulationMapper.selectById(id);
        if (result != null) labelEditions(List.of(result));
        return result;
    }

    /** 法规详情（含全部条文） */
    public Regulation getDetail(Long id) {
        Regulation regulation = getById(id);
        if (regulation != null) {
            regulation.setArticles(listArticles(id));
            regulation.setEditions(editions(regulation));
        }
        return regulation;
    }

    public List<RegulationArticle> listArticles(Long regulationId) {
        List<RegulationArticle> articles = articleMapper.selectList(
                new LambdaQueryWrapper<RegulationArticle>()
                        .eq(RegulationArticle::getRegulationId, regulationId)
                        .orderByAsc(RegulationArticle::getId));
        // Upgraded articles retain bookmarked IDs, which are independent of their legal order.
        articles.sort(Comparator.comparingInt(a -> ArticleNumber.order(a.getArticleNo())));
        return articles;
    }

    // ---------- 法条引用解析（案例判决依据 → 法规库条文联动） ----------

    private static final Pattern LAW_REF = Pattern.compile("《((?:[^《》]|《[^《》]*》)+)》");
    private static final Pattern ART_REF = ArticleNumber.REFERENCE;

    /**
     * 解析一段"判决依据/法条引用"文本，返回可跳转的条文列表。
     * 识别格式如《中华人民共和国民法典》第五百七十七条、第五百八十五条……
     * 每条引用解析出法规标题、法规 id、条文号、条文正文（未收录则 matched=false）。
     */
    public List<Map<String, Object>> resolveRefs(String quote) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (quote == null || quote.isBlank()) {
            return out;
        }
        Matcher lm = LAW_REF.matcher(quote);
        String prevLaw = null;
        int prevEnd = 0;
        while (out.size() < 40 && lm.find()) {
            if (prevLaw != null) {
                resolveSegment(out, prevLaw, quote.substring(prevEnd, lm.start()));
            }
            prevLaw = lm.group(1);
            prevEnd = lm.end();
        }
        if (prevLaw != null) {
            resolveSegment(out, prevLaw, quote.substring(prevEnd));
        }
        // 保留原文中可能独立出现的引用：无书名号但形如"民法典第xxx条"
        if (out.isEmpty()) {
            resolveWithoutBook(out, quote);
        }
        return out.size() > 40 ? out.subList(0, 40) : out;
    }

    private void resolveSegment(List<Map<String, Object>> out, String lawName, String seg) {
        if (seg == null) return;
        Regulation reg = findStatute(lawName);
        Matcher am = ART_REF.matcher(seg);
        Set<String> seen = new LinkedHashSet<>();
        while (out.size() < 40 && am.find()) {
            String no = am.group();
            if (!seen.add(no)) continue;
            addRef(out, lawName, reg, no);
        }
    }

    private void addRef(List<Map<String, Object>> out, String lawName, Regulation reg, String no) {
        ArticleNumber number = ArticleNumber.query(no).number();
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("lawTitle", lawName);
        item.put("articleNo", no);
        if (reg != null) {
            item.put("regulationId", reg.getId());
            List<RegulationArticle> matches = articleMapper.selectList(
                    new LambdaQueryWrapper<RegulationArticle>()
                            .eq(RegulationArticle::getRegulationId, reg.getId())
                            .in(RegulationArticle::getArticleNo, number == null ? List.of(no) : number.variants())
                            .last("LIMIT 2"));
            RegulationArticle art = matches.size() == 1 ? matches.get(0) : null;
            if (art != null) {
                item.put("matched", true);
                item.put("content", art.getContent());
            } else {
                item.put("matched", false);
            }
        } else {
            item.put("matched", false);
        }
        out.add(item);
    }

    /** 无书名号引用（形如"民法典第三百四十条"）：尝试按"法律简称+第X条"解析 */
    private void resolveWithoutBook(List<Map<String, Object>> out, String quote) {
        String[] lines = quote.split("[；;，,、\n]+");
        for (String seg : lines) {
            if (out.size() >= 40) break;
            String trimmed = seg.trim();
            if (trimmed.isEmpty()) continue;
            // 找"第X条"前的名称片段
            java.util.regex.Matcher am0 = ART_REF.matcher(trimmed);
            if (!am0.find()) continue;
            String namePart = trimmed.substring(0, am0.start()).trim();
            if (namePart.length() < 2 || namePart.length() > 40) continue;
            namePart = namePart.replaceAll("^依据|根据|依照|按照", "").trim();
            Regulation reg = findStatute(namePart);
            if (reg == null) continue;
            for (String no : extractArticleNos(trimmed, namePart.length())) {
                if (out.size() >= 40) break;
                addRef(out, reg.getTitle(), reg, no);
            }
        }
    }

    private List<String> extractArticleNos(String seg, int from) {
        List<String> nos = new ArrayList<>();
        Matcher m = ART_REF.matcher(seg.substring(from));
        Set<String> seen = new LinkedHashSet<>();
        while (m.find()) {
            String no = m.group();
            if (seen.add(no)) nos.add(no);
        }
        return nos;
    }

    public Regulation create(Regulation regulation) {
        regulation.setSourceUrl(RegulationSourceUrl.normalize(regulation.getSourceUrl()));
        if (regulation.getStatus() == null) regulation.setStatus("");
        regulation.setId(null);
        regulation.setRevision(1);
        regulationMapper.insert(regulation);
        return regulation;
    }

    private BusinessException changed() {
        return new BusinessException(409, "法规或条文已变更，请刷新后重试");
    }

    private void requireRevision(Integer revision) {
        if (revision == null || revision < 1) throw new BusinessException(400, "请从最新的法规列表重新打开记录");
    }

    @Transactional
    public Regulation update(Regulation regulation) {
        requireRevision(regulation.getRevision());
        if (regulation.getId() == null) throw new BusinessException(400, "缺少法规编号");
        // Omitted fields stay null (MyBatis skips them); an explicit empty string clears the link.
        regulation.setSourceUrl(RegulationSourceUrl.normalize(regulation.getSourceUrl()));
        regulation.setCreateTime(null);
        int rows = regulationMapper.update(regulation, new LambdaUpdateWrapper<Regulation>()
                .eq(Regulation::getId, regulation.getId()).eq(Regulation::getRevision, regulation.getRevision())
                .setSql("revision=revision+1"));
        if (rows != 1) throw changed();
        return regulationMapper.selectById(regulation.getId());
    }

    @Transactional
    public void delete(Long id, Integer revision) {
        requireRevision(revision);
        if (regulationMapper.selectOne(new LambdaQueryWrapper<Regulation>()
                .select(Regulation::getId).eq(Regulation::getId, id).eq(Regulation::getRevision, revision)
                .last("FOR UPDATE")) == null) throw changed();
        articleMapper.delete(new LambdaQueryWrapper<RegulationArticle>()
                .eq(RegulationArticle::getRegulationId, id));
        regulationMapper.deleteById(id);
    }

    // Always lock the parent first. Even a change to a child must invalidate a pending delete of the entire law.
    private void touchParent(Long id) {
        if (regulationMapper.update(null, new LambdaUpdateWrapper<Regulation>()
                .eq(Regulation::getId, id).setSql("revision=revision+1")) != 1) {
            throw new BusinessException(404, "法规不存在或已删除");
        }
    }

    private Long lockArticleParent(Long id) {
        var current = articleMapper.selectById(id);
        if (current == null) throw changed();
        touchParent(current.getRegulationId());
        return current.getRegulationId();
    }

    @Transactional
    public void createArticle(RegulationArticle article) {
        touchParent(article.getRegulationId());
        article.setId(null);
        article.setRevision(1);
        articleMapper.insert(article);
    }

    @Transactional
    public void updateArticle(RegulationArticle article) {
        requireRevision(article.getRevision());
        Long parent = lockArticleParent(article.getId());
        article.setRegulationId(parent);
        article.setCreateTime(null);
        if (articleMapper.update(article, new LambdaUpdateWrapper<RegulationArticle>()
                .eq(RegulationArticle::getId, article.getId())
                .eq(RegulationArticle::getRegulationId, parent)
                .eq(RegulationArticle::getRevision, article.getRevision())
                .setSql("revision=revision+1")) != 1) throw changed();
        article.setRevision(article.getRevision() + 1);
    }

    @Transactional
    public void deleteArticle(Long articleId, Integer revision) {
        requireRevision(revision);
        Long parent = lockArticleParent(articleId);
        if (articleMapper.delete(new LambdaQueryWrapper<RegulationArticle>()
                .eq(RegulationArticle::getId, articleId)
                .eq(RegulationArticle::getRevision, revision)
                .eq(RegulationArticle::getRegulationId, parent)) != 1) throw changed();
    }

    /** 批量导入法规，支持每条法规内嵌 articles 条文列表 */
    @Transactional
    public int importRegulations(List<Regulation> list) {
        int count = 0;
        for (Regulation regulation : list) {
            regulation.setSourceUrl(RegulationSourceUrl.normalize(regulation.getSourceUrl()));
            if (regulation.getStatus() == null) regulation.setStatus("");
            List<RegulationArticle> articles = regulation.getArticles();
            regulation.setId(null);
            regulation.setArticles(null);
            regulation.setRevision(1);
            regulationMapper.insert(regulation);
            if (articles != null) {
                for (RegulationArticle article : articles) {
                    article.setId(null);
                    article.setRevision(1);
                    article.setRegulationId(regulation.getId());
                    articleMapper.insert(article);
                }
            }
            count++;
        }
        return count;
    }

    /** 表格/文件导入：按法规名称分组，新建或追加条文 */
    @Transactional
    public ImportResult importRows(List<RegulationImportRow> rows) {
        ImportResult result = new ImportResult();
        if (rows == null || rows.isEmpty()) {
            return result;
        }
        // 按法规名称分组（保持文件顺序）
        Map<String, List<RegulationImportRow>> grouped = new LinkedHashMap<>();
        for (RegulationImportRow row : rows) {
            if (row.getTitle() == null || row.getTitle().isBlank()) continue;
            row.setSourceUrl(RegulationSourceUrl.normalize(row.getSourceUrl()));
            grouped.computeIfAbsent(row.getTitle().trim(), k -> new ArrayList<>()).add(row);
        }

        for (Map.Entry<String, List<RegulationImportRow>> e : grouped.entrySet()) {
            List<RegulationImportRow> lawRows = e.getValue();
            RegulationImportRow first = lawRows.get(0);
            List<String> sourceUrls = lawRows.stream().map(RegulationImportRow::getSourceUrl)
                    .filter(url -> url != null && !url.isBlank()).distinct().toList();
            if (sourceUrls.size() > 1) {
                throw new IllegalArgumentException("同一法规存在不同原文链接，请核对：" + e.getKey());
            }

            // 解析出该法规的全部条文
            List<RegulationArticle> articles = new ArrayList<>();
            for (RegulationImportRow row : lawRows) {
                String body = row.getArticleContent();
                if (body == null || body.isBlank()) {
                    result.setSkipped(result.getSkipped() + 1);
                    continue;
                }
                body = body.trim();
                String no = row.getArticleNo();
                if (no != null && !no.isBlank()) {
                    articles.add(buildArticle(no.trim(), body));
                } else {
                    articles.addAll(splitArticles(body));
                }
            }

            Regulation existing = regulationMapper.selectOne(
                    new LambdaQueryWrapper<Regulation>().eq(Regulation::getTitle, e.getKey()));
            if (existing == null) {
                Regulation reg = buildRegulation(first);
                reg.setSourceUrl(sourceUrls.isEmpty() ? null : sourceUrls.get(0));
                reg.setId(null);
                regulationMapper.insert(reg);
                for (RegulationArticle a : articles) {
                    a.setId(null);
                    a.setRegulationId(reg.getId());
                    articleMapper.insert(a);
                }
                result.setCreatedRegulations(result.getCreatedRegulations() + 1);
                result.setProvisions(result.getProvisions() + articles.size());
            } else {
                if (!articles.isEmpty()) touchParent(existing.getId());
                for (RegulationArticle a : articles) {
                    a.setId(null);
                    a.setRegulationId(existing.getId());
                    articleMapper.insert(a);
                }
                result.setAppendedRegulations(result.getAppendedRegulations() + 1);
                result.setProvisions(result.getProvisions() + articles.size());
            }
        }
        return result;
    }

    private Regulation buildRegulation(RegulationImportRow row) {
        Regulation reg = new Regulation();
        reg.setTitle(row.getTitle());
        reg.setLawType(row.getLawType() == null ? "法律" : row.getLawType());
        reg.setIssuingAuthority(row.getIssuingAuthority());
        reg.setPublishDate(row.getPublishDate());
        reg.setEffectiveDate(row.getEffectiveDate());
        reg.setStatus(row.getStatus() == null ? "" : row.getStatus());
        reg.setKeywords(row.getKeywords());
        reg.setContent(row.getOverview());
        return reg;
    }

    private RegulationArticle buildArticle(String no, String body) {
        RegulationArticle a = new RegulationArticle();
        a.setArticleNo(no);
        a.setContent(body);
        return a;
    }

    private static final Pattern ARTICLE_HEAD = Pattern.compile("^(第[一二三四五六七八九十百千零0-9〇]+条(?:之[一二三四五六七八九十]+)?)(?=[\\s\u3000。，、：:；;．.~～-]|$)");

    /** 全文文本切条：仅当一行以"第X条"开头时视为新条文，避免正文中"第X条"引用被误切 */
    private List<RegulationArticle> splitArticles(String text) {
        List<RegulationArticle> out = new ArrayList<>();
        RegulationArticle cur = null;
        for (String raw : text.split("\r?\n")) {
            String t = raw.trim();
            if (t.isEmpty()) continue;
            Matcher m = ARTICLE_HEAD.matcher(t);
            if (m.find()) {
                cur = new RegulationArticle();
                cur.setArticleNo(m.group(1));
                cur.setContent(t.substring(m.group(1).length()).trim());
                out.add(cur);
            } else {
                if (cur == null) {
                    cur = new RegulationArticle();
                    cur.setArticleNo("");
                    cur.setContent("");
                    out.add(cur);
                }
                cur.setContent(cur.getContent() + (cur.getContent().isEmpty() ? "" : "\n") + t);
            }
        }
        boolean hasHead = out.stream().anyMatch(a -> a.getArticleNo() != null && !a.getArticleNo().isEmpty());
        if (!hasHead) {
            out.clear();
            RegulationArticle a = new RegulationArticle();
            a.setContent(text.trim());
            out.add(a);
        }
        return out;
    }
}
