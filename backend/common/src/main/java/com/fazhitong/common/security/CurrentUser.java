package com.fazhitong.common.security;

/** 只从验签后的令牌构造，不接受请求参数及客户端身份头。 */
public record CurrentUser(Long id, String username, String role) {
    public boolean isAdmin() {
        return "ADMIN".equals(role);
    }
}
