package com.fazhitong.common.utils;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/** Calendar cut-off shared by case deadlines, contract obligations and IP reminders. */
public final class BusinessDate {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    private BusinessDate() {}

    public static LocalDate today() {
        return at(Instant.now());
    }

    static LocalDate at(Instant instant) {
        return instant.atZone(ZONE).toLocalDate();
    }
}
