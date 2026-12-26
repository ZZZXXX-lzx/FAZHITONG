package com.fazhitong.consultation.service;

import com.fazhitong.consultation.entity.LawyerCase;
import com.fazhitong.consultation.mapper.LawyerCaseMapper;
import org.springframework.transaction.annotation.Transactional;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.consultation.entity.LawyerClient;
import com.fazhitong.consultation.mapper.LawyerClientMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class LawyerClientService {

    private final LawyerClientMapper clientMapper;
    private final LawyerCaseMapper caseMapper;

    public record ClientLabel(Long id, String clientName) {}

    public ClientLabel label(Long id, Long owner) {
        var client = clientMapper.selectOne(new LambdaQueryWrapper<LawyerClient>()
                .select(LawyerClient::getId, LawyerClient::getClientName)
                .eq(LawyerClient::getId, id).eq(LawyerClient::getLawyerId, owner));
        if (client == null) throw new BusinessException(404, "客户不存在");
        return new ClientLabel(client.getId(), client.getClientName());
    }

    public LawyerClient create(LawyerClient c) {
        c.setId(null);
        if (c.getClientType() == null || c.getClientType().isBlank()) {
            c.setClientType("PERSONAL");
        }
        clientMapper.insert(c);
        return c;
    }

    public PageResult<LawyerClient> list(Long lawyerId, String keyword, PageParam pageParam) {
        LambdaQueryWrapper<LawyerClient> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(LawyerClient::getLawyerId, lawyerId);
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(LawyerClient::getClientName, keyword)
                    .or().like(LawyerClient::getPhone, keyword));
        }
        wrapper.orderByDesc(LawyerClient::getCreateTime).orderByDesc(LawyerClient::getId);
        Page<LawyerClient> page = clientMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public LawyerClient update(LawyerClient c) {
        if (c.getId() == null) throw new BusinessException("缺少记录编号");
        var scope = new LambdaQueryWrapper<LawyerClient>()
                .eq(LawyerClient::getId, c.getId())
                .eq(LawyerClient::getLawyerId, c.getLawyerId());
        if (clientMapper.update(c, scope) != 1) {
            throw new BusinessException(404, "客户不存在");
        }
        return clientMapper.selectOne(scope);
    }

    @Transactional
    public void delete(Long id, Long lawyerId) {
        int removed = clientMapper.delete(new LambdaQueryWrapper<LawyerClient>()
                .eq(LawyerClient::getId, id)
                .eq(LawyerClient::getLawyerId, lawyerId));
        if (removed != 1) throw new BusinessException(404, "客户不存在");
        caseMapper.update(null, new LambdaUpdateWrapper<LawyerCase>()
                .eq(LawyerCase::getLawyerId, lawyerId)
                .eq(LawyerCase::getClientId, id)
                .set(LawyerCase::getClientId, null));
    }
}
