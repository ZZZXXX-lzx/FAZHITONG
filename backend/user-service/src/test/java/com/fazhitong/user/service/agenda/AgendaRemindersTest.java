package com.fazhitong.user.service.agenda;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.service.agenda.AgendaReminders.Change;
import com.fazhitong.user.service.agenda.AgendaSources.Projection;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class AgendaRemindersTest {
    private static final LocalDate TODAY = LocalDate.of(2028, 2, 28);
    private static final LocalDate TOMORROW = TODAY.plusDays(1);
    private static final LocalDate END = TODAY.plusDays(5);

    @Test
    void snoozeIsBoundedByTheDeadlineAndClearingRequiresAPreviousChoice() {
        for (var valid : List.of(new Change("IP", 1, 0, END, null, TOMORROW),
                new Change("TASK", 1, 2, END, TOMORROW, END),
                new Change("EVENT", 1, 1, END, TOMORROW, null))) {
            assertDoesNotThrow(() -> AgendaReminders.validate(valid, TODAY));
        }
        for (var invalid : List.of(new Change("ALL", 1, 1, END, null, TOMORROW),
                new Change("TASK", 0, 1, END, null, END),
                new Change("TASK", 2, -1, END, null, END),
                new Change("EVENT", 1, 1, END, null, null),
                new Change("EVENT", 1, 1, null, null, END),
                new Change("CONTRACT", 1, 1, END, null, TODAY),
                new Change("EVENT", 1, 1, END, null, END.plusDays(1)),
                new Change("OBLIGATION", 1, 2, TODAY.minusDays(1), null, TOMORROW))) {
            assertThrows(BusinessException.class, () -> AgendaReminders.validate(invalid, TODAY));
        }
    }

    @Test
    void itemFocusNeedsOneSourceADateInTheRequestedMonthAndAPositiveId() {
        var good = new AgendaFilter("2028-02", TOMORROW, "DAY", "EVENT", "", null, null, 1L);
        assertEquals(YearMonth.from(TODAY), good.validate(TODAY));
        for (var invalid : List.of(
                new AgendaFilter("2028-02", TOMORROW, "MONTH", "EVENT", "", null, null, 1L),
                new AgendaFilter("2028-02", TOMORROW, "DAY", "ALL", "", null, null, 1L),
                new AgendaFilter("2028-02", TOMORROW, "DAY", "EVENT", "", null, null, 0L),
                new AgendaFilter("2028-02", END, "DAY", "EVENT", "", null, null, 1L))) {
            assertThrows(BusinessException.class, () -> invalid.validate(TODAY));
        }
    }

    @Test
    void teamTasksUseTheActiveRoleOnlyOutsidePrivateCaseAndContractScopes() {
        var general = new AgendaAccess.Scope(4, "USER", null, null, null, null);
        var board = AgendaSources.available(general, "BOARD").get(0);
        assertTrue(board.actionable() && board.pendingTask());
        var sql = board.select("TRUE", Projection.ITEMS, true);
        for (String name : List.of("t.handler_id=:owner", "t.reviewer_id=:owner", "t.review_open=1",
                "t.stage='REVIEW'", "t.stage IN ('OFFERED','ACTIVE','RETURNED')")) assertTrue(sql.contains(name));
        for (String name : List.of("t.brief", "c.owner_id=:owner", "studio_material", "studio_task_event"))
            assertFalse(sql.contains(name));
        for (var context : List.of(new AgendaAccess.Scope(4, "LAWYER", null, 8L, null, null),
                new AgendaAccess.Scope(4, "ENTERPRISE", 5L, null, 8L, null)))
            assertThrows(BusinessException.class, () -> AgendaSources.available(context, "BOARD"));
    }

    @Test
    void roleBoundariesAndProjectionAreAppliedInSqlBeforePagination() {
        var member = new AgendaAccess.Scope(4, "USER", null, null, null, null);
        assertEquals(2, AgendaSources.available(member, "ALL").size());
        assertThrows(BusinessException.class, () -> AgendaSources.available(member, "TASK"));
        assertThrows(BusinessException.class, () -> AgendaSources.available(member, "CONTRACT"));
        var scope = new AgendaAccess.Scope(4, "ADMIN", 8L, null, null, null);
        var sources = AgendaSources.available(scope, "ALL");
        assertEquals(6, sources.size());
        for (var source : sources) {
            var sql = source.select(AgendaReminders.window(source), Projection.REMINDERS, false);
            var counts = source.select("TRUE", Projection.COUNT, false);
            assertTrue(sql.contains(":owner") || sql.contains(":workspace"));
            assertTrue(sql.contains("revision"));
            assertFalse(counts.contains(" AS title"));
            for (var field : List.of(".note", ".amount", ".location", ".assignee", ".phone", ".description")) {
                assertFalse(sql.contains(field), source.kind() + " should not select " + field);
            }
        }
    }
}
