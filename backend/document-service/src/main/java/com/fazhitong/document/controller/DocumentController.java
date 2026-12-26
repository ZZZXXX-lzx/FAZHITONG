package com.fazhitong.document.controller;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.document.entity.DocumentTemplate;
import com.fazhitong.document.entity.DocumentRecord;
import com.fazhitong.document.entity.DocumentCategory;
import com.fazhitong.document.service.DocumentService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/document")
@RequiredArgsConstructor
public class DocumentController {

    private final DocumentService documentService;

    @Access(Access.Level.PUBLIC)
    @GetMapping("/categories")
    public ApiResult<List<DocumentCategory>> listCategories() {
        return ApiResult.success(documentService.listCategories());
    }

    @Access(Access.Level.PUBLIC)
    @GetMapping("/templates")
    public ApiResult<PageResult<DocumentTemplate>> listTemplates(
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String keyword,
            PageParam pageParam) {
        return ApiResult.success(documentService.listTemplates(category, keyword, pageParam, false));
    }

    @Access(Access.Level.ADMIN)
    @GetMapping("/admin/templates")
    public ApiResult<PageResult<DocumentTemplate>> adminTemplates(
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String keyword, PageParam pageParam) {
        return ApiResult.success(documentService.listTemplates(category, keyword, pageParam, true));
    }

    @Access(Access.Level.PUBLIC)
    @GetMapping("/templates/{id}")
    public ApiResult<DocumentTemplate> getTemplate(@PathVariable Long id) {
        return ApiResult.success(documentService.getTemplate(id));
    }

    @Access(Access.Level.ADMIN)
    @PostMapping("/templates")
    public ApiResult<DocumentTemplate> createTemplate(@RequestBody DocumentTemplate template) {
        return ApiResult.success(documentService.createTemplate(template));
    }

    @Access(Access.Level.ADMIN)
    @PutMapping("/templates/{id}")
    public ApiResult<DocumentTemplate> updateTemplate(@PathVariable Long id, @RequestBody DocumentTemplate template) {
        template.setId(id);
        return ApiResult.success(documentService.updateTemplate(template));
    }

    @Access(Access.Level.ADMIN)
    @PostMapping("/templates/{id}/status")
    public ApiResult<Void> toggleTemplateStatus(@PathVariable Long id, @RequestParam int status) {
        documentService.updateTemplateStatus(id, status);
        return ApiResult.success();
    }

    @PostMapping("/generate")
    public ApiResult<DocumentRecord> generate(
            @RequestAttribute("authenticatedUserId") Long userId,
            @RequestParam Long templateId,
            @RequestBody Map<String, String> fields) {
        return ApiResult.success(documentService.generate(userId, templateId, fields));
    }

    @GetMapping("/records/page")
    public ApiResult<PageResult<DocumentService.Summary>> recordsPage(
            @RequestAttribute("authenticatedUserId") Long userId, PageParam page) {
        return ApiResult.success(documentService.myRecords(userId, page));
    }

    @GetMapping("/records/{id}")
    public ApiResult<DocumentRecord> record(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(documentService.getRecord(id, userId));
    }

    @GetMapping("/records")
    public ApiResult<List<DocumentRecord>> myRecords(@RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(documentService.myRecords(userId));
    }

    /**
     * 保存一条 AI 起草草稿为文书记录。
     */
    @PostMapping("/drafts")
    public ApiResult<DocumentRecord> saveDraft(@RequestBody Map<String, String> body, @RequestAttribute("authenticatedUserId") Long userId) {
        String docName = body.getOrDefault("docName", "AI 起草文书");
        String content = body.getOrDefault("content", "");
        return ApiResult.success(documentService.saveDraft(userId, docName, content));
    }

    /**
     * 删除一条本人生成的文书记录。
     */
    @DeleteMapping("/records/{id}")
    public ApiResult<Void> deleteRecord(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId) {
        boolean ok = documentService.deleteRecord(id, userId);
        if (!ok) throw new BusinessException(404, "文书记录不存在");
        return ApiResult.success();
    }

    /**
     * AI 文书起草（输入文书类型 + 需求描述，返回生成草稿）
     */
    @PostMapping("/ai-draft")
    public ApiResult<?> aiDraft(@RequestBody Map<String, String> body,
                                @RequestParam(defaultValue = "false") boolean includeSource) {
        String type = body.getOrDefault("type", "法律文书");
        String description = body.getOrDefault("description", "");
        DocumentService.Draft draft = documentService.aiDraft(type, description);
        return ApiResult.success(includeSource ? draft : draft.content());
    }
}
