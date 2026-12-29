package com.fazhitong.consultation.service;

import com.fazhitong.common.db.BusinessNotice;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import com.fazhitong.common.security.CurrentUser;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.consultation.entity.LawyerInfo;
import com.fazhitong.consultation.entity.LawyerService;
import com.fazhitong.consultation.entity.LawyerServicePrice;
import com.fazhitong.consultation.mapper.LawyerInfoMapper;
import com.fazhitong.consultation.mapper.LawyerServiceMapper;
import com.fazhitong.consultation.mapper.LawyerServicePriceMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class LawyerServiceService {

    private final JdbcTemplate db;

    private final LawyerServiceMapper lawyerServiceMapper;
    private final LawyerServicePriceMapper lawyerServicePriceMapper;
    private final LawyerInfoMapper lawyerInfoMapper;

    /**
     * 委托创建(默认status=0)
     */
    @Transactional
    public LawyerService create(LawyerService lawyerService) {
        if (lawyerService.getLawyerId() == null || !lawyerInfoMapper.isAvailable(lawyerService.getLawyerId())) {
            throw new BusinessException("请选择已通过审核的律师");
        }
        if (lawyerService.getTitle() == null || lawyerService.getTitle().isBlank()
                || lawyerService.getDescription() == null || lawyerService.getDescription().isBlank()) {
            throw new BusinessException("请填写委托标题及详情");
        }
        lawyerService.setStatus(0);
        lawyerService.setLawyerRemark(null);
        lawyerService.setAcceptTime(null);
        lawyerService.setFinishTime(null);
        lawyerServiceMapper.insert(lawyerService);
        BusinessNotice.ASSIGNED.send(db, lawyerService.getLawyerId(), lawyerService.getId());
        return lawyerService;
    }

    /**
     * 我的委托(分页)
     */
    public PageResult<LawyerService> my(Long userId, PageParam pageParam) {
        Page<LawyerService> page = lawyerServiceMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()),
                new LambdaQueryWrapper<LawyerService>()
                        .eq(LawyerService::getUserId, userId)
                        .orderByDesc(LawyerService::getCreateTime).orderByDesc(LawyerService::getId));
        return PageResult.of(page.getRecords(), page.getTotal(),
                (int) page.getCurrent(), (int) page.getSize());
    }

    /**
     * 律师收到的委托(分页, status可选)
     */
    public PageResult<LawyerService> lawyerCases(Long lawyerId, Integer status, PageParam pageParam) {
        LambdaQueryWrapper<LawyerService> wrapper = new LambdaQueryWrapper<LawyerService>()
                .eq(LawyerService::getLawyerId, lawyerId);
        if (status != null) {
            wrapper.eq(LawyerService::getStatus, status);
        }
        wrapper.orderByDesc(LawyerService::getCreateTime).orderByDesc(LawyerService::getId);
        Page<LawyerService> page = lawyerServiceMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), wrapper);
        return PageResult.of(page.getRecords(), page.getTotal(),
                (int) page.getCurrent(), (int) page.getSize());
    }

    /**
     * 详情
     */
    public LawyerService getById(Long id, CurrentUser user) {
        LawyerService record = lawyerServiceMapper.selectById(id);
        if (record == null) throw new BusinessException(404, "委托不存在");
        if (user.isAdmin() || user.id().equals(record.getUserId())) return record;
        // A link in an old notice must obey the same current approval as the received list.
        if (!user.id().equals(record.getLawyerId()) || !lawyerInfoMapper.isAvailable(user.id())) {
            throw new BusinessException(404, "委托不存在");
        }
        return record;
    }

    @Transactional
    public LawyerService accept(Long id, Long lawyerId, String lawyerRemark) {
        if (lawyerRemark != null && lawyerRemark.length() > 500) throw new BusinessException("留言最多 500 个字符");
        return change(id, assigned(lawyerId, 0)
                .set(LawyerService::getStatus, 1)
                .set(LawyerService::getLawyerRemark, lawyerRemark)
                .set(LawyerService::getAcceptTime, LocalDateTime.now()));
    }

    @Transactional
    public LawyerService startWork(Long id, Long lawyerId) {
        return change(id, assigned(lawyerId, 1).set(LawyerService::getStatus, 2));
    }

    @Transactional
    public LawyerService finish(Long id, Long lawyerId) {
        return change(id, assigned(lawyerId, 2)
                .set(LawyerService::getStatus, 3)
                .set(LawyerService::getFinishTime, LocalDateTime.now()));
    }

    @Transactional
    public LawyerService cancel(Long id, Long userId) {
        return change(id, new LambdaUpdateWrapper<LawyerService>()
                .eq(LawyerService::getUserId, userId)
                .eq(LawyerService::getStatus, 0)
                .set(LawyerService::getStatus, 5));
    }

    private LambdaUpdateWrapper<LawyerService> assigned(Long lawyerId, int status) {
        return new LambdaUpdateWrapper<LawyerService>()
                .eq(LawyerService::getLawyerId, lawyerId)
                .eq(LawyerService::getStatus, status);
    }

    private LawyerService change(Long id, LambdaUpdateWrapper<LawyerService> update) {
        if (lawyerServiceMapper.update(null, update.eq(LawyerService::getId, id)) != 1) {
            throw new BusinessException(409, "委托不存在或状态已变化，请刷新");
        }
        LawyerService result = lawyerServiceMapper.selectById(id);
        var notice = switch (result.getStatus()) {
            case 1 -> BusinessNotice.ACCEPTED;
            case 2 -> BusinessNotice.STARTED;
            case 3 -> BusinessNotice.FINISHED;
            case 5 -> BusinessNotice.CANCELLED;
            default -> throw new IllegalStateException("未知委托状态");
        };
        notice.send(db, result.getStatus() == 5 ? result.getLawyerId() : result.getUserId(), id);
        return result;
    }

    /**
     * 查询律师服务价格
     */
    public List<LawyerServicePrice> getPrices(Long lawyerId) {
        if (!lawyerInfoMapper.isAvailable(lawyerId)) return List.of();
        return lawyerServicePriceMapper.selectList(
                new LambdaQueryWrapper<LawyerServicePrice>()
                        .eq(LawyerServicePrice::getLawyerId, lawyerId)
                        .eq(LawyerServicePrice::getStatus, 1)
                        .orderByDesc(LawyerServicePrice::getCreateTime).orderByDesc(LawyerServicePrice::getId));
    }

    /**
     * 设置/更新价格
     */
    public LawyerServicePrice setPrice(LawyerServicePrice price) {
        if (price.getStatus() == null) {
            price.setStatus(1);
        }
        if (price.getId() != null) {
            LawyerServicePrice existing = lawyerServicePriceMapper.selectById(price.getId());
            if (existing == null || !price.getLawyerId().equals(existing.getLawyerId())) {
                throw new BusinessException("价格记录不存在");
            }
            lawyerServicePriceMapper.updateById(price);
        } else {
            lawyerServicePriceMapper.insert(price);
        }
        return price;
    }

    /**
     * 查询已认证律师(关联lawyer_info表status=1, 模糊搜索specialty/lawFirm/description)
     */
    public PageResult<LawyerInfo> listLawyers(String keyword, PageParam pageParam) {
        Page<LawyerInfo> page = lawyerInfoMapper.available(
                new Page<>(pageParam.getPage(), pageParam.getSize()), keyword == null ? "" : keyword.strip());
        return PageResult.of(page.getRecords(), page.getTotal(),
                (int) page.getCurrent(), (int) page.getSize());
    }
}
