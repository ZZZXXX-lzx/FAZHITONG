package com.fazhitong.user.controller;

import jakarta.validation.Valid;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.user.entity.Feedback;
import com.fazhitong.user.service.FeedbackService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/**
 * 意见反馈控制器
 */
@RestController
@RequestMapping("/user/feedback")
@RequiredArgsConstructor
public class FeedbackController {

    private final FeedbackService feedbackService;
    public record ReplyInput(String reply) {}

    /**
     * 提交反馈
     */
    @PostMapping
    public ApiResult<Feedback> create(@Valid @RequestBody Feedback feedback, @RequestAttribute("authenticatedUserId") Long userId) {
        feedback.setId(null);
        feedback.setCreateTime(null);
        feedback.setUserId(userId);
        return ApiResult.success(feedbackService.create(feedback));
    }

    /**
     * 我的反馈（分页）
     */
    @GetMapping("/my")
    public ApiResult<PageResult<Feedback>> my(
            @RequestAttribute("authenticatedUserId") Long userId,
            PageParam pageParam) {
        return ApiResult.success(feedbackService.myFeedbacks(userId, pageParam));
    }

    @GetMapping("/my/{id}")
    public ApiResult<Feedback> myDetail(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(feedbackService.myDetail(id, userId));
    }

    /**
     * 管理员查看所有反馈（分页，可按状态筛选）
     */
    @Access(Access.Level.ADMIN)
    @GetMapping("/list")
    public ApiResult<PageResult<Feedback>> list(
            @RequestParam(required = false) Integer status,
            @RequestParam(required = false) String type,
            PageParam pageParam) {
        return ApiResult.success(feedbackService.list(status, type, pageParam));
    }

    /**
     * 管理员回复反馈（同时设置status=1, replyTime=now）
     */
    @Access(Access.Level.ADMIN)
    @PostMapping("/{id}/reply")
    public ApiResult<Feedback> reply(
            @PathVariable Long id,
            @RequestBody(required = false) ReplyInput body,
            @RequestParam(required = false) String reply) {
        return ApiResult.success(feedbackService.reply(id, body == null ? reply : body.reply()));
    }
}
