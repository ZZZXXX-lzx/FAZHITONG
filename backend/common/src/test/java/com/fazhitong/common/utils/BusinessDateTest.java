package com.fazhitong.common.utils;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;

class BusinessDateTest {
    @Test
    void remindersUseShanghaiMidnightAcrossYearBoundary() {
        var midnight = Instant.parse("2026-12-31T16:00:00Z");
        assertEquals(LocalDate.of(2026, 12, 31), BusinessDate.at(midnight.minusNanos(1)));
        assertEquals(LocalDate.of(2027, 1, 1), BusinessDate.at(midnight));
    }
}
