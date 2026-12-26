package com.fazhitong.consultation.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.consultation.entity.LawyerTask;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface LawyerTaskMapper extends BaseMapper<LawyerTask> {
    @Select("""
            <script>
            SELECT t.*, c.case_name
            FROM lawyer_task t
            LEFT JOIN lawyer_case c ON c.id = t.case_id AND c.lawyer_id = t.lawyer_id
            WHERE t.lawyer_id = #{owner} AND t.done = #{done}
            <if test="caseId != null">AND t.case_id = #{caseId}</if>
            <choose>
                <when test="done">ORDER BY t.completed_at DESC, t.id DESC</when>
                <otherwise>ORDER BY t.due_date IS NULL, t.due_date, t.id DESC</otherwise>
            </choose>
            </script>
            """)
    Page<LawyerTask> list(Page<LawyerTask> page, @Param("owner") Long owner, @Param("done") boolean done,
                          @Param("caseId") Long caseId);
}
