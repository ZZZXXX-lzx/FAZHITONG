package com.fazhitong.contract.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.utils.BusinessDate;
import com.fazhitong.contract.entity.IpRecord;
import com.fazhitong.contract.mapper.IpRecordMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class IpRecordService {

    private final IpRecordMapper ipRecordMapper;

    public IpRecord create(IpRecord record) {
        record.setId(null);
        if (record.getStatus() == null || record.getStatus().isBlank()) {
            record.setStatus("PENDING");
        }
        ipRecordMapper.insert(record);
        return record;
    }

    public PageResult<IpRecord> list(Long enterpriseId, String ipType, String status, Long recordId, PageParam pageParam) {
        LambdaQueryWrapper<IpRecord> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(IpRecord::getEnterpriseId, enterpriseId);
        if (recordId != null) wrapper.eq(IpRecord::getId, recordId);
        if (ipType != null && !ipType.isBlank()) wrapper.eq(IpRecord::getIpType, ipType);
        if (status != null && !status.isBlank()) wrapper.eq(IpRecord::getStatus, status);
        wrapper.orderByDesc(IpRecord::getCreateTime).orderByDesc(IpRecord::getId);
        Page<IpRecord> page = ipRecordMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        for (IpRecord r : page.getRecords()) {
            r.setDaysToExpire(daysToExpire(r.getExpireDate()));
        }
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public IpRecord update(IpRecord record) {
        if (record.getId() == null) throw new BusinessException("缺少记录编号");
        var scope = new LambdaQueryWrapper<IpRecord>()
                .eq(IpRecord::getId, record.getId())
                .eq(IpRecord::getEnterpriseId, record.getEnterpriseId());
        if (ipRecordMapper.update(record, scope) != 1) {
            throw new BusinessException(404, "知识产权记录不存在");
        }
        return ipRecordMapper.selectOne(scope);
    }

    public void delete(Long id, Long enterpriseId) {
        int removed = ipRecordMapper.delete(new LambdaQueryWrapper<IpRecord>()
                .eq(IpRecord::getId, id)
                .eq(IpRecord::getEnterpriseId, enterpriseId));
        if (removed != 1) throw new BusinessException(404, "知识产权记录不存在");
    }

    /** 即将到期的知识产权（默认 90 天内） */
    public List<IpRecord> listExpiring(Long enterpriseId, int days) {
        if (days < 0 || days > 366) throw new BusinessException("提醒天数须在 0 到 366 之间");
        LocalDateTime today = BusinessDate.today().atStartOfDay();
        List<IpRecord> list = ipRecordMapper.selectList(
                new LambdaQueryWrapper<IpRecord>()
                        .eq(IpRecord::getEnterpriseId, enterpriseId)
                        .eq(IpRecord::getStatus, "GRANTED")
                        .ge(IpRecord::getExpireDate, today)
                        .lt(IpRecord::getExpireDate, today.plusDays(days + 1L))
                        .orderByAsc(IpRecord::getExpireDate).orderByDesc(IpRecord::getId));
        for (IpRecord r : list) {
            r.setDaysToExpire(daysToExpire(r.getExpireDate()));
        }
        return list;
    }

    private Integer daysToExpire(LocalDateTime expireDate) {
        if (expireDate == null) return null;
        return (int) java.time.temporal.ChronoUnit.DAYS.between(BusinessDate.today(), expireDate.toLocalDate());
    }
}
