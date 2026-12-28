package com.fazhitong.casemgt.service;

import com.fazhitong.common.exception.BusinessException;
import java.io.DataOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

class CaseSimilarityTest {
    @Test
    void colloquialSearch() {
        assertTrue(CaseSimilarity.expand("借钱不还").contains("民间借贷"));
        assertTrue(CaseSimilarity.expand("公司辞退").contains("劳动争议"));
        assertNull(CaseSimilarity.issue("一般纠纷"));
        assertTrue(CaseSimilarity.issue("公司违法辞退").contains("违法解除"));
        assertEquals("行政赔偿", CaseSimilarity.expand("行政赔偿"));
    }

    @Test
    void ranksAndRejectsMissingIndex(@TempDir Path dir) throws Exception {
        Path file = dir.resolve("index");
        var search = new CaseSimilarity(file);
        assertThrows(BusinessException.class, () -> search.nearest("借贷"));
        try (var out = new DataOutputStream(Files.newOutputStream(file))) {
            out.writeBytes("FZL1");
            out.writeInt(2);
            out.writeInt(1);
            out.writeInt(3);
            out.writeChars("借贷");
            out.writeFloat(1);
            out.writeFloat(0);
            out.writeLong(1);
            out.writeFloat(0.6f);
            out.writeFloat(0.8f);
            out.writeLong(2);
            out.writeFloat(1);
            out.writeFloat(0);
            out.writeLong(3);
            out.writeFloat(-1);
            out.writeFloat(0);
        }
        assertEquals(List.of(2L, 1L), search.nearest("民间借贷"));
        assertTrue(search.nearest("未知").isEmpty());
    }
}
