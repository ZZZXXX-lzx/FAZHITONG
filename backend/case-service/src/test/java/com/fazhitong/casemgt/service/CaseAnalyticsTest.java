package com.fazhitong.casemgt.service;

import org.junit.jupiter.api.Test;
import java.util.Set;
import static org.junit.jupiter.api.Assertions.*;

class CaseAnalyticsTest {
    @Test void regionsOnlyFromCourtPrefix() {
        assertEquals("浙江", CaseAnalytics.area("浙江省高级人民法院"));
        assertEquals("地区未识别", CaseAnalytics.area("某市人民法院"));
        assertEquals("最高人民法院", CaseAnalytics.area("最高人民法院"));
    }
    @Test void distinctSignalsWithEvidence() {
        var hits=CaseAnalytics.signals("撤销一审判决，发回重审。发回重审。","维持原判","");
        assertEquals(Set.of("撤销或改判","发回重审"),hits.keySet());
        assertTrue(hits.get("撤销或改判").contains("撤销一审"));
    }
    @Test void avoidRequestsAndPreferResultSection() {
        assertTrue(CaseAnalytics.signals("","请求法院判令支付。未达成和解协议。","").containsKey("未识别"));
        assertEquals(Set.of("维持原判或裁定"),
            CaseAnalytics.signals("","调解成功","【裁判结果】维持原判。【其他】调解成功").keySet());
    }
}
