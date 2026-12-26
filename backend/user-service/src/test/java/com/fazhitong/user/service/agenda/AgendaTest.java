package com.fazhitong.user.service.agenda;

import com.fazhitong.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class AgendaTest {
    private static final LocalDate DATE = LocalDate.of(2028, 2, 29);
    private static final Instant NOW = Instant.parse("2028-02-27T01:00:00Z");

    private static AgendaCalendar.Entry item(String title, String startTime, String endTime) {
        return new AgendaCalendar.Entry("EVENT", DATE, 7, title, startTime, endTime);
    }

    @Test
    void exportAndWeekQueriesExcludeDetailedFieldsBeforeTheyLeaveTheDatabase() {
        var scope = new AgendaAccess.Scope(4, "ADMIN", 8L, null, null, null);
        for (var source : AgendaSources.available(scope, "ALL")) {
            for (var projection : List.of(AgendaSources.Projection.REDACTED, AgendaSources.Projection.TITLED,
                    AgendaSources.Projection.COUNT, AgendaSources.Projection.GRID)) {
                var sql = source.select("1=1", projection, false);
                String fields = sql.substring(0, sql.indexOf(" FROM "));
                for (String name : List.of("note", "location", "assignee", "amount", "linked_title")) {
                    assertFalse(fields.contains(name), fields);
                }
                if (projection == AgendaSources.Projection.REDACTED) {
                    assertTrue(fields.contains("NULL AS title"));
                    assertFalse(fields.contains(source.title()));
                }
            }
        }
    }

    @Test
    void allDayEndsAtExclusiveNextDayAndOmitsPrivateFieldsByDefault() {
        String out = AgendaCalendar.write(List.of(item("私密安排", null, null)), 7, false, NOW);
        assertTrue(out.contains("DTSTART;VALUE=DATE:20280229\r\nDTEND;VALUE=DATE:20280301\r\n"));
        assertTrue(out.contains("CLASS:PRIVATE\r\nSUMMARY:法务日程\r\n"));
        assertTrue(out.endsWith("END:VCALENDAR\r\n"));
        assertFalse(out.contains("私密"));
    }

    @Test
    void timedExportsUseUtcAndFoldEscapedUtf8WithoutSplittingCharacters() {
        String title = "📅项目会议".repeat(12) + "\\,;\r\nEND:VEVENT\rATTENDEE:test";
        String out = AgendaCalendar.write(List.of(item(title, "00:15", "10:00")), 7, true, NOW);
        assertTrue(out.contains("DTSTART:20280228T161500Z\r\nDTEND:20280229T020000Z\r\n"));
        assertTrue(out.contains("DTSTAMP:20280227T010000Z\r\n"));
        assertFalse(out.contains("\r\nATTENDEE"));
        assertFalse(out.contains("私密"));
        for (String line : out.split("\r\n")) assertTrue(line.getBytes(StandardCharsets.UTF_8).length <= 75);
        String unfolded = out.replace("\r\n ", "");
        assertTrue(unfolded.contains("SUMMARY:" + "📅项目会议".repeat(12) + "\\\\\\,\\;\\nEND:VEVENT\\nATTENDEE:test"));
    }

    @Test
    void uidSurvivesReschedulingAndIsScopedToTheOwner() {
        String first = uid(7, "原日程", null, null);
        assertEquals(first, uid(7, "修改后", "11:30", "12:00"));
        assertNotEquals(first, uid(8, "原日程", null, null));
    }

    private String uid(long owner, String title, String start, String end) {
        return AgendaCalendar.write(List.of(item(title, start, end)), owner, false, NOW).lines()
                .filter(line -> line.startsWith("UID:")).findFirst().orElseThrow();
    }

    @Test
    void timeConflictSkipsOverlappingAndAdjacentBookingsAndKeepsTheDuration() {
        var existing = List.of(new AgendaOverlap.Slot("08:30", "09:00"), new AgendaOverlap.Slot("09:30", "10:30"),
                new AgendaOverlap.Slot("09:40", "10:15"), new AgendaOverlap.Slot("11:00", "11:45"),
                new AgendaOverlap.Slot("12:45", "13:00"));
        var report = assertThrows(AgendaOverlap.class, () -> AgendaOverlap.check("09:00", "10:00", existing)).report();
        assertEquals(2, report.count());
        assertEquals(existing.get(1), report.first());
        assertEquals(new AgendaOverlap.Slot("11:45", "12:45"), report.suggested());
        assertDoesNotThrow(() -> AgendaOverlap.check("09:00", "09:30", existing));
    }

    @Test
    void suggestionsNeverWrapToTheNextDay() {
        var existing = List.of(new AgendaOverlap.Slot("21:45", "22:30"));
        var report = assertThrows(AgendaOverlap.class, () -> AgendaOverlap.check("21:00", "22:30", existing)).report();
        assertNull(report.suggested());
    }

    @Test
    void validatesTimePairsAndMonths() {
        for (String[] times : new String[][]{{"09:00",null},{null,"10:00"},{"09:00","09:00"},
                {"24:00","25:30"},{"20:30","08:10"},{"18:65","19:30"}}) {
            assertThrows(BusinessException.class, () ->
                    new AgendaEvents.Input("会面", DATE, times[0], times[1], null, null, null, null).validate());
        }
        assertThrows(BusinessException.class, () ->
                new AgendaFilter("2028-03", DATE, "DAY", null, null, null, null, null).validate(DATE));
        assertEquals(YearMonth.of(2028, 2),
                new AgendaFilter(null, DATE, "DAY", null, null, null, null, null).validate(DATE));
    }
}
