package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Set;

import static com.fazhitong.common.db.BusinessNotice.*;
import static org.junit.jupiter.api.Assertions.*;

class BoardTaskTest {
    private BoardTask task(String stage, boolean open) {
        return new BoardTask(7, 1, 2, 3L, stage, open, null, 4);
    }

    @Test
    void invitationIsNotAnAccessGrant() {
        var t = task("OFFERED", false);
        assertEquals("ACTIVE", t.next(2, "ACCEPT"));
        assertEquals("DECLINED", t.next(2, "DECLINE"));
        assertFalse(t.participating(2));
        assertFalse(t.canRead(2, "BOTH"));
        assertFalse(t.canRead(3, "REVIEWER"));
        assertEquals(Set.of(1L,2L), t.recipients());
        for (long actor : new long[]{1,3,4})
            assertThrows(BusinessException.class, () -> t.next(actor, "ACCEPT"));
        assertThrows(BusinessException.class, () -> t.next(2, "SUBMIT"));
        assertThrows(BusinessException.class, () -> t.next(2, "NOTE"));
    }

    @Test
    void onlyTheReviewerCanDecideAndOnlyTheHandlerCanResubmit() {
        var t = task("REVIEW", true);
        for (long actor : new long[]{1,2,4}) {
            assertThrows(BusinessException.class, () -> t.next(actor, "APPROVE"));
            assertThrows(BusinessException.class, () -> t.next(actor, "RETURN"));
        }
        assertEquals("DONE", t.next(3, "APPROVE"));
        assertEquals("RETURNED", t.next(3, "RETURN"));
        assertEquals("REVIEW", task("RETURNED",true).next(2,"SUBMIT"));
        assertThrows(BusinessException.class, () -> task("RETURNED",true).next(3,"SUBMIT"));
        assertThrows(BusinessException.class, () -> task("REVIEW",true).next(2,"SUBMIT"));
        assertEquals(Set.of(1L,3L), t.dueRecipients());
        assertThrows(BusinessException.class, () -> t.checkVersion(3));
        assertDoesNotThrow(() -> t.checkVersion(4));
    }

    @Test
    void closedRecordsAndPrivateWorkStayWithTheirOwner() {
        for (String stage : BoardTask.CLOSED) {
            var t = task(stage, true);
            assertFalse(t.canRead(2,"HANDLER"));
            assertFalse(t.canRead(3,"BOTH"));
            assertTrue(t.canRead(1,"OWNER"));
            assertEquals(Set.of(1L),t.recipients());
            assertTrue(t.dueRecipients().isEmpty());
            assertThrows(BusinessException.class, () -> t.next(1,"REOPEN"));
        }
        var personal = new BoardTask(2, 2, 2, null, "ACTIVE", false, null, 1);
        assertEquals("DONE",personal.next(2,"SUBMIT"));
        assertEquals(Set.of(2L),personal.dueRecipients());
        assertThrows(BusinessException.class, () -> TaskMaterials.audience(personal, "REVIEWER"));
        assertTrue(task("DONE", true).dueRecipients().isEmpty());
        assertEquals("ACTIVE",task("DONE", true).next(1,"REOPEN"));
    }

    @Test
    void grantsApplyToOneRoleAtATime() {
        var t = task("REVIEW",true);
        assertFalse(t.canRead(4,"BOTH"));
        assertFalse(t.canRead(3,"HANDLER"));
        assertFalse(t.canRead(2,"REVIEWER"));
        assertTrue(t.canRead(3,"REVIEWER"));
        assertTrue(t.canRead(2,"HANDLER"));
        assertTrue(t.canRead(1,"OWNER"));
        assertFalse(t.canRead(2,"OWNER"));
        assertThrows(BusinessException.class, () -> TaskMaterials.audience(t,"PUBLIC"));
    }

    @Test
    void deadlinesUseCalendarDaysAndTheLatestApplicablePhase() {
        var today = LocalDate.of(2028,2,29);
        assertNull(TaskReminders.phase(today,null));
        assertNull(TaskReminders.phase(today,today.plusDays(4)));
        assertEquals(TASK_SOON, TaskReminders.phase(today,today.plusDays(3)));
        assertEquals(TASK_SOON, TaskReminders.phase(today,today.plusDays(1)));
        assertEquals(TASK_TODAY, TaskReminders.phase(today,today));
        assertEquals(TASK_LATE, TaskReminders.phase(today,today.minusDays(1)));
        assertThrows(BusinessException.class, () -> TaskBoard.date("2027-02-29"));
        assertThrows(BusinessException.class, () -> TaskBoard.date("0000-01-01"));
        assertEquals(today, TaskBoard.date("2028-02-29"));
        assertNull(TaskBoard.date(""));
    }

    @Test
    void encryptedFileEnvelopeAndAccountSizeLimitsAreChecked() {
        assertThrows(BusinessException.class, () -> StudioArchives.validate(new byte[256]));
        assertThrows(BusinessException.class, () -> StudioArchives.validate("FZT1".getBytes()));
        assertThrows(BusinessException.class, () -> StudioArchives.validate(new byte[StudioArchives.MAX_BYTES+1]));
    }
}
