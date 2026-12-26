package com.fazhitong.auth.config;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fazhitong.auth.entity.User;
import com.fazhitong.auth.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;

/** 只在无管理员且显式配置了初始密码时创建，不修改已有账户。 */
@Component
@RequiredArgsConstructor
public class InitialAdmin implements ApplicationRunner {
    private final UserMapper users;
    private final PasswordEncoder passwords;

    @Value("${ADMIN_INITIAL_PASSWORD:}")
    private String initialPassword;

    @Override
    public void run(ApplicationArguments args) {
        if (initialPassword.isBlank() ||
                users.exists(new LambdaQueryWrapper<User>().eq(User::getUserType, "ADMIN"))) return;
        int bytes = initialPassword.getBytes(StandardCharsets.UTF_8).length;
        if (bytes < 12 || bytes > 72) {
            throw new IllegalStateException("ADMIN_INITIAL_PASSWORD 须为 12 至 72 字节");
        }
        if (users.exists(new LambdaQueryWrapper<User>().eq(User::getAccount, "admin"))) {
            throw new IllegalStateException("admin 账号已被占用，请检查已有账号");
        }
        User admin = new User();
        admin.setAccount("admin");
        admin.setNickname("系统管理员");
        admin.setUserType("ADMIN");
        admin.setStatus(1);
        admin.setPassword(passwords.encode(initialPassword));
        users.insert(admin);
    }
}
