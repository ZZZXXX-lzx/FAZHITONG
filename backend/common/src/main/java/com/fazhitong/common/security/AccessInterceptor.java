package com.fazhitong.common.security;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.utils.JwtUtils;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

import static com.fazhitong.common.security.Access.Level.*;

/** 服务独立鉴权，直连业务端口也不能绕过网关。 */
public final class AccessInterceptor implements HandlerInterceptor {
    private final JwtUtils tokens;
    private final JdbcTemplate jdbc;

    public AccessInterceptor(JwtUtils tokens, JdbcTemplate jdbc) {
        this.tokens = tokens;
        this.jdbc = jdbc;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!(handler instanceof HandlerMethod method)
                || !method.getBeanType().getPackageName().startsWith("com.fazhitong.")) {
            return true;
        }
        Access access = method.getMethodAnnotation(Access.class);
        if (access == null) access = method.getBeanType().getAnnotation(Access.class);
        Access.Level level = access == null ? AUTHENTICATED : access.value();
        if (level == PUBLIC) return true;

        CurrentUser user;
        try {
            user = tokens.authenticate(request.getHeader("Authorization"));
        } catch (JwtException | IllegalArgumentException e) {
            throw new BusinessException(401, "请重新登录");
        }
        // 所有业务服务共用一个库。每次核对状态，禁用或改角色后旧会话立即失效。
        if (!exists("SELECT EXISTS(SELECT 1 FROM `user` WHERE id=? AND status=1 AND user_type=? AND account=?)",
                user.id(), user.role(), user.username())) {
            throw new BusinessException(401, "账号状态已变更，请重新登录");
        }
        if (!level.allows(user)) throw new BusinessException(403, "没有权限执行该操作");
        if (level == VERIFIED_LAWYER && !user.isAdmin()
                && !exists("SELECT EXISTS(SELECT 1 FROM lawyer_info WHERE user_id=? AND status=1)", user.id())) {
            throw new BusinessException(403, "律师资料审核通过后可接收咨询及委托");
        }
        if (level == ENTERPRISE) {
            Long workspace = jdbc.queryForObject(
                    "SELECT MAX(id) FROM enterprise_workspace WHERE user_id=?", Long.class, user.id());
            if (workspace == null) throw new BusinessException(403, "企业工作空间未初始化，请重新登录");
            request.setAttribute("enterpriseId", workspace);
        }
        request.setAttribute("currentUser", user);
        request.setAttribute("authenticatedUserId", user.id());
        return true;
    }

    private boolean exists(String sql, Object... args) {
        return Boolean.TRUE.equals(jdbc.queryForObject(sql, Boolean.class, args));
    }
}
