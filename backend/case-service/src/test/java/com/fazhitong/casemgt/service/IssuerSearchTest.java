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

    @Test void procedureAliasesNeverSubstituteAnInterpretationForTheLaw() {
        var statute = RegulationSearch.of("刑诉法第655条", null);
        assertEquals("中华人民共和国刑事诉讼法", statute.params().get("term0"));
        assertTrue(statute.scope().contains("r.title=:term0"));
        for (String name : new String[]{"刑诉法解释655", "刑事诉讼法解释第655条", "《刑诉法解释》第六百五十五条",
                                        "《刑事诉讼法》司法解释第655条"}) {
            var q = RegulationSearch.of(name, null, null, true);
            assertEquals("最高人民法院关于适用《中华人民共和国刑事诉讼法》的解释", q.params().get("term0"));
            assertTrue(q.numbers().contains("第655条"));
        }
        assertEquals("最高人民法院关于适用《中华人民共和国行政诉讼法》的解释",
                RegulationSearch.of("行诉法解释", null).terms().get(0));
        assertEquals("其他民诉法解释", RegulationSearch.of("其他民诉法解释", null).terms().get(0));
        assertTrue(RegulationSearch.of("民诉法解释2022", null).numbers().isEmpty());
    }

    @Test void fullTextUsesLiteralBoundPatternsForEveryTerm() {
        var q = RegulationSearch.of("价格5% 条款_1! 含\\号", null);
        assertEquals("%价格5!%%", q.params().get("body0"));
        assertEquals("%条款!_1!!%", q.params().get("body1"));
        assertEquals("%含\\号%", q.params().get("body2"));
        assertTrue(q.scope().contains("LIKE :body1 ESCAPE '!'"));
        assertFalse(q.scope().contains("价格"));
        assertFalse(RegulationSearch.of("成本", null, null, true).scope().contains("a.content LIKE"));
    }
}
