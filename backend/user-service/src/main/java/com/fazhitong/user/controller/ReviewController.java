package com.fazhitong.user.controller;

import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.user.entity.Review;
import com.fazhitong.user.service.ReviewService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * 评价评分控制器
 */
@RestController
@RequestMapping("/user/review")
@RequiredArgsConstructor
public class ReviewController {

    private final ReviewService reviewService;

    /**
     * 提交评价
     */
    @PostMapping
    public ApiResult<Review> create(@RequestBody Review review, @RequestAttribute("authenticatedUserId") Long userId) {
        review.setId(null);
        review.setCreateTime(null);
        review.setUserId(userId);
        return ApiResult.success(reviewService.create(review));
    }

    /**
     * 查询某对象的评价列表（分页，status=1）
     */
    @Access(Access.Level.PUBLIC)
    @GetMapping("/list")
    public ApiResult<PageResult<Review>> list(
            @RequestParam String targetType,
            @RequestParam Long targetId,
            PageParam pageParam) {
        return ApiResult.success(reviewService.list(targetType, targetId, pageParam));
    }

    /**
     * 查询我的评价（分页）
     */
    @GetMapping("/my")
    public ApiResult<PageResult<Review>> my(
            @RequestAttribute("authenticatedUserId") Long userId,
            PageParam pageParam) {
        return ApiResult.success(reviewService.myReviews(userId, pageParam));
    }

    /**
     * 评价汇总（平均分+总数）
     */
    @Access(Access.Level.PUBLIC)
    @GetMapping("/summary")
    public ApiResult<Map<String, Object>> summary(
            @RequestParam String targetType,
            @RequestParam Long targetId) {
        return ApiResult.success(reviewService.summary(targetType, targetId));
    }

    /**
     * 管理员操作评价状态（隐藏/显示）
     */
    @Access(Access.Level.ADMIN)
    @PostMapping("/{id}/status")
    public ApiResult<Review> updateStatus(
            @PathVariable Long id,
            @RequestParam Integer status) {
        return ApiResult.success(reviewService.updateStatus(id, status));
    }
}
