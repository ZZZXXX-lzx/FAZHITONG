package com.fazhitong.user.service.agenda;

import com.fazhitong.common.exception.BusinessException;

import java.time.LocalTime;
import java.util.List;

/** Show the occupied time, never the title or the linked matter of another event. */
public final class AgendaOverlap extends BusinessException {
    public record Slot(String startTime, String endTime) {}
    public record Report(int count, Slot first, Slot suggested) {}
    private final Report report;

    private AgendaOverlap(Report report) {
        super(422, "已有安排占用该时段，请调整时间或确认仍要保存");
        this.report = report;
    }

    public Report report() { return report; }

    // Slots are ordered by start time. Keep the original duration, including when several bookings overlap.
    static void check(String start, String end, List<Slot> occupied) {
        int conflicts = 0;
        Slot first = null;
        int candidate = minute(start);
        int duration = minute(end) - candidate;
        for (Slot slot : occupied) {
            int begin = minute(slot.startTime());
            if (begin >= candidate + duration) break;
            if (slot.endTime().compareTo(start) <= 0) continue;
            if (slot.startTime().compareTo(end) < 0) {
                if (first == null) first = slot;
                conflicts++;
            }
            candidate = Math.max(candidate, minute(slot.endTime()));
        }
        if (conflicts == 0) return;
        Slot suggested = candidate + duration < 1440 ? new Slot(clock(candidate), clock(candidate + duration)) : null;
        throw new AgendaOverlap(new Report(conflicts, first, suggested));
    }

    private static int minute(String time) {
        return LocalTime.parse(time).toSecondOfDay() / 60;
    }

    private static String clock(int minutes) {
        return LocalTime.of(minutes / 60, minutes % 60).toString();
    }
}
