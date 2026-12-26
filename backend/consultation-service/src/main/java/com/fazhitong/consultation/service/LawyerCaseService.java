package com.fazhitong.consultation.service;

import com.fazhitong.consultation.entity.LawyerClient;
import com.fazhitong.consultation.mapper.LawyerClientMapper;
import org.springframework.transaction.annotation.Transactional;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.consultation.entity.LawyerCase;
import com.fazhitong.consultation.mapper.LawyerCaseMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class LawyerCaseService {

    private final LawyerCaseMapper caseMapper;

    private final LawyerClientMapper clientMapper;
    private final CaseWorkspaceService workspace;

    private void linkClient(LawyerCase c) {
        c.setLinkedClientName(null);
        if (c.getClientId() == null) return;
        LawyerClient client = clientMapper.selectOne(new LambdaQueryWrapper<LawyerClient>()
                .eq(LawyerClient::getLawyerId, c.getLawyerId())
                .eq(LawyerClient::getId, c.getClientId()).last("FOR UPDATE"));
        if (client == null) throw new BusinessException(404, "所选客户不存在");
        c.setLinkedClientName(client.getClientName());
        c.setClientName(client.getClientName());
    }

    @Transactional
    public LawyerCase create(LawyerCase c) {
        linkClient(c);
        c.setId(null);
        c.setStatus("IN_PROGRESS");
        c.setCloseTime(null);
        caseMapper.insert(c);
        workspace.record(c.getLawyerId(), c.getId(), "CASE", "创建案件");
        return c;
    }

    public PageResult<LawyerCase> list(Long lawyerId, String status, String keyword, Long clientId, Long caseId, PageParam pageParam) {
        var page = caseMapper.list(new Page<>(pageParam.getPage(), pageParam.getSize()), lawyerId,
                status == null || status.isBlank() ? null : status,
                keyword == null || keyword.isBlank() ? null : keyword.strip(), clientId, caseId);
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    @Transactional
    public LawyerCase update(LawyerCase c) {
        linkClient(c);
        // 状态只允许通过下方的条件更新流转。
        c.setStatus(null);
        c.setCloseTime(null);
        if (c.getId() == null) throw new BusinessException("缺少记录编号");
        var scope = new LambdaQueryWrapper<LawyerCase>()
                .eq(LawyerCase::getId, c.getId())
                .eq(LawyerCase::getLawyerId, c.getLawyerId());
        if (c.getClientId() != null) {
            // Editing a note after a directory rename must not silently rewrite the original party.
            var previous = caseMapper.selectOne(new LambdaQueryWrapper<LawyerCase>()
                    .select(LawyerCase::getClientId, LawyerCase::getClientName)
                    .eq(LawyerCase::getLawyerId, c.getLawyerId())
                    .eq(LawyerCase::getId, c.getId()).last("FOR UPDATE"));
            if (previous != null && c.getClientId().equals(previous.getClientId())) {
                c.setClientName(previous.getClientName());
            }
        }
        if (caseMapper.update(c, scope) != 1) {
            throw new BusinessException(404, "案件不存在");
        }
        workspace.record(c.getLawyerId(), c.getId(), "CASE", "更新案件资料");
        LawyerCase saved = caseMapper.selectOne(scope);
        saved.setLinkedClientName(c.getLinkedClientName());
        return saved;
    }

    /** 状态流转：结案 / 归档 / 重新承办 */
    @Transactional
    public LawyerCase transition(Long id, String action, Long lawyerId) {
        var update = new LambdaUpdateWrapper<LawyerCase>()
                .eq(LawyerCase::getId, id).eq(LawyerCase::getLawyerId, lawyerId);
        switch (action) {
            case "CLOSE" -> update.eq(LawyerCase::getStatus, "IN_PROGRESS")
                    .set(LawyerCase::getStatus, "CLOSED")
                    .set(LawyerCase::getCloseTime, LocalDateTime.now());
            case "ARCHIVE" -> update.eq(LawyerCase::getStatus, "CLOSED")
                    .set(LawyerCase::getStatus, "ARCHIVED");
            case "REOPEN" -> update.eq(LawyerCase::getStatus, "ARCHIVED")
                    .set(LawyerCase::getStatus, "IN_PROGRESS")
                    .set(LawyerCase::getCloseTime, null);
            default -> throw new BusinessException("非法的状态操作");
        }
        if (caseMapper.update(null, update) != 1) {
            throw new BusinessException(409, "案件不存在或状态已变化，请刷新");
        }
        workspace.record(lawyerId, id, "CASE", switch (action) {
            case "CLOSE" -> "案件结案";
            case "ARCHIVE" -> "案件归档";
            default -> "重新承办";
        });
        return caseMapper.selectById(id);
    }

    public void delete(Long id, Long lawyerId) {
        int removed = caseMapper.delete(new LambdaQueryWrapper<LawyerCase>()
                .eq(LawyerCase::getId, id)
                .eq(LawyerCase::getLawyerId, lawyerId));
        if (removed != 1) throw new BusinessException(404, "案件不存在");
    }

    /** 案件统计：按状态分组计数 */
    public Map<String, Object> stats(Long lawyerId) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("total", caseMapper.selectCount(
                new LambdaQueryWrapper<LawyerCase>().eq(LawyerCase::getLawyerId, lawyerId)));
        result.put("inProgress", caseMapper.selectCount(
                new LambdaQueryWrapper<LawyerCase>()
                        .eq(LawyerCase::getLawyerId, lawyerId)
                        .eq(LawyerCase::getStatus, "IN_PROGRESS")));
        result.put("closed", caseMapper.selectCount(
                new LambdaQueryWrapper<LawyerCase>()
                        .eq(LawyerCase::getLawyerId, lawyerId)
                        .eq(LawyerCase::getStatus, "CLOSED")));
        return result;
    }
}
