package com.fazhitong.document.service;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.document.entity.DocumentTemplate;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class DocumentServiceTest {
    @Test
    void fillUsesBothLegacyFormatsAndKeepsUserTextLiteral() {
        String content = "${姓名} / {{姓名}} / ${待定} / {{内容}}";
        var fields = Map.of("姓名", "$1\\陈", "内容", "${姓名}");
        assertEquals("$1\\陈 / $1\\陈 / ${待定} / ${姓名}", DocumentService.fill(content, fields));
    }

    @Test
    void validateStoredBytesAndPublishingStatus() {
        var template = new DocumentTemplate();
        template.setName("示例模板");
        template.setType("OTHER");
        template.setContent("文".repeat(22000));
        assertThrows(BusinessException.class, () -> DocumentService.validateTemplate(template));
        template.setContent("正文");
        template.setStatus(3);
        assertThrows(BusinessException.class, () -> DocumentService.validateTemplate(template));
        template.setStatus(0);
        assertDoesNotThrow(() -> DocumentService.validateTemplate(template));
    }
}
