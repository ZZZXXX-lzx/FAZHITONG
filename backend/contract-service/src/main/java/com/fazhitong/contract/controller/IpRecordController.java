package com.fazhitong.contract.controller;

import jakarta.validation.Valid;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.contract.entity.IpRecord;
import com.fazhitong.contract.service.IpRecordService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Access(Access.Level.ENTERPRISE)
@RestController
@RequestMapping("/contract/ip")
@RequiredArgsConstructor
public class IpRecordController {

    private final IpRecordService ipRecordService;

    @PostMapping
    public ApiResult<IpRecord> create(@Valid @RequestBody IpRecord record, @RequestAttribute("enterpriseId") Long enterpriseId) {
        record.setEnterpriseId(enterpriseId);
        record.setCreateTime(null);
        return ApiResult.success(ipRecordService.create(record));
    }

    @GetMapping("/list")
    public ApiResult<PageResult<IpRecord>> list(
            @RequestAttribute("enterpriseId") Long enterpriseId,
            @RequestParam(required = false) String ipType,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Long recordId,
            PageParam pageParam) {
        return ApiResult.success(ipRecordService.list(enterpriseId, ipType, status, recordId, pageParam));
    }

    @PutMapping
    public ApiResult<IpRecord> update(@Valid @RequestBody IpRecord record, @RequestAttribute("enterpriseId") Long enterpriseId) {
        record.setEnterpriseId(enterpriseId);
        record.setCreateTime(null);
        return ApiResult.success(ipRecordService.update(record));
    }

    @DeleteMapping("/{id}")
    public ApiResult<Void> delete(@PathVariable Long id, @RequestAttribute("enterpriseId") Long enterpriseId) {
        ipRecordService.delete(id, enterpriseId);
        return ApiResult.success();
    }

    @GetMapping("/expiring")
    public ApiResult<List<IpRecord>> listExpiring(
            @RequestAttribute("enterpriseId") Long enterpriseId,
            @RequestParam(defaultValue = "90") int days) {
        return ApiResult.success(ipRecordService.listExpiring(enterpriseId, days));
    }
}
