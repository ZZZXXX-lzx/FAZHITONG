package com.fazhitong.consultation.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.consultation.entity.LawyerCase;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface LawyerCaseMapper extends BaseMapper<LawyerCase> {
    @Select("""
            <script>
            SELECT c.*, client.client_name AS linked_client_name
            FROM lawyer_case c
            LEFT JOIN lawyer_client client ON client.id=c.client_id AND client.lawyer_id=c.lawyer_id
            WHERE c.lawyer_id=#{owner}
            <if test="caseId != null">AND c.id=#{caseId}</if>
            <if test="clientId != null">AND c.client_id=#{clientId}</if>
            <if test="status != null">AND c.status=#{status}</if>
            <if test="keyword != null">
              AND (LOCATE(#{keyword}, c.case_name) > 0 OR LOCATE(#{keyword}, c.case_type) > 0
                   OR LOCATE(#{keyword}, c.client_name) > 0 OR LOCATE(#{keyword}, client.client_name) > 0)
            </if>
            ORDER BY c.create_time DESC, c.id DESC
            </script>
            """)
    Page<LawyerCase> list(Page<LawyerCase> page, @Param("owner") Long owner,
                          @Param("status") String status, @Param("keyword") String keyword,
                          @Param("clientId") Long clientId, @Param("caseId") Long caseId);
}
