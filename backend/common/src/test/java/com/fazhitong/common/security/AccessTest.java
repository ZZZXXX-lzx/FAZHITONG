package com.fazhitong.common.security;

import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.utils.JwtUtils;
import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class AccessTest {
    @Test
    void applicationKeysAreMandatory() {
        assertThrows(IllegalStateException.class, () -> new JwtUtils(""));
        assertThrows(IllegalStateException.class, () -> new JwtUtils("x".repeat(31)));
        assertThrows(IllegalStateException.class, () -> new JwtUtils(" ".repeat(48)));
    }

    @Test
    void sessionClaimsSurviveSerializationBetweenServices() {
        var issuer = new JwtUtils("t".repeat(48));
        var reader = new JwtUtils("t".repeat(48));
        String token = issuer.generate(47L, "测试", "USER");
        assertEquals(new CurrentUser(47L, "测试", "USER"), reader.authenticate("Bearer " + token));
        assertThrows(JwtException.class, () -> reader.authenticate(null));
        assertThrows(JwtException.class, () -> reader.authenticate(token));
    }

    @Test
    void roleChecksAreSeparateFromProfileApproval() {
        CurrentUser user = new CurrentUser(1L, "person", "USER");
        CurrentUser law = new CurrentUser(2L, "lawyer", "LAWYER");
        CurrentUser enterprise = new CurrentUser(3L, "company", "ENTERPRISE");
        CurrentUser admin = new CurrentUser(4L, "admin", "ADMIN");
        assertTrue(Access.Level.AUTHENTICATED.allows(user));
        assertFalse(Access.Level.LAWYER.allows(user));
        assertFalse(Access.Level.ENTERPRISE.allows(law));
        assertTrue(Access.Level.ENTERPRISE.allows(enterprise));
        assertFalse(Access.Level.ADMIN.allows(enterprise));
        for (var level : Access.Level.values()) assertTrue(level.allows(admin));
    }

    @Test
    void boundsPageSizes() {
        var page = new PageParam();
        assertEquals(20, page.getSize());
        page.setPage(-1);
        page.setSize(500);
        assertEquals(1, page.getPage());
        assertEquals(100, page.getSize());
        page.setSize(0);
        assertEquals(1, page.getSize());
    }
}
