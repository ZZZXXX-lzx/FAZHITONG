package com.fazhitong.user.service.agenda;

import com.fazhitong.common.exception.BusinessException;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Set;

public record AgendaFilter(String month, LocalDate day, String view, String kind, String keyword, Long caseId, Long contractId,
                           Long itemId) {
    private static final Set<String> VIEWS = Set.of("MONTH", "DAY", "WEEK", "OVERDUE", "UNDATED");
    private static final Set<String> KINDS = Set.of("ALL", "EVENT", "TASK", "BOARD", "OBLIGATION", "CONTRACT", "IP");

    public AgendaFilter {
        if (kind == null) kind = "ALL";
        if (view == null) view = "MONTH";
        keyword = keyword == null ? "" : keyword.strip();
    }

    YearMonth validate(LocalDate today) {
        if (!VIEWS.contains(view) || !KINDS.contains(kind) || keyword.length() > 100) {
            throw new BusinessException(400, "日程筛选条件无效");
        }
        if (itemId != null && (itemId < 1 || "ALL".equals(kind) || !"DAY".equals(view))) {
            throw new BusinessException(400, "定位单条提醒时请指定来源和日期");
        }
        YearMonth selected;
        try {
            selected = month == null ? YearMonth.from(today) : YearMonth.parse(month);
        } catch (DateTimeParseException e) {
            throw new BusinessException(400, "月份格式应为年和月，例如 2026-12");
        }
        if (selected.getYear() < 1000 || selected.getYear() > 9999 ||
                ("DAY".equals(view) && (day == null || !selected.equals(YearMonth.from(day))))) {
            throw new BusinessException(400, "请在当前月份选择日期");
        }
        return selected;
    }
}
