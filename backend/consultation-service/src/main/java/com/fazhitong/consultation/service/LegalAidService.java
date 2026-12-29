package com.fazhitong.consultation.service;

import com.fazhitong.common.db.BusinessNotice;
import org.springframework.jdbc.core.JdbcTemplate;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fazhitong.consultation.mapper.LawyerInfoMapper;
import org.springframework.transaction.annotation.Transactional;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.consultation.entity.LegalAid;
import com.fazhitong.consultation.mapper.LegalAidMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class LegalAidService {

    private final JdbcTemplate db;

    private final LegalAidMapper legalAidMapper;
    private final LawyerInfoMapper lawyers;

    /**
     * 提交申请(默认status=0)
     */
    public LegalAid apply(LegalAid legalAid) {
        legalAid.setStatus(0);
        legalAid.setReviewRemark(null);
        legalAid.setAssignedLawyerId(null);
        legalAid.setReviewTime(null);
        legalAidMapper.insert(legalAid);
        return legalAid;
    }

    /**
     * 我的申请列表(分页, orderByDesc createTime)
     */
    public PageResult<LegalAid> my(Long userId, PageParam pageParam) {
        Page<LegalAid> page = legalAidMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()),
                new LambdaQueryWrapper<LegalAid>()
                        .eq(LegalAid::getUserId, userId)
                        .orderByDesc(LegalAid::getCreateTime).orderByDesc(LegalAid::getId));
        page.getRecords().forEach(item -> item.setIdCard(null));
        return PageResult.of(page.getRecords(), page.getTotal(),
                (int) page.getCurrent(), (int) page.getSize());
    }

    /**
     * 管理员查看所有(分页, status可选, orderByDesc createTime)
     */
    public PageResult<LegalAid> list(Integer status, PageParam pageParam) {
        LambdaQueryWrapper<LegalAid> wrapper = new LambdaQueryWrapper<>();
        if (status != null) {
            wrapper.eq(LegalAid::getStatus, status);
        }
        wrapper.orderByDesc(LegalAid::getCreateTime).orderByDesc(LegalAid::getId);
        Page<LegalAid> page = legalAidMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        page.getRecords().forEach(item -> item.setIdCard(null));
        return PageResult.of(page.getRecords(), page.getTotal(),
                (int) page.getCurrent(), (int) page.getSize());
    }

    /**
     * 详情(null检查)
     */
    public LegalAid getById(Long id, CurrentUser user) {
        LegalAid legalAid = legalAidMapper.selectById(id);
        if (legalAid == null) {
            throw new BusinessException("法律援助申请不存在");
        }
        if (!user.isAdmin() && !user.id().equals(legalAid.getUserId())) {
            throw new BusinessException(404, "法律援助申请不存在");
        }
        if (!user.isAdmin()) legalAid.setIdCard(null);
        return legalAid;
    }

    /**
     * 审核(设置status, reviewRemark, assignedLawyerId可选, reviewTime=now)
     */
    @Transactional
    public LegalAid audit(Long id, Integer status, String remark, Long assignedLawyerId) {
        if (!Integer.valueOf(1).equals(status) && !Integer.valueOf(-1).equals(status)) {
            throw new BusinessException("请选择通过或驳回");
        }
        if (remark == null || remark.isBlank() || remark.length() > 512) {
            throw new BusinessException("请填写审核意见，最多 512 个字符");
        }
        if (assignedLawyerId != null && (status != 1 || !lawyers.isAvailable(assignedLawyerId))) {
            throw new BusinessException("通过申请时只能指派已通过审核的在用律师账号");
        }
        int changed = legalAidMapper.update(null, new LambdaUpdateWrapper<LegalAid>()
                .eq(LegalAid::getId, id).eq(LegalAid::getStatus, 0)
                .set(LegalAid::getStatus, status)
                .set(LegalAid::getReviewRemark, remark.strip())
                .set(LegalAid::getAssignedLawyerId, assignedLawyerId)
                .set(LegalAid::getReviewTime, LocalDateTime.now()));
        if (changed != 1) throw new BusinessException(409, "申请不存在或已审核，请刷新");
        LegalAid result = legalAidMapper.selectById(id);
        var notice = status == 1 ? BusinessNotice.AID_APPROVED : BusinessNotice.AID_REJECTED;
        notice.send(db, result.getUserId(), id);
        return result;
    }
}
