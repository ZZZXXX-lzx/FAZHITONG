package com.fazhitong.casemgt.service;

import com.fazhitong.common.exception.BusinessException;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class IssuerSearchTest {
    @Test void issuerIsBoundSeparatelyFromTitle() {
        var search = RegulationSearch.of("机关：邯郸 排水", "地方性法规", null, true);
        assertEquals("邯郸", search.params().get("issuer"));
        assertEquals("排水", search.params().get("term0"));
        assertTrue(search.scope().contains("LOCATE(:issuer,r.issuing_authority)"));
        assertFalse(search.scope().contains("邯郸"));
    }
    @Test void issuerAloneAndEmptyInput() {
        assertTrue(RegulationSearch.of("机关:承德", null).terms().isEmpty());
        assertThrows(BusinessException.class, () -> RegulationSearch.of("机关：", null));
        assertFalse(RegulationSearch.of("行政机关", null).params().containsKey("issuer"));
    }
}
