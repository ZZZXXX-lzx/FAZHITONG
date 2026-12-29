package com.fazhitong.gateway.filter;

import com.fazhitong.common.utils.JwtUtils;
import io.jsonwebtoken.JwtException;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.Set;

@Component
public class JwtAuthFilter implements GlobalFilter, Ordered {
    private static final Set<String> PUBLIC_READS = Set.of(
            "/api/document/categories", "/api/document/templates",
            "/api/consultation/lawyer-service/lawyers",
            "/api/user/review/list", "/api/user/review/summary", "/api/user/system-config"
    );
    private final JwtUtils tokens;

    public JwtAuthFilter(JwtUtils tokens) {
        this.tokens = tokens;
    }

    static boolean isPublic(HttpMethod method, String path) {
        if (HttpMethod.OPTIONS.equals(method)) return true;
        if (HttpMethod.POST.equals(method)) {
            return path.equals("/api/auth/login") || path.equals("/api/auth/register");
        }
        // 业务服务在实际匹配到的处理方法上再次检查权限。
        return HttpMethod.GET.equals(method) && (PUBLIC_READS.contains(path)
                || path.matches("/api/document/templates/[0-9]+")
                || path.matches("/api/consultation/lawyer-service/prices/[0-9]+")
                || path.matches("/api/case/(analytics|stats|search|links(/records)?|[0-9]+|kg/(domains|graph|related))")
                || path.matches("/api/case/knowledge/(categories|articles(/[0-9]+)?)")
                || path.matches("/api/case/regulation/(search|resolve|timeline|[0-9]+(/(detail|articles))?)"));
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerHttpRequest request = exchange.getRequest();
        if (!isPublic(request.getMethod(), request.getURI().getPath())) {
            try {
                tokens.authenticate(request.getHeaders().getFirst(HttpHeaders.AUTHORIZATION));
            } catch (JwtException | IllegalArgumentException e) {
                var response = exchange.getResponse();
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
                byte[] body = "{\"code\":401,\"msg\":\"请先登录\",\"data\":null}".getBytes(StandardCharsets.UTF_8);
                return response.writeWith(Mono.just(response.bufferFactory().wrap(body)));
            }
        }
        ServerHttpRequest clean = request.mutate().headers(headers -> {
            headers.remove("X-User-Id");
            headers.remove("X-User-Type");
            headers.remove("X-Username");
        }).build();
        exchange.getResponse().getHeaders().setCacheControl("no-store");
        return chain.filter(exchange.mutate().request(clean).build());
    }

    @Override
    public int getOrder() {
        return -100;
    }
}
