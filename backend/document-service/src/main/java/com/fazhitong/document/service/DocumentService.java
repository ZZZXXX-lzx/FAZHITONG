package com.fazhitong.document.service;

import com.fazhitong.common.exception.BusinessException;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;
import java.util.regex.Matcher;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.ai.AiClient;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.document.entity.DocumentTemplate;
import com.fazhitong.document.entity.DocumentRecord;
import com.fazhitong.document.entity.DocumentCategory;
import com.fazhitong.document.mapper.DocumentTemplateMapper;
import com.fazhitong.document.mapper.DocumentRecordMapper;
import com.fazhitong.document.mapper.DocumentCategoryMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class DocumentService {

    private static final String DRAFT_SYSTEM_PROMPT =
            "你是一位专业法律文书撰写助手。请根据用户给出的文书类型和需求描述，"
                    + "生成一份结构完整、格式规范、可直接使用的中文法律文书草稿，"
                    + "包含标题、当事人信息、正文、落款等必要要素，并在关键信息处用占位符提示补充。";

    private static final Pattern FIELD = Pattern.compile("\\$\\{([^{}]+)}|\\{\\{([^{}]+)}}");

    private final DocumentTemplateMapper templateMapper;
    private final DocumentRecordMapper recordMapper;
    private final DocumentCategoryMapper categoryMapper;

    public List<DocumentCategory> listCategories() {
        return categoryMapper.selectList(
                new LambdaQueryWrapper<DocumentCategory>().orderByAsc(DocumentCategory::getSort));
    }

    public PageResult<DocumentTemplate> listTemplates(String category, String keyword, PageParam pageParam, boolean includeInactive) {
        LambdaQueryWrapper<DocumentTemplate> wrapper = new LambdaQueryWrapper<>();
        if (category != null && !category.isBlank()) wrapper.eq(DocumentTemplate::getType, category);
        if (keyword != null && !keyword.isBlank()) wrapper.like(DocumentTemplate::getName, keyword);
        if (!includeInactive) wrapper.eq(DocumentTemplate::getStatus, 1);
        wrapper.orderByAsc(DocumentTemplate::getId);
        Page<DocumentTemplate> page = templateMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public DocumentTemplate getTemplate(Long id) {
        DocumentTemplate template = templateMapper.selectById(id);
        if (template == null || !Integer.valueOf(1).equals(template.getStatus())) {
            throw new BusinessException(404, "文书模板不存在或已下架");
        }
        return template;
    }

    static void validateTemplate(DocumentTemplate template) {
        if (template.getName() == null || template.getName().isBlank() || template.getName().length() > 128
                || template.getType() == null || template.getType().isBlank() || template.getType().length() > 64
                || template.getCategory() != null && template.getCategory().length() > 64) {
            throw new BusinessException("请填写模板名称和有效分类");
        }
        if (template.getStatus() != null && template.getStatus() != 0 && template.getStatus() != 1) {
            throw new BusinessException("模板状态有误");
        }
        validateContent(template.getContent());
        template.setCreateTime(null);
    }

    public DocumentTemplate createTemplate(DocumentTemplate template) {
        validateTemplate(template);
        template.setId(null);
        if (template.getStatus() == null) template.setStatus(1);
        templateMapper.insert(template);
        return template;
    }

    public DocumentTemplate updateTemplate(DocumentTemplate template) {
        validateTemplate(template);
        if (templateMapper.updateById(template) != 1) throw new BusinessException(404, "文书模板不存在");
        return templateMapper.selectById(template.getId());
    }

    public void updateTemplateStatus(Long id, int status) {
        if (status != 0 && status != 1) throw new BusinessException("模板状态有误");
        DocumentTemplate template = new DocumentTemplate();
        template.setId(id);
        template.setStatus(status);
        if (templateMapper.updateById(template) != 1) throw new BusinessException(404, "文书模板不存在");
    }

    static String fill(String template, Map<String, String> fields) {
        if (template == null) throw new BusinessException("模板缺少正文");
        return FIELD.matcher(template).replaceAll(match -> {
            String key = match.group(1) != null ? match.group(1) : match.group(2);
            String value = fields.get(key);
            return Matcher.quoteReplacement(value == null ? match.group() : value);
        });
    }

    private static void validateContent(String content) {
        if (content == null || content.isBlank() || content.getBytes(StandardCharsets.UTF_8).length > 65535) {
            throw new BusinessException("文书内容不能为空，且须在 65535 字节以内");
        }
    }

    public DocumentRecord generate(Long userId, Long templateId, Map<String, String> fields) {
        DocumentTemplate template = getTemplate(templateId);
        String content = fill(template.getContent(), fields);
        validateContent(content);
        DocumentRecord record = new DocumentRecord();
        record.setUserId(userId);
        record.setTemplateId(templateId);
        record.setDocName(template.getName());
        record.setData(content);
        record.setStatus(1);
        recordMapper.insert(record);
        return record;
    }

    /**
     * 保存一条 AI 起草草稿为文书记录（不入模板）。
     */
    public DocumentRecord saveDraft(Long userId, String docName, String content) {
        validateContent(content);
        if (docName != null && docName.length() > 255) throw new BusinessException("标题最多 255 个字符");
        DocumentRecord record = new DocumentRecord();
        record.setUserId(userId);
        record.setDocName(docName == null || docName.isBlank() ? "AI 起草文书" : docName);
        record.setTemplateId(null);
        record.setData(content);
        record.setStatus(1);
        recordMapper.insert(record);
        return record;
    }

    public boolean deleteRecord(Long id, Long userId) {
        int rows = recordMapper.delete(new LambdaQueryWrapper<DocumentRecord>()
                .eq(DocumentRecord::getId, id)
                .eq(DocumentRecord::getUserId, userId));
        return rows > 0;
    }

    public record Summary(Long id, String docName, Long templateId, LocalDateTime createTime) {}

    public PageResult<Summary> myRecords(Long userId, PageParam params) {
        int page = params.getPage();
        int size = params.getSize();
        Page<DocumentRecord> result = recordMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<DocumentRecord>()
                        .select(DocumentRecord::getId, DocumentRecord::getDocName,
                                DocumentRecord::getTemplateId, DocumentRecord::getCreateTime)
                        .eq(DocumentRecord::getUserId, userId)
                        .orderByDesc(DocumentRecord::getCreateTime).orderByDesc(DocumentRecord::getId));
        List<Summary> summaries = result.getRecords().stream()
                .map(r -> new Summary(r.getId(), r.getDocName(), r.getTemplateId(), r.getCreateTime()))
                .toList();
        return PageResult.of(summaries, result.getTotal(), page, size);
    }

    public DocumentRecord getRecord(Long id, Long userId) {
        DocumentRecord record = recordMapper.selectOne(new LambdaQueryWrapper<DocumentRecord>()
                .eq(DocumentRecord::getUserId, userId).eq(DocumentRecord::getId, id));
        if (record == null) throw new BusinessException(404, "文书记录不存在");
        return record;
    }

    public List<DocumentRecord> myRecords(Long userId) {
        return recordMapper.selectList(
                new LambdaQueryWrapper<DocumentRecord>()
                        .eq(DocumentRecord::getUserId, userId)
                        .orderByDesc(DocumentRecord::getCreateTime).orderByDesc(DocumentRecord::getId));
    }

    /**
     * AI 文书起草：优先调用大模型，未配置或失败时降级为从模板库智能匹配。
     */
    public record Draft(String content, String source) {}

    public Draft aiDraft(String type, String description) {
        if (description == null || description.isBlank() || description.length() > 10000
                || type == null || type.length() > 128) throw new BusinessException("请填写有效的文书类型及需求描述");
        String draft = null;
        if (AiClient.isEnabled()) {
            draft = AiClient.chat(DRAFT_SYSTEM_PROMPT, "文书类型：" + type + "\n需求描述：" + description);
        }
        if (draft != null && !draft.isBlank()) {
            return new Draft(draft, "AI");
        }
        // 降级：从模板库匹配最相关的模板
        String matched = matchTemplateDraft(type, description);
        if (matched != null) {
            return new Draft(matched, "TEMPLATE");
        }
        return new Draft(fallbackDraft(type, description), "RULE");
    }

    /**
     * 从模板库按文书类型与需求描述匹配最相关模板，返回模板内容（含占位符）。
     * 匹配策略：先按类型关键词匹配模板名称/分类，再按需求描述关键词兜底。
     */
    private String matchTemplateDraft(String type, String description) {
        List<DocumentTemplate> templates = templateMapper.selectList(
                new LambdaQueryWrapper<DocumentTemplate>().eq(DocumentTemplate::getStatus, 1));
        if (templates == null || templates.isEmpty()) {
            return null;
        }
        String query = (type == null ? "" : type) + " " + (description == null ? "" : description);
        String best = null;
        int bestScore = -1;
        for (DocumentTemplate t : templates) {
            int score = matchScore(query, t.getName()) * 3 + matchScore(query, t.getCategory());
            if (score > bestScore) {
                bestScore = score;
                best = t.getContent();
            }
        }
        if (best == null || best.isBlank() || bestScore <= 0) {
            return null;
        }
        return best;
    }

    /** 计算查询串与文本的匹配得分：命中关键词数量 */
    private int matchScore(String query, String text) {
        if (text == null || text.isBlank() || query == null || query.isBlank()) return 0;
        int score = 0;
        for (String term : query.split("[\\s，。、；：,.;:!?！？()（）]+")) {
            if (term.isBlank()) continue;
            if (text.contains(term)) score++;
            // 长词做二元切分提升命中
            if (term.length() >= 2) {
                for (int i = 0; i + 2 <= term.length(); i++) {
                    if (text.contains(term.substring(i, i + 2))) score++;
                }
            }
        }
        return score;
    }

    private String fallbackDraft(String type, String description) {
        String docType = (type == null || type.isBlank()) ? "法律文书" : type;
        return "【" + docType + "】\n\n"
                + "一、当事人信息\n  甲方：\n  乙方：\n\n"
                + "二、事实与理由\n  需求描述：" + (description == null ? "" : description) + "\n\n"
                + "三、请求事项\n  （请根据实际情况补充）\n\n"
                + "四、落款\n  具状人/签署方：\n  日期：____年__月__日";
    }
}
