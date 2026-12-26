package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.user.entity.Notification;
import com.fazhitong.user.service.NotificationService;
import com.fazhitong.user.service.agenda.AgendaReminders;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 消息通知控制器
 */
@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/notification")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;
    private final AgendaReminders reminders;

    public record Overview(long unread, long due) {}

    @GetMapping("/overview")
    public ApiResult<Overview> overview(@RequestAttribute("currentUser") CurrentUser user) {
        return ApiResult.success(new Overview(notificationService.unreadCount(user.id()), reminders.due(user)));
    }

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    @PostMapping("/mark")
    public ApiResult<Void> mark(@RequestAttribute("authenticatedUserId") Long userId,
            @RequestBody NotificationService.Selection selection) {
        notificationService.mark(userId, selection);
        return ApiResult.success();
    }

    /**
     * 分页查询通知列表
     */
    @GetMapping("/list")
    public ApiResult<PageResult<Notification>> list(
            @RequestAttribute("authenticatedUserId") Long userId,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) Integer isRead,
            PageParam pageParam) {
        return ApiResult.success(notificationService.list(userId, type, isRead, pageParam));
    }

    /**
     * 查询未读通知数量
     */
    @GetMapping("/unread-count")
    public ApiResult<Long> unreadCount(@RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(notificationService.unreadCount(userId));
    }

    /**
     * 标记单条通知为已读
     */
    @PostMapping("/read/{id}")
    public ApiResult<Void> markAsRead(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId) {
        notificationService.mark(userId, new NotificationService.Selection(List.of(id), true));
        return ApiResult.success();
    }

    /**
     * 标记用户所有通知为已读
     */
    @PostMapping("/read-all")
    public ApiResult<Void> markAllAsRead(@RequestAttribute("authenticatedUserId") Long userId) {
        notificationService.markAllAsRead(userId);
        return ApiResult.success();
    }

    /**
     * 创建通知（内部调用）
     */
    @Access(Access.Level.ADMIN)
    @PostMapping
    public ApiResult<Notification> create(@RequestBody Notification notification) {
        return ApiResult.success(notificationService.create(notification));
    }

    /**
     * 删除通知
     */
    @DeleteMapping("/{id}")
    public ApiResult<Void> delete(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId) {
        notificationService.delete(id, userId);
        return ApiResult.success();
    }
}
