package com.fazhitong.user.service;

import com.fazhitong.user.entity.OperationLog;
import com.fazhitong.user.entity.OperationType;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class OperationLogServiceTest {
    @Test
    void classifiesHistoryByStartingTextOnly() {
        var log = new OperationLog();
        assertEquals("其他", log.getActionType());
        for (OperationType type : OperationType.values()) {
            for (String prefix : type.prefixes) {
                log.setAction(prefix + " #9");
                assertEquals(type.label, log.getActionType());
                assertEquals(OperationType.OTHER, OperationType.of("备注 " + prefix));
            }
        }
        assertEquals(OperationType.ROLE, OperationType.of("修改角色 通过企业资料"));
    }

    @Test
    void csvKeepsQuotesCommasAndMultipleLinesInOneCell() {
        assertEquals("\"\"", OperationLogService.cell(null));
        assertEquals("\"权限,角色\"\"管理员\"\"\n第二行\"", OperationLogService.cell("权限,角色\"管理员\"\n第二行"));
        assertEquals("\"2026-01-01\"", OperationLogService.cell("2026-01-01"));
    }

    @Test
    void csvEscapesSpreadsheetPrefixesAfterWhitespace() {
        for (String value : new String[]{"=1", "+1", "-1", "@a", "   =2", "\tName", "\rtext", "\ntext",
                "\u00a0=1", "\ufeff+2", "　＠a", "＝1", "＋2", "－3"}) {
            assertEquals("\"'" + value + "\"", OperationLogService.cell(value));
        }
    }
}
