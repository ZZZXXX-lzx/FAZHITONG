package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class BoardReviewTest {
    BoardTask task(String stage) {
        return new BoardTask(3, 1, 2, 5L, stage, !"OFFERED".equals(stage), null, 4);
    }

    @Test
    void trackingCanOnlyStartOnReturn() {
        assertTrue(BoardReviews.questions("RETURN", null).isEmpty());
        assertEquals(List.of("甲","乙"), BoardReviews.questions("RETURN", List.of(" 甲","乙")));
        for (var items : List.of(List.of("同一条"," 同一条"), List.of(" "), List.of("字".repeat(1001)), Collections.nCopies(13, "甲")))
            assertThrows(BusinessException.class, () -> BoardReviews.questions("RETURN", items));
        assertThrows(BusinessException.class, () -> BoardReviews.questions("NOTE", List.of("甲")));
    }

    @Test
    void onlyHandlerRepliesAndReviewerDecides() {
        var returned = task("RETURNED");
        var reviewing = task("REVIEW");
        assertEquals("ANSWERED", BoardReviews.next(returned, 2, "OPEN", "REPLY"));
        assertEquals("OPEN", BoardReviews.next(reviewing, 5, "ANSWERED", "REVISE"));
        assertEquals("RESOLVED", BoardReviews.next(reviewing, 5, "ANSWERED", "RESOLVE"));
        for (long actor : List.of(1L,2L,3L))
            assertThrows(BusinessException.class, () -> BoardReviews.next(reviewing, actor, "ANSWERED", "RESOLVE"));
        assertThrows(BusinessException.class, () -> BoardReviews.next(returned, 5, "ANSWERED", "RESOLVE"));
        assertThrows(BusinessException.class, () -> BoardReviews.next(returned, 2, "RESOLVED", "REPLY"));
    }

    @Test
    void timeEntryNeedsActiveAccessAndValidDayAndDuration() {
        var today = LocalDate.parse("2026-12-01");
        var row = new BoardEffort.Log(4, today.toString(), 1440, "");
        assertEquals(today, BoardEffort.validate(task("DONE"), 2, row, today));
        for (var stage : List.of("OFFERED","CANCELLED","DECLINED"))
            assertThrows(BusinessException.class, () -> BoardEffort.validate(task(stage), 2, row, today));
        assertThrows(BusinessException.class, () -> BoardEffort.validate(task("ACTIVE"), 3, row, today));
        assertThrows(BusinessException.class, () -> BoardEffort.validate(task("REVIEW"), 5, row, today.minusDays(1)));
        assertThrows(BusinessException.class, () -> BoardEffort.validate(task("DONE"), 5,
                new BoardEffort.Log(4, today.toString(), 1441, ""), today));
    }
}
