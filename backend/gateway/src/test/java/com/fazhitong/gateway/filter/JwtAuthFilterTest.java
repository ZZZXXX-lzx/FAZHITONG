package com.fazhitong.gateway.filter;

import org.junit.jupiter.api.Test;

import static com.fazhitong.gateway.filter.JwtAuthFilter.isPublic;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.HttpMethod.*;

class JwtAuthFilterTest {
    @Test
    void publishedReadsAreExplicitAndReadOnly() {
        for (String path : new String[]{"/api/document/templates", "/api/document/templates/1",
                "/api/case/regulation/5/detail", "/api/case/knowledge/articles/1", "/api/case/search",
                "/api/case/links", "/api/case/links/records"}) {
            assertTrue(isPublic(GET, path), path);
            assertFalse(isPublic(PUT, path), path);
            assertFalse(isPublic(POST, path), path);
            assertFalse(isPublic(DELETE, path), path);
        }
    }

    @Test
    void onlyLoginAndRegistrationArePublicWrites() {
        assertTrue(isPublic(POST, "/api/auth/register"));
        assertTrue(isPublic(POST, "/api/auth/login"));
        assertFalse(isPublic(GET, "/api/user/list"));
        assertFalse(isPublic(GET, "/api/document/admin/templates"));
        assertFalse(isPublic(GET, "/api/case/knowledge/admin/articles"));
        assertFalse(isPublic(POST, "/api/case/1/analysis"));
        assertFalse(isPublic(GET, "/api/consultation/pending"));
        assertFalse(isPublic(GET, "/api/payment/orders"));
    }
}
