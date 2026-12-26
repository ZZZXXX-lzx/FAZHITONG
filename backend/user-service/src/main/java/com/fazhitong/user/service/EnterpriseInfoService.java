package com.fazhitong.user.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import org.springframework.transaction.annotation.Transactional;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.entity.EnterpriseInfo;
import com.fazhitong.user.mapper.EnterpriseInfoMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class EnterpriseInfoService {

    private final ProfileReviews reviews;
    private final EnterpriseInfoMapper enterpriseInfoMapper;

    public EnterpriseInfo getByUserId(Long userId) {
        return enterpriseInfoMapper.selectOne(new LambdaQueryWrapper<EnterpriseInfo>()
                .eq(EnterpriseInfo::getUserId, userId));
    }

    @Transactional
    public EnterpriseInfo submit(EnterpriseInfo info) {
        EnterpriseInfo existing = getByUserId(info.getUserId());
        info.setStatus(0);
        if (existing == null) {
            info.setId(null);
            info.setRevision(1);
            enterpriseInfoMapper.insert(info);
        } else {
            if (info.getRevision() == null || !info.getRevision().equals(existing.getRevision())) {
                throw new BusinessException(409, "资料已变更，请刷新页面后再提交");
            }
            info.setId(existing.getId());
            info.setRevision(existing.getRevision() + 1);
            int changed = enterpriseInfoMapper.update(info, new LambdaUpdateWrapper<EnterpriseInfo>()
                    .eq(EnterpriseInfo::getId, existing.getId())
                    .eq(EnterpriseInfo::getRevision, existing.getRevision()));
            if (changed != 1) throw new BusinessException(409, "资料已变更，请刷新页面后再提交");
        }
        return enterpriseInfoMapper.selectById(info.getId());
    }

    @Transactional
    public EnterpriseInfo audit(Long id, int status, Integer revision, ProfileReviews.Input input) {
        if (status != 1 && status != -1) throw new BusinessException("请选择通过或驳回");
        EnterpriseInfo info = enterpriseInfoMapper.selectById(id);
        if (info == null) throw new BusinessException(404, "企业资料不存在");
        if (revision == null || !revision.equals(info.getRevision())) {
            throw new BusinessException(409, "请核对当前资料版本后再审核");
        }
        int changed = enterpriseInfoMapper.update(null, new LambdaUpdateWrapper<EnterpriseInfo>()
                .eq(EnterpriseInfo::getId, id)
                .eq(EnterpriseInfo::getStatus, 0)
                .eq(EnterpriseInfo::getRevision, revision)
                .set(EnterpriseInfo::getStatus, status));
        if (changed != 1) throw new BusinessException(409, "资料已变更或已审核，请刷新后核对");
        reviews.record(ProfileReviews.Kind.ENTERPRISE, id, info.getUserId(), revision, status, input);
        return enterpriseInfoMapper.selectById(id);
    }

    public PageResult<EnterpriseInfo> list(Integer status, PageParam pageParam) {
        LambdaQueryWrapper<EnterpriseInfo> wrapper = new LambdaQueryWrapper<>();
        if (status != null) {
            wrapper.eq(EnterpriseInfo::getStatus, status);
        }
        wrapper.orderByDesc(EnterpriseInfo::getCreateTime).orderByDesc(EnterpriseInfo::getId);
        Page<EnterpriseInfo> page = enterpriseInfoMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public Map<String, Object> count() {
        Map<String, Object> result = new HashMap<>();
        result.put("total", enterpriseInfoMapper.selectCount(null));
        result.put("certified", enterpriseInfoMapper.selectCount(
                new LambdaQueryWrapper<EnterpriseInfo>().eq(EnterpriseInfo::getStatus, 1)));
        result.put("pending", enterpriseInfoMapper.selectCount(
                new LambdaQueryWrapper<EnterpriseInfo>().eq(EnterpriseInfo::getStatus, 0)));
        return result;
    }
}
