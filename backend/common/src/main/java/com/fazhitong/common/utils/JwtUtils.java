package com.fazhitong.common.utils;

import com.fazhitong.common.security.CurrentUser;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;

@Component
public final class JwtUtils {
    private static final String ISSUER = "fazhitong";
    private static final Duration LIFETIME = Duration.ofHours(24);
    private final SecretKey key;
    private final JwtParser parser;

    public JwtUtils(@Value("${JWT_SECRET:}") String secret) {
        if (secret == null || secret.isBlank() || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("请为所有服务配置相同的 JWT_SECRET（不少于 32 字节）");
        }
        key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        parser = Jwts.parser().requireIssuer(ISSUER).verifyWith(key).build();
    }

    public String generate(Long userId, String username, String role) {
        Instant now = Instant.now();
        return Jwts.builder()
                .issuer(ISSUER)
                .claim("userId", userId)
                .claim("username", username)
                .claim("role", role)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(LIFETIME)))
                .signWith(key)
                .compact();
    }

    public CurrentUser authenticate(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            throw new JwtException("缺少登录凭证");
        }
        Claims claims = parser.parseSignedClaims(authorization.substring(7)).getPayload();
        Long id = claims.get("userId", Long.class);
        String name = claims.get("username", String.class);
        String role = claims.get("role", String.class);
        if (claims.getExpiration() == null || id == null || id <= 0 || name == null || name.isBlank()
                || role == null || role.isBlank()) {
            throw new JwtException("登录凭证不完整");
        }
        return new CurrentUser(id, name, role);
    }
}
