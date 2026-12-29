package com.fazhitong.casemgt.service;

import com.fazhitong.casemgt.util.ArticleNumber;
import com.fazhitong.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;

class CaseSearchTest {
    @Test
    void referenceNumbersMatchOnlyTheCatalogEntry() {
        var q = CaseSearch.of("入库编号： 2025－06－1－054－001", "", "", "", "", "", "reference", "");
        assertEquals(CaseSearch.REFERENCE + "2025-06-1-054-001", q.params().get("entry"));
        assertEquals(CaseSearch.REFERENCE + "%", q.params().get("source"));
        assertTrue(q.scope().contains("c.source=:entry"));
        assertFalse(q.scope().contains("full_text"));
        assertFalse(CaseSearch.of("2025-06-1", "", "", "", "", "", "", "").params().containsKey("entry"));
    }

    @Test
    void rankIsBoundAndSortedBeforePagination() {
        var q = CaseSearch.of("合同 借款 %_ '", null, null, "2019", null, null, "court", "relevance");
        assertEquals("score DESC,c.case_year DESC,c.id DESC", q.order());
        assertTrue(q.score().contains("SUBSTRING_INDEX"));
        assertTrue(q.scope().contains("LOCATE(:term3,c.full_text)"));
        assertEquals("%_", q.params().get("term2"));
        assertFalse(q.scope().contains("借款") || q.score().contains("合同"));
        assertThrows(BusinessException.class, () -> CaseSearch.of("", "", "", "", "", "", "", "id desc"));
        assertThrows(BusinessException.class, () -> CaseSearch.of("a b c d e f g h i j k l m", "", "", "", "", "", "", ""));
    }

    @Test
    void lawNameAndNumberStayInTheSameCitation() {
        var p = Pattern.compile(CaseSearch.referencePattern("劳动合同法", new ArticleNumber(7, 0)));
        for (String text : new String[]{"《中华人民共和国劳动合同法》第七条", "《劳动合同法》（2012年修正）第六条、第7条",
                "依据劳动合同法第7条第一款", "《劳动合同法（2012年修正）》第七条"}) {
            assertTrue(p.matcher(text).find(), text);
        }
        for (String text : new String[]{"《劳动合同法》第七条之一", "《劳动合同法》第十七条",
                "《劳动合同法》第十条、《民法典》第七条", "《劳动合同法实施条例》第七条",
                "劳动合同法施行后，适用民法典第七条"}) {
            assertFalse(p.matcher(text).find(), text);
        }
        var inserted = Pattern.compile(CaseSearch.referencePattern("刑法", new ArticleNumber(17, 1)));
        assertTrue(inserted.matcher("《刑法》第十七条之一").find());
        assertFalse(inserted.matcher("《刑法》第十七条之一百").find());
        assertFalse(inserted.matcher("《刑法》第十七条").find());
    }

    @Test
    void independentDirectoryHasFixedSources() {
        var q = CaseSearch.directory("专利 商标", "ipc", "2025", null);
        assertTrue(q.scope().contains("state='listed'"));
        assertTrue(q.scope().contains("LOCATE(:term1,title)"));
        assertEquals("商标", q.params().get("term1"));
        assertEquals(2025, q.params().get("year"));
        for (String feed : java.util.List.of("court", "spp", "procuratorial", "guidance")) {
            assertEquals(feed, CaseSearch.directory(null, feed, null, null).params().get("feed"));
        }
        assertThrows(BusinessException.class, () -> CaseSearch.directory(null, "invalid", null, null));
        assertThrows(BusinessException.class, () -> CaseSearch.directory(null, "ipc", "2025-12", null));
    }

    @Test
    void historyAndTitleOptionsDoNotChangeNumberedSearch() {
        var q = RegulationSearch.of("公司法第四十七条", "法律", "history", true);
        assertTrue(q.numbers().contains("第47条"));
        assertTrue(q.scope().contains("历史版本"));
        assertTrue(q.scope().contains("r.title IN"));
        assertFalse(q.scope().contains("LOCATE(:term0,a.content)"));
        assertThrows(BusinessException.class, () -> RegulationSearch.of("", "", "invalid", false));
    }

    @Test
    void directorySeparatesTopicBatchesAndOriginals() {
        var practice = CaseSearch.directory("金融", "court", "2024", "practice");
        assertTrue(practice.scope().contains("AND state='topic' AND review_reason='PRACTICE_TOPIC'"));
        assertEquals("金融", practice.params().get("term0"));
        for (String type : new String[] {"batch", "listed", "ip", "original"}) {
            assertTrue(CaseSearch.directory(null, null, null, type).scope().length() > CaseSearch.DIRECTORY.length());
        }
        assertThrows(BusinessException.class, () -> CaseSearch.directory(null, null, null, "invalid"));
    }
}
