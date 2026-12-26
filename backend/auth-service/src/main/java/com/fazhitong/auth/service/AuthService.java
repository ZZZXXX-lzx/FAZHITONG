package com.fazhitong.auth.service;

import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fazhitong.auth.dto.LoginRequest;
import com.fazhitong.auth.dto.LoginResponse;
import com.fazhitong.auth.dto.RegisterRequest;
import com.fazhitong.auth.entity.User;
import com.fazhitong.auth.mapper.UserMapper;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.utils.JwtUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;

    private final JwtUtils tokens;

    public LoginResponse login(LoginRequest req) {
        User user = userMapper.selectOne(
                new LambdaQueryWrapper<User>()
                        .eq(User::getAccount, req.getAccount()));
        if (user == null || req.getPassword().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BusinessException("账号或密码错误");
        }
        if (!passwordEncoder.matches(req.getPassword(), user.getPassword())) {
            throw new BusinessException("账号或密码错误");
        }
        if (!Integer.valueOf(1).equals(user.getStatus())) {
            throw new BusinessException("账号已被禁用");
        }
        return session(user);
    }

    @Transactional
    public LoginResponse register(RegisterRequest req) {
        if (req.getUserType() != null && !Set.of("USER", "LAWYER", "ENTERPRISE").contains(req.getUserType())) {
            throw new BusinessException("不允许注册该用户类型");
        }
        if (req.getPassword().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new BusinessException("密码超过 72 字节，请缩短后重试");
        }
        req.setAccount(req.getAccount().strip());
        if (req.getAccount().length() < 3) throw new BusinessException("账号至少 3 个字符");
        if ("admin".equalsIgnoreCase(req.getAccount())) throw new BusinessException("该账号不可注册");
        User existing = userMapper.selectOne(
                new LambdaQueryWrapper<User>()
                        .eq(User::getAccount, req.getAccount()));
        if (existing != null) {
            throw new BusinessException("账号已存在");
        }
        User user = new User();
        user.setAccount(req.getAccount());
        user.setPassword(passwordEncoder.encode(req.getPassword()));
        user.setNickname(req.getNickname());
        user.setPhone(req.getPhone());
        user.setUserType(req.getUserType() != null ? req.getUserType() : "USER");
        user.setStatus(1);
        userMapper.insert(user);
        return session(user);
    }

    private LoginResponse session(User user) {
        if ("ENTERPRISE".equals(user.getUserType()) || "ADMIN".equals(user.getUserType())) {
            userMapper.ensureWorkspace(user.getId());
        }
        String token = tokens.generate(user.getId(), user.getAccount(), user.getUserType());
        LoginResponse resp = new LoginResponse();
        resp.setToken(token);
        resp.setUserId(user.getId());
        resp.setNickname(user.getNickname());
        resp.setUserType(user.getUserType());
        return resp;
    }
}
