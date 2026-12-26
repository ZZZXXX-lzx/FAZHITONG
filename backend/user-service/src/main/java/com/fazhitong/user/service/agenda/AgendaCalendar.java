package com.fazhitong.user.service.agenda;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

final class AgendaCalendar {
    record Entry(String kind, LocalDate itemDate, long id, String title, String startTime, String endTime) {}

    private static final ZoneId LOCAL = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("uuuuMMdd'T'HHmmss'Z'", Locale.ROOT)
            .withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DATE = DateTimeFormatter.BASIC_ISO_DATE;

    private AgendaCalendar() {}

    private static String escape(String text) {
        return text.replace("\\", "\\\\").replace("\r\n", "\n").replace('\r', '\n')
                .replace("\n", "\\n").replace(";", "\\;").replace(",", "\\,")
                .replaceAll("[\\x00-\\x08\\x0B-\\x1F\\x7F]", "");
    }

    // RFC 5545 §3.1 counts UTF-8 octets, including the single leading space of a continuation line.
    private static void line(StringBuilder output, String value) {
        int bytes = 0;
        for (int i = 0; i < value.length();) {
            int cp = value.codePointAt(i);
            int size = cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
            if (bytes + size > 75) {
                output.append("\r\n ");
                bytes = 1;
            }
            output.appendCodePoint(cp);
            bytes += size;
            i += Character.charCount(cp);
        }
        output.append("\r\n");
    }

    static String write(List<Entry> rows, long owner, boolean includeTitles, Instant generatedAt) {
        var text = new StringBuilder();
        line(text, "BEGIN:VCALENDAR");
        line(text, "VERSION:2.0");
        line(text, "PRODID:-//FaZhiTong//Personal Agenda//ZH");
        line(text, "CALSCALE:GREGORIAN");
        for (var item : rows) {
            line(text, "BEGIN:VEVENT");
            var identity = "fzt:" + owner + ":" + item.kind() + ":" + item.id();
            var uid = UUID.nameUUIDFromBytes(identity.getBytes(StandardCharsets.UTF_8));
            line(text, "UID:" + uid + "@agenda.fazhitong.invalid");
            line(text, "DTSTAMP:" + UTC.format(generatedAt));
            LocalDate date = item.itemDate();
            if (item.startTime() == null) {
                line(text, "DTSTART;VALUE=DATE:" + DATE.format(date));
                if (!date.equals(LocalDate.of(9999, 12, 31))) {
                    line(text, "DTEND;VALUE=DATE:" + DATE.format(date.plusDays(1)));
                }
                line(text, "TRANSP:TRANSPARENT");
            } else {
                line(text, "DTSTART:" + UTC.format(date.atTime(LocalTime.parse(item.startTime())).atZone(LOCAL)));
                line(text, "DTEND:" + UTC.format(date.atTime(LocalTime.parse(item.endTime())).atZone(LOCAL)));
            }
            line(text, "CLASS:PRIVATE");
            line(text, "SUMMARY:" + (includeTitles ? escape(item.title()) : "法务日程"));
            line(text, "END:VEVENT");
        }
        line(text, "END:VCALENDAR");
        return text.toString();
    }
}
