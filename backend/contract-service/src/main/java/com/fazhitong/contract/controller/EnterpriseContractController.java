package com.fazhitong.contract.controller;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.contract.dto.Deadline;
import com.fazhitong.contract.entity.ContractVersion;
import com.fazhitong.contract.entity.EnterpriseContract;
import com.fazhitong.contract.service.ContractService;
import com.fazhitong.contract.service.ContractWorkspace;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Access(Access.Level.ENTERPRISE)
@RestController
@RequestMapping("/contract/enterprise")
@RequiredArgsConstructor
public class EnterpriseContractController {
    private final ContractWorkspace contracts;
    private final ContractService reviews;

    public record RevisionInput(@NotNull Integer baseRevision, String content, String changeNote) {}

    @PostMapping
    public ApiResult<EnterpriseContract> create(@RequestAttribute("enterpriseId") Long workspace,
            @RequestAttribute("authenticatedUserId") Long author, @Valid @RequestBody EnterpriseContract form) {
        return ApiResult.success(contracts.create(workspace, author, form));
    }

    @GetMapping("/summary")
    public ApiResult<Map<String, Object>> summary(@RequestAttribute("enterpriseId") Long workspace) {
        return ApiResult.success(contracts.summary(workspace));
    }

    @GetMapping("/list")
    public ApiResult<PageResult<EnterpriseContract>> list(@RequestAttribute("enterpriseId") Long workspace,
            @RequestParam(required = false) String keyword, @RequestParam(required = false) String status,
            PageParam pageParam) {
        return ApiResult.success(contracts.list(workspace, keyword, status, pageParam));
    }

    @GetMapping("/deadlines")
    public ApiResult<PageResult<Deadline>> deadlines(@RequestAttribute("enterpriseId") Long workspace,
            @RequestParam(defaultValue = "30") int days, PageParam params) {
        return ApiResult.success(contracts.deadlines(workspace, days, params));
    }

    @GetMapping("/expiring")
    public ApiResult<List<EnterpriseContract>> expiring(@RequestAttribute("enterpriseId") Long workspace,
            @RequestParam(defaultValue = "30") int days) {
        return ApiResult.success(contracts.expiring(workspace, days));
    }

    @GetMapping("/{id}")
    public ApiResult<EnterpriseContract> get(@RequestAttribute("enterpriseId") Long workspace,
            @PathVariable Long id) {
        return ApiResult.success(contracts.get(workspace, id));
    }

    @PostMapping("/{id}/transition")
    public ApiResult<EnterpriseContract> transition(@RequestAttribute("enterpriseId") Long workspace,
            @PathVariable Long id, @RequestParam int revision, @RequestParam String action,
            @RequestParam(required = false) String signerName) {
        return ApiResult.success(contracts.transition(workspace, id, revision, action, signerName));
    }

    @GetMapping("/{id}/versions")
    public ApiResult<List<ContractVersion>> history(@RequestAttribute("enterpriseId") Long workspace,
            @PathVariable Long id) {
        return ApiResult.success(contracts.history(workspace, id));
    }

    @PostMapping("/{id}/versions")
    public ApiResult<ContractVersion> revise(@RequestAttribute("enterpriseId") Long workspace,
            @RequestAttribute("authenticatedUserId") Long author, @PathVariable Long id,
            @Valid @RequestBody RevisionInput form) {
        return ApiResult.success(contracts.revise(workspace, id, author, form.baseRevision(),
                form.content(), form.changeNote()));
    }

    @GetMapping("/{id}/versions/{revision}")
    public ApiResult<ContractVersion> version(@RequestAttribute("enterpriseId") Long workspace,
            @PathVariable Long id, @PathVariable int revision) {
        return ApiResult.success(contracts.version(workspace, id, revision));
    }

    @PostMapping("/{id}/versions/{revision}/review")
    public ApiResult<Map<String, Object>> review(@RequestAttribute("enterpriseId") Long workspace,
            @RequestAttribute("authenticatedUserId") Long author, @PathVariable Long id,
            @PathVariable int revision, @RequestParam(defaultValue = "GENERAL") String dimension) {
        ContractVersion snapshot = contracts.version(workspace, id, revision);
        return ApiResult.success(reviews.aiReview(snapshot.getContent(), dimension, author, workspace, snapshot));
    }

    @GetMapping("/{id}/versions/{revision}/review")
    public ApiResult<Map<String, Object>> latestReview(@RequestAttribute("enterpriseId") Long workspace,
            @PathVariable Long id, @PathVariable int revision) {
        EnterpriseContract record = contracts.get(workspace, id);
        if (revision < 1 || revision > record.getRevision()) throw new BusinessException(404, "合同版本不存在");
        return ApiResult.success(reviews.latestReview(workspace, id, revision));
    }
}
