package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class BoardTeamTest {
    private BoardTeam.Entry entry(String state) {
        return new BoardTeam.Entry(1L, 7L, 11L, "HANDLER", state, 3);
    }

    @Test
    void membersMustConsentAndReconfirmRoleChanges() {
        var invited = entry("INVITED");
        assertFalse(invited.eligible("HANDLER"));
        assertEquals("ACTIVE", invited.next(11, "ACCEPT", "HANDLER"));
        assertThrows(BusinessException.class, () -> invited.next(7, "ACCEPT", "HANDLER"));
        var active = entry("ACTIVE");
        assertTrue(active.eligible("HANDLER"));
        assertFalse(active.eligible("REVIEWER"));
        assertEquals("ACTIVE", active.next(7, "EDIT", "HANDLER"));
        assertEquals("INVITED", active.next(7, "EDIT", "BOTH"));
        assertThrows(BusinessException.class, () -> active.next(11, "EDIT", "BOTH"));
    }

    @Test
    void withdrawalsDisableAllNewAssignments() {
        var active = entry("ACTIVE");
        assertEquals("LEFT", active.next(11, "LEAVE", "HANDLER"));
        assertEquals("REMOVED", active.next(7, "REMOVE", "HANDLER"));
        for (String state : List.of("LEFT","DECLINED","REMOVED")) {
            var old = entry(state);
            assertFalse(old.eligible("HANDLER"));
            assertThrows(BusinessException.class, () -> old.next(11, "ACCEPT", "HANDLER"));
        }
    }

    @Test
    void boundsAndBatchKeyAreValidatedBeforeCreatingTasks() {
        var key = UUID.randomUUID().toString();
        var line = new BoardBatch.Line("模拟核对", "", null, 3L, null);
        var rows = Collections.nCopies(30, line);
        BoardBatch.validate(new BoardBatch.Request(key, null, "示例", rows));
        assertThrows(BusinessException.class, () -> BoardBatch.validate(new BoardBatch.Request("", 3L, null, rows)));
        assertThrows(BusinessException.class, () -> BoardBatch.validate(new BoardBatch.Request(key, 3L, null, List.of())));
        assertThrows(BusinessException.class, () -> BoardBatch.validate(new BoardBatch.Request(key, 3L, null, Collections.nCopies(31, line))));
        assertThrows(BusinessException.class, () -> BoardBatch.validate(new BoardBatch.Request(key, 3L, null, Collections.singletonList(null))));
    }
}
