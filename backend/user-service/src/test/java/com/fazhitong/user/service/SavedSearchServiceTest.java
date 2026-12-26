package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.service.SavedSearchService.Input;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SavedSearchServiceTest {
    @Test
    void limitsEachKindToSupportedValues() {
        var cases = new Input("cases", "检索", Map.of("keyword", " 合同 ", "courtLevel", "HIGH"));
        assertEquals(Map.of("keyword", "合同", "courtLevel", "HIGH"), SavedSearchService.normalize(cases));
        var law = new Input("regulations", "法规", Map.of("lawType", "法律"));
        assertEquals(Map.of("lawType", "法律"), SavedSearchService.normalize(law));
    }

    @Test
    void rejectsUnexpectedFieldsAndStructures() {
        for (Input input : new Input[]{
                new Input(null, "检索", Map.of("keyword", "样本")),
                new Input("cases", "检索", null),
                new Input("cases", "检索", Map.of()),
                new Input("cases", "检索", Map.of("keyword", Map.of("key", "样本"))),
                new Input("cases", "检索", Map.of("keyword", "x".repeat(301))),
                new Input("cases", "检索", Map.of("lawType", "法律")),
                new Input("cases", "检索", Map.of("courtLevel", "unknown")),
                new Input("regulations", "检索", Map.of("lawType", "unknown")),
                new Input("cases", "检索", Map.of("page", "1")),
                new Input("regulations", "检索", Map.of("userId", "1"))}) {
            var error = assertThrows(BusinessException.class, () -> SavedSearchService.normalize(input));
            assertEquals(400, error.getCode());
        }
    }
}
