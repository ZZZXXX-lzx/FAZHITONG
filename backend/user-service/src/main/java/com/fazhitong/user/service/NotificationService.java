package com.fazhitong.user.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.db.BusinessNotice;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.entity.Notification;
import com.fazhitong.user.mapper.NotificationMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class NotificationService {
    private final NotificationMapper notifications;

    public record Selection(List<Long> ids, Boolean read) {
        List<Long> checked() {
            if (read == null || ids == null || ids.isEmpty() || ids.size() > 100
                    || ids.stream().anyMatch(id -> id == null || id < 1)) {
                throw new BusinessException(400, "请选择 1 至 100 条消息和目标阅读状态");
            }
            return ids.stream().distinct().sorted().toList();
        }
    }

    public PageResult<Notification> list(Long userId, String type, Integer isRead, PageParam params) {
        if (isRead != null && isRead != 0 && isRead != 1) throw new BusinessException(400, "未知阅读状态");
        var filter = new LambdaQueryWrapper<Notification>()
                .eq(Notification::getUserId, userId)
                .eq(type != null && !type.isBlank(), Notification::getType, type)
                .eq(isRead != null, Notification::getIsRead, isRead)
                .orderByAsc(Notification::getIsRead)
                .orderByDesc(Notification::getCreateTime).orderByDesc(Notification::getId);
        Page<Notification> records = notifications.selectPage(new Page<>(params.getPage(), params.getSize()), filter);
        return PageResult.of(records.getRecords(), records.getTotal(), params.getPage(), params.getSize());
    }

    public long unreadCount(Long userId) {
        return notifications.selectCount(new LambdaQueryWrapper<Notification>()
                .eq(Notification::getUserId, userId).eq(Notification::getIsRead, 0));
    }

    /** Lock the visible selection before updating. A stale or mixed-owner batch must change nothing. */
    @Transactional
    public void mark(Long userId, Selection selection) {
        List<Long> ids = selection.checked();
        List<Notification> rows = notifications.selectList(new LambdaQueryWrapper<Notification>()
                .select(Notification::getId).eq(Notification::getUserId, userId)
                .in(Notification::getId, ids).orderByAsc(Notification::getId).last("FOR UPDATE"));
        if (rows.size() != ids.size()) throw new BusinessException(404, "消息已移除或不可用，请刷新");
        notifications.update(null, new LambdaUpdateWrapper<Notification>()
                .eq(Notification::getUserId, userId).in(Notification::getId, ids)
                .set(Notification::getIsRead, selection.read() ? 1 : 0));
    }

    public void markAllAsRead(Long userId) {
        notifications.update(null, new LambdaUpdateWrapper<Notification>()
                .eq(Notification::getUserId, userId).eq(Notification::getIsRead, 0)
                .set(Notification::getIsRead, 1));
    }

    public Notification create(Notification notification) {
        if (notification.getUserId() == null || notification.getUserId() < 1
                || notification.getTitle() == null || notification.getTitle().isBlank()
                || notification.getTitle().length() > 256) {
            throw new BusinessException(400, "请指定接收账号并填写不超过 256 字的标题");
        }
        String type = notification.getType();
        type = type == null || type.isBlank() ? "SYSTEM" : type.strip();
        if (type.length() > 32 || type.toUpperCase(Locale.ROOT).startsWith(BusinessNotice.PREFIX)) {
            throw new BusinessException(400, "此类型只允许由相应业务生成");
        }
        notification.setId(null);
        notification.setCreateTime(null);
        notification.setIsRead(0);
        notification.setType(type);
        notifications.insert(notification);
        return notification;
    }

    public void delete(Long id, Long userId) {
        int removed = notifications.delete(new LambdaQueryWrapper<Notification>()
                .eq(Notification::getId, id).eq(Notification::getUserId, userId));
        if (removed != 1) throw new BusinessException(404, "消息不存在或已移除");
    }
}
