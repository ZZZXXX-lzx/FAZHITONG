package com.fazhitong.user.service;

import com.fazhitong.common.db.BusinessNotice;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.service.NotificationService.Selection;
import com.fazhitong.user.service.ProfileReviews.Input;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class InboxTest {
    @Test
    void batchesLockDistinctIdsInTheSameOrderAndRequireAnExplicitReadState() {
        assertEquals(List.of(3L, 7L), new Selection(List.of(7L, 3L, 7L), false).checked());
        assertEquals(List.of(1L), new Selection(Collections.nCopies(100, 1L), true).checked());
        for (var invalid : List.of(new Selection(null, false), new Selection(List.of(), true),
                new Selection(Arrays.asList(1L, null), true), new Selection(List.of(0L), true),
                new Selection(List.of(1L), null), new Selection(Collections.nCopies(101, 1L), true))) {
            assertThrows(BusinessException.class, invalid::checked);
        }
    }

    @Test
    void rejectionRequiresAVisibleApplicantFacingReasonAndApprovalMayOmitIt() {
        assertNull(ProfileReviews.reason(1, null));
        assertNull(ProfileReviews.reason(1, new Input("  ")));
        assertEquals("需补正", ProfileReviews.reason(-1, new Input("　需补正 \n")));
        assertEquals(512, ProfileReviews.reason(1, new Input("字".repeat(512))).length());
        assertThrows(BusinessException.class, () -> ProfileReviews.reason(-1, null));
        assertThrows(BusinessException.class, () -> ProfileReviews.reason(-1, new Input(" \n　")));
        assertThrows(BusinessException.class, () -> ProfileReviews.reason(1, new Input("字".repeat(513))));
    }

    @Test
    void businessNoticesCannotBeSentOutsideTheChangeTransaction() {
        for (var notice : BusinessNotice.values()) {
            assertThrows(IllegalStateException.class, () -> notice.send(null, 42L, 7L));
        }
    }
}
