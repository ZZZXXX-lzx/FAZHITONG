package com.fazhitong.contract.service;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.contract.entity.EnterpriseContract;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

class ContractWorkspaceTest {
    private final ContractWorkspace workspace = new ContractWorkspace(null, null);

    @Test
    void validateMetadataBeforeWriting() {
        var input = new EnterpriseContract();
        input.setTitle("  ");
        assertThrows(BusinessException.class, () -> workspace.create(1L, 2L, input));
        input.setTitle("合同");
        input.setSignDate(LocalDate.of(2026, 6, 5));
        input.setExpireDate(input.getSignDate().minusDays(1));
        assertThrows(BusinessException.class, () -> workspace.create(1L, 2L, input));
    }

    @Test
    void versionAndReminderBounds() {
        for (int version : new int[] {-1, Integer.MAX_VALUE}) {
            assertThrows(BusinessException.class, () -> workspace.revise(1L, 2L, 3L, version, "正文", "说明"));
        }
        for (int days : new int[] {-1, 367}) {
            assertThrows(BusinessException.class, () -> workspace.expiring(1L, days));
        }
    }
}
