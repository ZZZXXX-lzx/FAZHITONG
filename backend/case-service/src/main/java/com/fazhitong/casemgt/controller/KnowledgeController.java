package com.fazhitong.casemgt.controller;

import com.fazhitong.common.security.Access;
import com.fazhitong.casemgt.entity.KnowledgeArticle;
import com.fazhitong.casemgt.entity.KnowledgeCategory;
import com.fazhitong.casemgt.service.KnowledgeService;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Access(Access.Level.ADMIN)
@RestController
@RequestMapping("/case/knowledge")
@RequiredArgsConstructor
public class KnowledgeController {

    private final KnowledgeService knowledgeService;

    /**
     * 分类列表
     */
    @Access(Access.Level.PUBLIC)
    @GetMapping("/categories")
    public ApiResult<List<KnowledgeCategory>> categories() {
        return ApiResult.success(knowledgeService.listCategories());
    }

    /**
     * 分页文章
     */
    @Access(Access.Level.PUBLIC)
    @GetMapping("/articles")
    public ApiResult<PageResult<KnowledgeArticle>> articles(
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String sort,
            PageParam pageParam) {
        return ApiResult.success(knowledgeService.listArticles(categoryId, keyword, sort, pageParam));
    }

    /**
     * 文章详情
     */
    @Access(Access.Level.PUBLIC)
    @GetMapping("/articles/{id}")
    public ApiResult<KnowledgeService.ArticleDetail> article(@PathVariable Long id) {
        return ApiResult.success(knowledgeService.getArticle(id));
    }

    @GetMapping("/admin/articles")
    public ApiResult<PageResult<KnowledgeArticle>> adminArticles(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Integer status, PageParam pageParam) {
        return ApiResult.success(knowledgeService.adminListArticles(keyword, status, pageParam));
    }

    /**
     * 创建文章
     */
    @PostMapping("/articles")
    public ApiResult<KnowledgeArticle> create(@RequestBody KnowledgeArticle article) {
        return ApiResult.success(knowledgeService.createArticle(article));
    }

    /**
     * 更新文章
     */
    @PutMapping("/articles/{id}")
    public ApiResult<KnowledgeArticle> update(@PathVariable Long id,
                                               @RequestBody KnowledgeArticle article) {
        article.setId(id);
        return ApiResult.success(knowledgeService.updateArticle(article));
    }

    /**
     * 上下架
     */
    @PostMapping("/articles/{id}/status")
    public ApiResult<Void> toggleStatus(@PathVariable Long id,
                                        @RequestParam Integer status) {
        knowledgeService.toggleStatus(id, status);
        return ApiResult.success();
    }
}
