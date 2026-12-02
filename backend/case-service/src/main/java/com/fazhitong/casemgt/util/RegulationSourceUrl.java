package com.fazhitong.casemgt.util;

import java.net.URI;
import java.net.URISyntaxException;

/** Validates stored links only; never downloads a remote resource. */
public final class RegulationSourceUrl {
    private RegulationSourceUrl() {}

    public static String normalize(String value) {
        if (value == null) return null;
        String url = value.trim();
        if (url.isEmpty()) return "";
        if (url.length() > 2048 || url.chars().anyMatch(c -> Character.isWhitespace(c) || Character.isSpaceChar(c) || Character.isISOControl(c))) {
            throw invalid();
        }
        try {
            URI uri = new URI(url);
            String scheme = uri.getScheme();
            if (!("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
                    || uri.getHost() == null || uri.getUserInfo() != null
                    || uri.getPort() > 65535) {
                throw invalid();
            }
        } catch (URISyntaxException e) {
            throw invalid();
        }
        return url;
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("原文链接须为不含账号密码的完整 HTTP(S) 地址，且不超过 2048 个字符");
    }
}
