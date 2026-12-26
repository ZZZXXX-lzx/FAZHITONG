package com.fazhitong.contract.service;

import java.util.Map;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.utils.BusinessDate;
import com.fazhitong.contract.dto.Deadline;
import com.fazhitong.contract.entity.ContractVersion;
import com.fazhitong.contract.entity.EnterpriseContract;
import com.fazhitong.contract.mapper.ContractVersionMapper;
import com.fazhitong.contract.mapper.EnterpriseContractMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
@RequiredArgsConstructor
public class ContractWorkspace {
    private final EnterpriseContractMapper contracts;
    private final ContractVersionMapper versions;

    public Map<String, Object> summary(Long workspace) {
        return contracts.summary(workspace);
    }

    @Transactional
    public EnterpriseContract create(Long workspace, Long author, EnterpriseContract form) {
        if (form.getTitle() == null || form.getTitle().isBlank() || form.getTitle().length() > 256) {
            throw new BusinessException("合同名称须为 1 到 256 个字符");
        }
        if (form.getSignDate() != null && form.getExpireDate() != null
                && form.getExpireDate().isBefore(form.getSignDate())) {
            throw new BusinessException("到期日不能早于签署日");
        }
        EnterpriseContract contract = new EnterpriseContract();
        contract.setEnterpriseId(workspace);
        contract.setTitle(form.getTitle().strip());
        contract.setContractNo(form.getContractNo());
        contract.setPartyA(form.getPartyA());
        contract.setPartyB(form.getPartyB());
        contract.setAmount(form.getAmount());
        contract.setSignDate(form.getSignDate());
        contract.setExpireDate(form.getExpireDate());
        contract.setFileUrl(form.getFileUrl());
        contract.setStatus("DRAFT");
        boolean hasText = form.getContent() != null && !form.getContent().isBlank();
        contract.setRevision(hasText ? 1 : 0);
        contracts.insert(contract);
        if (hasText) append(contract.getId(), 1, author, form.getContent(), "初始版本");
        return contract;
    }

    public PageResult<EnterpriseContract> list(Long workspace, String keyword, String status, PageParam paging) {
        var query = new LambdaQueryWrapper<EnterpriseContract>()
                .eq(EnterpriseContract::getEnterpriseId, workspace)
                .orderByDesc(EnterpriseContract::getId);
        if (keyword != null && !keyword.isBlank()) {
            String word = keyword.strip();
            query.and(w -> w.like(EnterpriseContract::getTitle, word)
                    .or().like(EnterpriseContract::getContractNo, word)
                    .or().like(EnterpriseContract::getPartyA, word)
                    .or().like(EnterpriseContract::getPartyB, word));
        }
        if (status != null && !status.isBlank()) query.eq(EnterpriseContract::getStatus, status);
        Page<EnterpriseContract> page = contracts.selectPage(new Page<>(paging.getPage(), paging.getSize()), query);
        page.getRecords().forEach(ContractWorkspace::remainingDays);
        return PageResult.of(page.getRecords(), page.getTotal(), paging.getPage(), paging.getSize());
    }

    public EnterpriseContract get(Long workspace, Long id) {
        EnterpriseContract record = contracts.selectOne(new LambdaQueryWrapper<EnterpriseContract>()
                .eq(EnterpriseContract::getId, id)
                .eq(EnterpriseContract::getEnterpriseId, workspace));
        if (record == null) throw new BusinessException(404, "合同不存在");
        remainingDays(record);
        return record;
    }

    public List<ContractVersion> history(Long workspace, Long id) {
        get(workspace, id);
        return versions.selectList(new LambdaQueryWrapper<ContractVersion>()
                .select(ContractVersion::getRevision, ContractVersion::getChangeNote, ContractVersion::getCreateTime)
                .eq(ContractVersion::getContractId, id)
                .orderByDesc(ContractVersion::getRevision));
    }

    public ContractVersion version(Long workspace, Long id, int revision) {
        get(workspace, id);
        ContractVersion result = versions.selectOne(new LambdaQueryWrapper<ContractVersion>()
                .eq(ContractVersion::getContractId, id)
                .eq(ContractVersion::getRevision, revision));
        if (result == null) throw new BusinessException(404, "合同版本不存在");
        return result;
    }

    @Transactional
    public ContractVersion revise(Long workspace, Long id, Long author, int baseRevision, String text, String note) {
        if (baseRevision < 0 || baseRevision == Integer.MAX_VALUE) throw new BusinessException("版本号不正确");
        var update = scope(workspace, id, baseRevision)
                .eq(EnterpriseContract::getStatus, "DRAFT")
                .set(EnterpriseContract::getRevision, baseRevision + 1);
        apply(update);
        return append(id, baseRevision + 1, author, text, note);
    }

    private ContractVersion append(Long id, int revision, Long author, String text, String note) {
        if (text == null || text.isBlank() || text.length() > 50000) {
            throw new BusinessException("合同正文须为 1 到 50000 个字符");
        }
        if (note != null && note.length() > 256) throw new BusinessException("修改说明最多 256 个字符");
        ContractVersion item = new ContractVersion();
        item.setContractId(id);
        item.setAuthorId(author);
        item.setRevision(revision);
        item.setContent(text);
        item.setChangeNote(note == null || note.isBlank() ? "修改正文" : note.strip());
        versions.insert(item);
        return item;
    }

    @Transactional
    public EnterpriseContract transition(Long workspace, Long id, int revision, String action, String signer) {
        var update = scope(workspace, id, revision);
        switch (action) {
            case "SUBMIT" -> {
                if (revision < 1) throw new BusinessException("请先保存合同正文");
                update.eq(EnterpriseContract::getStatus, "DRAFT").set(EnterpriseContract::getStatus, "PENDING_SIGN");
            }
            case "RETURN" -> update.eq(EnterpriseContract::getStatus, "PENDING_SIGN")
                    .set(EnterpriseContract::getStatus, "DRAFT");
            case "SIGN" -> {
                if (signer == null || signer.isBlank() || signer.length() > 64) {
                    throw new BusinessException("请填写实际签署人，最多 64 个字符");
                }
                // 仅登记线下签署信息，不签发或伪造电子签章凭据。
                update.eq(EnterpriseContract::getStatus, "PENDING_SIGN")
                        .set(EnterpriseContract::getStatus, "SIGNED")
                        .set(EnterpriseContract::getSignerName, signer.strip())
                        .set(EnterpriseContract::getSignTime, LocalDateTime.now());
            }
            case "ARCHIVE" -> update.eq(EnterpriseContract::getStatus, "SIGNED")
                    .set(EnterpriseContract::getStatus, "ARCHIVED")
                    .set(EnterpriseContract::getArchiveTime, LocalDateTime.now());
            case "VOID" -> update.in(EnterpriseContract::getStatus, "DRAFT", "PENDING_SIGN")
                    .set(EnterpriseContract::getStatus, "VOID");
            default -> throw new BusinessException("无效的合同操作");
        }
        apply(update);
        return get(workspace, id);
    }

    private LambdaUpdateWrapper<EnterpriseContract> scope(Long workspace, Long id, int revision) {
        return new LambdaUpdateWrapper<EnterpriseContract>()
                .eq(EnterpriseContract::getEnterpriseId, workspace)
                .eq(EnterpriseContract::getId, id)
                .eq(EnterpriseContract::getRevision, revision);
    }

    private void apply(LambdaUpdateWrapper<EnterpriseContract> update) {
        if (contracts.update(null, update) != 1) {
            throw new BusinessException(409, "合同不存在或版本、状态已变化，请刷新后再试");
        }
    }

    public PageResult<Deadline> deadlines(Long workspace, int days, PageParam params) {
        if (days < 0 || days > 366) throw new BusinessException(400, "提醒天数须在 0 到 366 之间");
        LocalDate today = BusinessDate.today();
        var page = contracts.deadlines(new Page<>(params.getPage(), params.getSize()),
                workspace, today, today.plusDays(days + 1L));
        return PageResult.of(page.getRecords(), page.getTotal(), params.getPage(), params.getSize());
    }

    public List<EnterpriseContract> expiring(Long workspace, int days) {
        if (days < 0 || days > 366) throw new BusinessException("提醒天数须在 0 到 366 之间");
        LocalDate today = BusinessDate.today();
        List<EnterpriseContract> list = contracts.selectList(new LambdaQueryWrapper<EnterpriseContract>()
                .eq(EnterpriseContract::getEnterpriseId, workspace)
                .in(EnterpriseContract::getStatus, "SIGNED", "PENDING_SIGN")
                .between(EnterpriseContract::getExpireDate, today, today.plusDays(days))
                .orderByAsc(EnterpriseContract::getExpireDate));
        list.forEach(ContractWorkspace::remainingDays);
        return list;
    }

    private static void remainingDays(EnterpriseContract contract) {
        if (contract.getExpireDate() != null) {
            contract.setDaysToExpire((int) ChronoUnit.DAYS.between(BusinessDate.today(), contract.getExpireDate()));
        }
    }
}
