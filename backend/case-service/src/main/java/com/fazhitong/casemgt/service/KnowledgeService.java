package com.fazhitong.casemgt.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.casemgt.entity.KnowledgeArticle;
import com.fazhitong.casemgt.entity.KnowledgeCategory;
import com.fazhitong.casemgt.mapper.KnowledgeArticleMapper;
import com.fazhitong.casemgt.mapper.KnowledgeCategoryMapper;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import com.fasterxml.jackson.annotation.JsonUnwrapped;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class KnowledgeService {

    private final KnowledgeCategoryMapper categoryMapper;
    private final KnowledgeArticleMapper articleMapper;

    /**
     * 查全部分类(status=1, orderByAsc sort)
     */
    public List<KnowledgeCategory> listCategories() {
        return categoryMapper.selectList(
                new LambdaQueryWrapper<KnowledgeCategory>()
                        .eq(KnowledgeCategory::getStatus, 1)
                        .orderByAsc(KnowledgeCategory::getSort));
    }

    /**
     * 分页查询文章(status=1, categoryId可选, keyword模糊搜索title/summary/tags；sort=hot 按浏览量降序，默认置顶+时间倒序)
     */
    public PageResult<KnowledgeArticle> listArticles(Long categoryId, String keyword, String sort, PageParam pageParam) {
        LambdaQueryWrapper<KnowledgeArticle> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(KnowledgeArticle::getStatus, 1);
        if (categoryId != null) {
            wrapper.eq(KnowledgeArticle::getCategoryId, categoryId);
        }
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w
                    .like(KnowledgeArticle::getTitle, keyword)
                    .or().like(KnowledgeArticle::getSummary, keyword)
                    .or().like(KnowledgeArticle::getTags, keyword));
        }
        if ("hot".equals(sort)) {
            wrapper.orderByDesc(KnowledgeArticle::getViewCount)
                   .orderByDesc(KnowledgeArticle::getCreateTime).orderByDesc(KnowledgeArticle::getId);
        } else {
            wrapper.orderByDesc(KnowledgeArticle::getIsTop)
                   .orderByDesc(KnowledgeArticle::getCreateTime).orderByDesc(KnowledgeArticle::getId);
        }

        Page<KnowledgeArticle> page = articleMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(),
                (int) page.getCurrent(), (int) page.getSize());
    }

    public record ArticleLink(Long id, String title, LocalDateTime createTime) {}
    public record ArticleDetail(@JsonUnwrapped KnowledgeArticle article, ArticleLink previous,
                                ArticleLink next, List<ArticleLink> related) {}

    public ArticleDetail getArticle(Long id) {
        KnowledgeArticle article = articleMapper.selectById(id);
        if (article == null || !Integer.valueOf(1).equals(article.getStatus())) {
            throw new BusinessException(404, "文章不存在或已下架");
        }
        ArticleLink previous = null, next = null;
        List<ArticleLink> related = new ArrayList<>(3);
        if (article.getCategoryId() != null) {
            for (var item : articleMapper.nearby(article.getCategoryId(), id)) {
                var link = new ArticleLink(item.id(), item.title(), item.createTime());
                if (item.direction() == -1) previous = link;
                if (item.direction() == 1) next = link;
                if (related.size() < 3) related.add(link);
            }
        }
        articleMapper.update(null, new LambdaUpdateWrapper<KnowledgeArticle>()
                .eq(KnowledgeArticle::getId, id)
                .setSql("view_count = COALESCE(view_count, 0) + 1"));
        article.setViewCount(article.getViewCount() == null ? 1 : article.getViewCount() + 1);
        return new ArticleDetail(article, previous, next, related);
    }

    /**
     * 等同listArticles但固定categoryId
     */
    public PageResult<KnowledgeArticle> listArticlesByCategory(Long categoryId, PageParam pageParam) {
        return listArticles(categoryId, null, null, pageParam);
    }

    /**
     * 管理员查询(不过滤status, orderByDesc createTime)
     */
    public PageResult<KnowledgeArticle> adminListArticles(String keyword, Integer status, PageParam pageParam) {
        LambdaQueryWrapper<KnowledgeArticle> wrapper = new LambdaQueryWrapper<>();
        if (status != null) {
            wrapper.eq(KnowledgeArticle::getStatus, status);
        }
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w
                    .like(KnowledgeArticle::getTitle, keyword)
                    .or().like(KnowledgeArticle::getSummary, keyword)
                    .or().like(KnowledgeArticle::getTags, keyword));
        }
        wrapper.orderByDesc(KnowledgeArticle::getCreateTime).orderByDesc(KnowledgeArticle::getId);

        Page<KnowledgeArticle> page = articleMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(),
                (int) page.getCurrent(), (int) page.getSize());
    }

    /**
     * 创建文章
     */
    public KnowledgeArticle createArticle(KnowledgeArticle article) {
        if (article.getStatus() == null) {
            article.setStatus(1);
        }
        if (article.getViewCount() == null) {
            article.setViewCount(0);
        }
        if (article.getIsTop() == null) {
            article.setIsTop(0);
        }
        articleMapper.insert(article);
        return article;
    }

    /**
     * 更新文章
     */
    public KnowledgeArticle updateArticle(KnowledgeArticle article) {
        KnowledgeArticle existing = articleMapper.selectById(article.getId());
        if (existing == null) {
            throw new BusinessException("文章不存在");
        }
        articleMapper.updateById(article);
        return article;
    }

    /**
     * 上下架
     */
    public void toggleStatus(Long id, Integer status) {
        KnowledgeArticle article = articleMapper.selectById(id);
        if (article == null) {
            throw new BusinessException("文章不存在");
        }
        article.setStatus(status);
        articleMapper.updateById(article);
    }
}
