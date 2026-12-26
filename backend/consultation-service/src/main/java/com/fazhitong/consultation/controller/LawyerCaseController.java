package com.fazhitong.consultation.controller;

import jakarta.validation.Valid;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.consultation.entity.LawyerCase;
import com.fazhitong.consultation.service.LawyerCaseService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Access(Access.Level.LAWYER)
@RestController
@RequestMapping("/consultation/case")
@RequiredArgsConstructor
public class LawyerCaseController {

    private final LawyerCaseService caseService;

    @PostMapping
    public ApiResult<LawyerCase> create(@Valid @RequestBody LawyerCase c, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        c.setLawyerId(lawyerId);
        c.setCreateTime(null);
        return ApiResult.success(caseService.create(c));
    }

    @GetMapping("/list")
    public ApiResult<PageResult<LawyerCase>> list(
            @RequestAttribute("authenticatedUserId") Long lawyerId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Long clientId,
            @RequestParam(required = false) Long caseId,
            PageParam pageParam) {
        return ApiResult.success(caseService.list(lawyerId, status, keyword, clientId, caseId, pageParam));
    }

    @PutMapping
    public ApiResult<LawyerCase> update(@Valid @RequestBody LawyerCase c, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        c.setLawyerId(lawyerId);
        c.setCreateTime(null);
        return ApiResult.success(caseService.update(c));
    }

    @PostMapping("/{id}/transition")
    public ApiResult<LawyerCase> transition(@PathVariable Long id, @RequestParam String action, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        return ApiResult.success(caseService.transition(id, action, lawyerId));
    }

    @DeleteMapping("/{id}")
    public ApiResult<Void> delete(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        caseService.delete(id, lawyerId);
        return ApiResult.success();
    }

    @GetMapping("/stats")
    public ApiResult<Map<String, Object>> stats(@RequestAttribute("authenticatedUserId") Long lawyerId) {
        return ApiResult.success(caseService.stats(lawyerId));
    }
}
