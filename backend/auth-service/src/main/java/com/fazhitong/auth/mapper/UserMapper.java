package com.fazhitong.auth.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.fazhitong.auth.entity.User;
import org.apache.ibatis.annotations.Insert;

public interface UserMapper extends BaseMapper<User> {
    @Insert("INSERT INTO enterprise_workspace(user_id) VALUES (#{userId}) ON DUPLICATE KEY UPDATE user_id = user_id")
    void ensureWorkspace(Long userId);
}
