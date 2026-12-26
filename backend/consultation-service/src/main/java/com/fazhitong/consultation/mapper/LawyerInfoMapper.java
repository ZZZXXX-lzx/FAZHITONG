package com.fazhitong.consultation.mapper;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Param;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.fazhitong.consultation.entity.LawyerInfo;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface LawyerInfoMapper extends BaseMapper<LawyerInfo> {
    String ACTIVE = """
            FROM lawyer_info l JOIN `user` u ON u.id = l.user_id
            WHERE l.status = 1 AND u.status = 1 AND u.user_type = 'LAWYER'
            """;

    @Select("SELECT EXISTS(SELECT 1 " + ACTIVE + " AND l.user_id = #{userId})")
    boolean isAvailable(Long userId);

    @Select("""
            SELECT l.id, l.user_id, l.law_firm, l.specialty, l.years_exp, l.description, u.nickname
            """ + ACTIVE + """
            AND (#{word} = '' OR l.specialty LIKE CONCAT('%', #{word}, '%')
                OR l.law_firm LIKE CONCAT('%', #{word}, '%') OR u.nickname LIKE CONCAT('%', #{word}, '%'))
            ORDER BY l.id DESC
            """)
    Page<LawyerInfo> available(Page<LawyerInfo> page, @Param("word") String word);
}
