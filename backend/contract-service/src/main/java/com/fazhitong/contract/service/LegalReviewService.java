package com.fazhitong.contract.service;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import org.springframework.transaction.annotation.Transactional;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.contract.entity.LegalReview;
import com.fazhitong.contract.mapper.LegalReviewMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class LegalReviewService {

    private final LegalReviewMapper legalReviewMapper;

    public LegalReview create(LegalReview record) {
        record.setId(null);
        record.setStatus("PENDING");
        record.setReviewer(null);
        record.setOpinion(null);
        record.setReviewTime(null);
        if (record.getReviewType() == null || record.getReviewType().isBlank()) {
            record.setReviewType("CONTRACT");
        }
        legalReviewMapper.insert(record);
        return record;
    }

    public PageResult<LegalReview> list(Long enterpriseId, String reviewType, String status, PageParam pageParam) {
        LambdaQueryWrapper<LegalReview> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(LegalReview::getEnterpriseId, enterpriseId);
        if (reviewType != null && !reviewType.isBlank()) wrapper.eq(LegalReview::getReviewType, reviewType);
        if (status != null && !status.isBlank()) wrapper.eq(LegalReview::getStatus, status);
        wrapper.orderByDesc(LegalReview::getCreateTime).orderByDesc(LegalReview::getId);
        Page<LegalReview> page = legalReviewMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    @Transactional
    public LegalReview update(LegalReview record) {
        if (record.getId() == null) throw new BusinessException("缺少记录编号");
        var scope = new LambdaUpdateWrapper<LegalReview>()
                .eq(LegalReview::getId, record.getId())
                .eq(LegalReview::getEnterpriseId, record.getEnterpriseId())
                .in(LegalReview::getStatus, "PENDING", "REVIEWING")
                .set(LegalReview::getTitle, record.getTitle())
                .set(LegalReview::getSubmitter, record.getSubmitter())
                .set(LegalReview::getContent, record.getContent())
                .set(record.getReviewType() != null, LegalReview::getReviewType, record.getReviewType());
        if (legalReviewMapper.update(null, scope) != 1) throw new BusinessException(409, "审核记录不存在或已完成");
        return legalReviewMapper.selectById(record.getId());
    }

    public void delete(Long id, Long enterpriseId) {
        int removed = legalReviewMapper.delete(new LambdaQueryWrapper<LegalReview>()
                .eq(LegalReview::getId, id)
                .eq(LegalReview::getEnterpriseId, enterpriseId));
        if (removed != 1) throw new BusinessException(404, "审核记录不存在");
    }

    @Transactional
    public LegalReview review(Long id, LegalReview req) {
        if (!"APPROVED".equals(req.getStatus()) && !"REJECTED".equals(req.getStatus())) {
            throw new BusinessException("请选择审核结论");
        }
        if (req.getReviewer() == null || req.getReviewer().isBlank() || req.getReviewer().length() > 64
                || (req.getOpinion() != null && req.getOpinion().length() > 512)) {
            throw new BusinessException("请填写审核人（最多 64 字）和审核意见（最多 512 字）");
        }
        var update = new LambdaUpdateWrapper<LegalReview>()
                .eq(LegalReview::getId, id)
                .eq(LegalReview::getEnterpriseId, req.getEnterpriseId())
                .in(LegalReview::getStatus, "PENDING", "REVIEWING")
                .set(LegalReview::getStatus, req.getStatus())
                .set(LegalReview::getReviewer, req.getReviewer().strip())
                .set(LegalReview::getOpinion, req.getOpinion())
                .set(LegalReview::getReviewTime, LocalDateTime.now());
        if (legalReviewMapper.update(null, update) != 1) throw new BusinessException(409, "审核记录不存在或已完成");
        return legalReviewMapper.selectById(id);
    }
}
