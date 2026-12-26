package com.fazhitong.user.service;

import java.nio.charset.StandardCharsets;
import java.util.Set;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.entity.User;
import com.fazhitong.user.entity.Role;
import com.fazhitong.user.mapper.UserMapper;
import com.fazhitong.user.mapper.RoleMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserMapper userMapper;
    private final RoleMapper roleMapper;
    private final PasswordEncoder passwordEncoder;

    public User getById(Long id) {
        User user = userMapper.selectById(id);
        if (user == null) throw new BusinessException("用户不存在");
        return user;
    }

    public PageResult<User> listUsers(String keyword, String userType, PageParam pageParam) {
        LambdaQueryWrapper<User> wrapper = new LambdaQueryWrapper<>();
        if (keyword != null) {
            wrapper.and(w -> w.like(User::getNickname, keyword)
                    .or().like(User::getAccount, keyword)
                    .or().like(User::getPhone, keyword));
        }
        if (userType != null) {
            wrapper.eq(User::getUserType, userType);
        }
        wrapper.orderByDesc(User::getId);
        Page<User> page = userMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public User create(User user) {
        if (user.getAccount() == null || user.getAccount().strip().length() < 3 || user.getAccount().length() > 32) {
            throw new BusinessException("账号须为 3 至 32 个字符");
        }
        user.setId(null);
        user.setCreateTime(null);
        user.setUpdateTime(null);
        user.setAccount(user.getAccount().strip());
        user.setStatus(1);
        if (user.getUserType() == null) user.setUserType("USER");
        validate(user);
        if (user.getPassword() == null) throw new BusinessException("请填写密码");
        long count = userMapper.selectCount(
                new LambdaQueryWrapper<User>().eq(User::getAccount, user.getAccount()));
        if (count > 0) throw new BusinessException("账号已存在");
        user.setPassword(passwordEncoder.encode(user.getPassword()));
        userMapper.insert(user);
        return user;
    }

    private void validate(User user) {
        if (user.getNickname() != null && user.getNickname().length() > 64
                || user.getPhone() != null && user.getPhone().length() > 20) {
            throw new BusinessException("昵称或电话超出长度限制");
        }
        if (user.getUserType() != null && !Set.of("USER", "LAWYER", "ADMIN", "ENTERPRISE").contains(user.getUserType())) {
            throw new BusinessException("用户类型无效");
        }
        if (user.getStatus() != null && user.getStatus() != 0 && user.getStatus() != 1) {
            throw new BusinessException("账号状态无效");
        }
        if (user.getPassword() != null && (user.getPassword().isBlank() || user.getPassword().length() < 6
                || user.getPassword().getBytes(StandardCharsets.UTF_8).length > 72)) {
            throw new BusinessException("密码至少 6 位，不能超过 72 字节");
        }
    }

    public User update(User user) {
        validate(user);
        if (user.getId() == null) throw new BusinessException("缺少用户编号");
        user.setAccount(null);
        if (user.getPassword() != null) user.setPassword(passwordEncoder.encode(user.getPassword()));
        user.setCreateTime(null);
        user.setUpdateTime(null);
        if (userMapper.updateById(user) != 1) throw new BusinessException(404, "用户不存在");
        return userMapper.selectById(user.getId());
    }

    public void delete(Long id) {
        if (userMapper.deleteById(id) != 1) throw new BusinessException(404, "用户不存在");
    }

    public List<Role> listRoles() {
        return roleMapper.selectList(null);
    }

    public long countAll() {
        return userMapper.selectCount(null);
    }

    public long countByType(String userType) {
        return userMapper.selectCount(
                new LambdaQueryWrapper<User>().eq(User::getUserType, userType));
    }
}
