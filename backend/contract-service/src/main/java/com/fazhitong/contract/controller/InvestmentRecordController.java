package com.fazhitong.contract.controller;

import jakarta.validation.Valid;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.contract.entity.InvestmentRecord;
import com.fazhitong.contract.service.InvestmentRecordService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.ENTERPRISE)
@RestController
@RequestMapping("/contract/investment")
@RequiredArgsConstructor
public class InvestmentRecordController {

    private final InvestmentRecordService investmentRecordService;

    @PostMapping
    public ApiResult<InvestmentRecord> create(@Valid @RequestBody InvestmentRecord record, @RequestAttribute("enterpriseId") Long enterpriseId) {
        record.setEnterpriseId(enterpriseId);
        record.setCreateTime(null);
        return ApiResult.success(investmentRecordService.create(record));
    }

    @GetMapping("/list")
    public ApiResult<PageResult<InvestmentRecord>> list(
            @RequestAttribute("enterpriseId") Long enterpriseId,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String status,
            PageParam pageParam) {
        return ApiResult.success(investmentRecordService.list(enterpriseId, type, status, pageParam));
    }

    @PutMapping
    public ApiResult<InvestmentRecord> update(@Valid @RequestBody InvestmentRecord record, @RequestAttribute("enterpriseId") Long enterpriseId) {
        record.setEnterpriseId(enterpriseId);
        record.setCreateTime(null);
        return ApiResult.success(investmentRecordService.update(record));
    }

    @DeleteMapping("/{id}")
    public ApiResult<Void> delete(@PathVariable Long id, @RequestAttribute("enterpriseId") Long enterpriseId) {
        investmentRecordService.delete(id, enterpriseId);
        return ApiResult.success();
    }
}
