package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashSet;
import java.util.Objects;
import java.util.Set;

/** Authorization is tied to the task, never to the case name, the client or a notification link. */
record BoardTask(long id, long owner, long handler, Long reviewer, String stage,
                 boolean reviewOpen, LocalDate due, int revision, boolean handlerSealed, boolean reviewerSealed) {
    BoardTask(long id, long owner, long handler, Long reviewer, String stage,
              boolean reviewOpen, LocalDate due, int revision) {
        this(id, owner, handler, reviewer, stage, reviewOpen, due, revision, false, false);
    }

    static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    static final Set<String> WORKING = Set.of("ACTIVE", "RETURNED");
    static final Set<String> CLOSED = Set.of("DECLINED", "CANCELLED");

    boolean closed() {
        return CLOSED.contains(stage);
    }

    boolean participating(long user) {
        if (owner == user) return true;
        return !closed() && (handler == user && !handlerSealed && !"OFFERED".equals(stage)
                || Objects.equals(reviewer, user) && reviewOpen && !reviewerSealed);
    }

    boolean canRead(long user, String audience) {
        if (user == owner) return true;
        if (!participating(user)) return false;
        return switch (audience) {
            case "HANDLER" -> user == handler;
            case "REVIEWER" -> Objects.equals(user, reviewer);
            case "BOTH" -> true;
            default -> false;
        };
    }

    Set<Long> recipients() {
        Set<Long> people = new LinkedHashSet<>();
        people.add(owner);
        if (!closed()) {
            if (!handlerSealed) people.add(handler);
            if (reviewOpen && !reviewerSealed) people.add(reviewer);
        }
        return people;
    }

    Set<Long> dueRecipients() {
        Set<Long> people = new LinkedHashSet<>();
        if (!closed() && !"DONE".equals(stage)) {
            people.add(owner);
            people.add("REVIEW".equals(stage) ? reviewer : handler);
        }
        return people;
    }

    String next(long user, String action) {
        if ((handlerSealed && user == handler) || (reviewerSealed && Objects.equals(user, reviewer)))
            throw BoardStore.missing();
        if ("REOPEN".equals(action) && user == owner && (handlerSealed || reviewerSealed))
            throw new BusinessException(409, "本任务已关闭部分成员访问，继续办理请另建任务");
        boolean assigned = handler == user && "OFFERED".equals(stage);
        boolean processing = handler == user && WORKING.contains(stage);
        boolean reviewing = Objects.equals(reviewer, user) && handler != user && "REVIEW".equals(stage);
        String next = switch (action) {
            case "ACCEPT" -> assigned ? "ACTIVE" : null;
            case "DECLINE" -> assigned ? "DECLINED" : null;
            case "SUBMIT" -> processing ? reviewer == null ? "DONE" : "REVIEW" : null;
            case "APPROVE" -> reviewing ? "DONE" : null;
            case "RETURN" -> reviewing ? "RETURNED" : null;
            case "REOPEN" -> user == owner && "DONE".equals(stage) ? "ACTIVE" : null;
            case "CANCEL" -> user == owner && !closed() ? "CANCELLED" : null;
            case "RESCHEDULE" -> user == owner && !closed() && !"DONE".equals(stage) ? stage : null;
            case "NOTE" -> participating(user) && !closed() && !"DONE".equals(stage) ? stage : null;
            default -> throw new BusinessException(400, "未知任务操作");
        };
        if (next == null) throw new BusinessException(403, "当前账号或办理阶段不允许此操作");
        return next;
    }

    void checkVersion(int expected) {
        if (revision != expected) throw new BusinessException(409, "其他设备或成员已更新任务，请刷新后核对");
    }
}
