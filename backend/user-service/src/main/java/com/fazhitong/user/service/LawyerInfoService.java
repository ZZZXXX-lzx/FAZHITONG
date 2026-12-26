package com.fazhitong.user.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import org.springframework.transaction.annotation.Transactional;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.entity.LawyerInfo;
import com.fazhitong.user.mapper.LawyerInfoMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class LawyerInfoService {

    private final ProfileReviews reviews;
    private final LawyerInfoMapper lawyerInfoMapper;

    public LawyerInfo getByUserId(Long userId) {
        return lawyerInfoMapper.selectOne(new LambdaQueryWrapper<LawyerInfo>()
                .eq(LawyerInfo::getUserId, userId));
    }

    @Transactional
    public LawyerInfo submit(LawyerInfo info) {
        LawyerInfo existing = getByUserId(info.getUserId());
        info.setStatus(0);
        if (existing == null) {
            info.setId(null);
            info.setRevision(1);
            lawyerInfoMapper.insert(info);
        } else {
            if (info.getRevision() == null || !info.getRevision().equals(existing.getRevision())) {
                throw new BusinessException(409, "资料已变更，请刷新页面后再提交");
            }
            info.setId(existing.getId());
            info.setRevision(existing.getRevision() + 1);
            int changed = lawyerInfoMapper.update(info, new LambdaUpdateWrapper<LawyerInfo>()
                    .eq(LawyerInfo::getId, existing.getId())
                    .eq(LawyerInfo::getRevision, existing.getRevision()));
            if (changed != 1) throw new BusinessException(409, "资料已变更，请刷新页面后再提交");
        }
        return lawyerInfoMapper.selectById(info.getId());
    }

    @Transactional
    public LawyerInfo audit(Long id, int status, Integer revision, ProfileReviews.Input input) {
        if (status != 1 && status != -1) throw new BusinessException("请选择通过或驳回");
        LawyerInfo info = lawyerInfoMapper.selectById(id);
        if (info == null) throw new BusinessException(404, "律师资料不存在");
        if (revision == null || !revision.equals(info.getRevision())) {
            throw new BusinessException(409, "请核对当前资料版本后再审核");
        }
        int changed = lawyerInfoMapper.update(null, new LambdaUpdateWrapper<LawyerInfo>()
                .eq(LawyerInfo::getId, id)
                .eq(LawyerInfo::getStatus, 0)
                .eq(LawyerInfo::getRevision, revision)
                .set(LawyerInfo::getStatus, status));
        if (changed != 1) throw new BusinessException(409, "资料已变更或已审核，请刷新后核对");
        reviews.record(ProfileReviews.Kind.LAWYER, id, info.getUserId(), revision, status, input);
        return lawyerInfoMapper.selectById(id);
    }

    public PageResult<LawyerInfo> list(Integer status, PageParam pageParam) {
        LambdaQueryWrapper<LawyerInfo> wrapper = new LambdaQueryWrapper<>();
        if (status != null) {
            wrapper.eq(LawyerInfo::getStatus, status);
        }
        wrapper.orderByDesc(LawyerInfo::getCreateTime).orderByDesc(LawyerInfo::getId);
        Page<LawyerInfo> page = lawyerInfoMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public Map<String, Object> count() {
        Map<String, Object> result = new HashMap<>();
        result.put("total", lawyerInfoMapper.selectCount(null));
        result.put("certified", lawyerInfoMapper.selectCount(
                new LambdaQueryWrapper<LawyerInfo>().eq(LawyerInfo::getStatus, 1)));
        result.put("pending", lawyerInfoMapper.selectCount(
                new LambdaQueryWrapper<LawyerInfo>().eq(LawyerInfo::getStatus, 0)));
        return result;
    }
}
