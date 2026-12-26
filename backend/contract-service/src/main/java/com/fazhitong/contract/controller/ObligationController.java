package com.fazhitong.contract.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.contract.dto.ObligationAction;
import com.fazhitong.contract.dto.ObligationInput;
import com.fazhitong.contract.service.ObligationQuery;
import com.fazhitong.contract.service.ObligationService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.ENTERPRISE)
@RestController
@RequestMapping("/contract/enterprise/obligations")
@RequiredArgsConstructor
public class ObligationController {
    private final ObligationService obligations;
    private final ObligationQuery query;

    @GetMapping
    public ApiResult<ObligationQuery.Board> board(@RequestAttribute("enterpriseId") Long workspace,
            @ModelAttribute ObligationQuery.Filter filters, PageParam page) {
        return ApiResult.success(query.board(workspace, filters, page));
    }

    @GetMapping("/summary")
    public ApiResult<ObligationQuery.Counts> summary(@RequestAttribute("enterpriseId") Long workspace) {
        return ApiResult.success(query.summary(workspace));
    }

    @GetMapping("/{id}/history")
    public ApiResult<PageResult<ObligationQuery.Event>> history(@RequestAttribute("enterpriseId") Long workspace,
            @PathVariable Long id, PageParam page) {
        return ApiResult.success(query.history(workspace, id, page));
    }

    @PostMapping
    public ApiResult<Long> create(@RequestAttribute("enterpriseId") Long workspace,
            @RequestAttribute("authenticatedUserId") Long author, @RequestParam Long contractId,
            @RequestParam int contractRevision, @Valid @RequestBody ObligationInput form) {
        return ApiResult.success(obligations.create(workspace, author, contractId, contractRevision, form));
    }

    @PutMapping("/{id}")
    public ApiResult<Void> edit(@RequestAttribute("enterpriseId") Long workspace,
            @RequestAttribute("authenticatedUserId") Long author, @PathVariable Long id,
            @RequestParam int revision, @Valid @RequestBody ObligationInput form) {
        obligations.edit(workspace, author, id, revision, form);
        return ApiResult.success();
    }

    @PostMapping("/{id}/transition")
    public ApiResult<Void> transition(@RequestAttribute("enterpriseId") Long workspace,
            @RequestAttribute("authenticatedUserId") Long author, @PathVariable Long id,
            @RequestParam int revision, @Valid @RequestBody ObligationAction action) {
        obligations.transition(workspace, author, id, revision, action);
        return ApiResult.success();
    }
}
