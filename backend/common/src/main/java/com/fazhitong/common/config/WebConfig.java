package com.fazhitong.common.config;

import com.fazhitong.common.security.AccessInterceptor;
import com.fazhitong.common.utils.JwtUtils;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@ConditionalOnClass(name = "org.springframework.web.servlet.config.annotation.WebMvcConfigurer")
public class WebConfig implements WebMvcConfigurer {
    private final AccessInterceptor access;

    public WebConfig(JwtUtils tokens, JdbcTemplate jdbc) {
        access = new AccessInterceptor(tokens, jdbc);
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(access);
    }
}
