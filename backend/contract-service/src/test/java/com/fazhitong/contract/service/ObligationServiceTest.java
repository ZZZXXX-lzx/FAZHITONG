package com.fazhitong.contract.service;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.contract.dto.ObligationAction;
import com.fazhitong.contract.dto.ObligationInput;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

class ObligationServiceTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 26);

    @Test
    void anchorMustMatchExactlyOnceIncludingOverlappingMatches() {
        ObligationService.requireUniqueClause("第一条 支付首款。第二条 支付尾款。", "支付尾款");
        for (String excerpt : new String[]{"未写入合同", "支付"}) {
            assertThrows(BusinessException.class, () ->
                    ObligationService.requireUniqueClause("支付首款。支付尾款。", excerpt));
        }
        assertThrows(BusinessException.class, () -> ObligationService.requireUniqueClause("aaa", "aa"));
    }

    @Test
    void preserveOriginalBreaksAndRejectVisuallyDuplicateExcerpts() {
        assertEquals("验收\r\n后付款", ObligationService.requireUniqueClause("标题\r\n验收\r\n后付款。", "验收\n后付款"));
        assertThrows(BusinessException.class, () ->
                ObligationService.requireUniqueClause("验收\r\n后付款。验收\n后付款。", "验收\n后付款"));
        assertThrows(BusinessException.class, () -> ObligationService.requireUniqueClause("款项  100", "款项 100"));
    }

    @Test
    void transitionsRequireReopeningAfterCompletionOrCancellation() {
        var complete = new ObligationAction("COMPLETE", TODAY, null);
        var cancel = new ObligationAction("CANCEL", null, "双方变更计划");
        var reopen = new ObligationAction("REOPEN", null, "复核后待处理");
        assertEquals("DONE", complete.target("OPEN", TODAY));
        assertEquals("CANCELED", cancel.target("OPEN", TODAY));
        for (String status : new String[]{"DONE", "CANCELED"}) {
            assertEquals("OPEN", reopen.target(status, TODAY));
            assertThrows(BusinessException.class, () -> complete.target(status, TODAY));
            assertThrows(BusinessException.class, () -> cancel.target(status, TODAY));
        }
        assertThrows(BusinessException.class, () -> reopen.target("OPEN", TODAY));
    }

    @Test
    void actualCompletionDateAndReasonsAreChecked() {
        for (var input : new ObligationAction[]{
                new ObligationAction("COMPLETE", TODAY.plusDays(1), null),
                new ObligationAction("COMPLETE", null, null),
                new ObligationAction("CANCEL", TODAY, "移除"),
                new ObligationAction("CANCEL", null, " "),
                new ObligationAction("REOPEN", null, null),
                new ObligationAction("DELETE", null, null)}) {
            assertEquals(400, assertThrows(BusinessException.class, () -> input.target("OPEN", TODAY)).getCode());
        }
    }

    @Test
    void onlyFinancialTasksAcceptPositiveDecimalAmounts() {
        assertEquals(new BigDecimal("99999999999999.99"), plan("RECEIVE", "99999999999999.99").values().getValue("amount"));
        assertNull(plan("DELIVER", null).values().getValue("amount"));
        assertThrows(BusinessException.class, () -> plan("DELIVER", "10").values());
        assertThrows(BusinessException.class, () -> plan("PAY", "0.00").values());
    }

    private ObligationInput plan(String type, String amount) {
        return new ObligationInput("事项", type, null, TODAY, 3, amount, null, null);
    }
}
