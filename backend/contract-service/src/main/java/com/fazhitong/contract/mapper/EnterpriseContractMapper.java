package com.fazhitong.contract.mapper;

import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import java.util.Map;
import java.time.LocalDate;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.contract.dto.Deadline;
import com.fazhitong.contract.entity.EnterpriseContract;

public interface EnterpriseContractMapper extends BaseMapper<EnterpriseContract> {
    // One page in date order across both ledgers. The exclusive end includes the entire last day.
    @Select("""
            SELECT 'CONTRACT' AS kind, id, title, status, expire_date AS expireDate,
                   DATEDIFF(expire_date, #{today}) AS daysToExpire
            FROM enterprise_contract
            WHERE enterprise_id=#{workspace} AND status IN ('SIGNED','PENDING_SIGN')
              AND expire_date >= #{today} AND expire_date < #{until}
            UNION ALL
            SELECT 'IP', id, name, status, DATE(expire_date), DATEDIFF(expire_date, #{today})
            FROM ip_record
            WHERE enterprise_id=#{workspace} AND status='GRANTED'
              AND expire_date >= #{today} AND expire_date < #{until}
            ORDER BY expireDate, kind, id DESC
            """)
    Page<Deadline> deadlines(Page<Deadline> page, @Param("workspace") Long workspace,
                             @Param("today") LocalDate today, @Param("until") LocalDate until);

    // Aggregate each ledger separately so a join cannot multiply amounts or counts.
    @Select("""
            SELECT c.*, p.*, r.*, i.*
            FROM (SELECT COUNT(*) AS contracts,
                         COUNT(CASE WHEN status='PENDING_SIGN' THEN 1 END) AS pendingSign
                  FROM enterprise_contract WHERE enterprise_id=#{workspace}) c
            CROSS JOIN (SELECT COUNT(*) AS ipTotal FROM ip_record WHERE enterprise_id=#{workspace}) p
            CROSS JOIN (SELECT COUNT(CASE WHEN status='PENDING' THEN 1 END) AS pending,
                               COUNT(CASE WHEN status='REVIEWING' THEN 1 END) AS reviewing,
                               COUNT(CASE WHEN status='APPROVED' THEN 1 END) AS approved,
                               COUNT(CASE WHEN status='REJECTED' THEN 1 END) AS rejected
                        FROM legal_review WHERE enterprise_id=#{workspace}) r
            CROSS JOIN (SELECT COUNT(*) AS investments,
                               COUNT(CASE WHEN type='FINANCING' THEN 1 END) AS financingCount,
                               COUNT(CASE WHEN type='INVESTMENT' THEN 1 END) AS investmentCount,
                               COALESCE(SUM(CASE WHEN type='FINANCING' AND status='COMPLETED' THEN amount END),0) AS financingAmount,
                               COALESCE(SUM(CASE WHEN type='INVESTMENT' AND status='COMPLETED' THEN amount END),0) AS investmentAmount
                        FROM investment_record WHERE enterprise_id=#{workspace}) i
            """)
    Map<String, Object> summary(@Param("workspace") Long workspace);
}
