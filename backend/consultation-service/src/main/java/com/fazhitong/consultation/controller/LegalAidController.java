package com.fazhitong.consultation.controller;

import jakarta.validation.Valid;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.consultation.entity.LegalAid;
import com.fazhitong.consultation.service.LegalAidService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/consultation/legal-aid")
@RequiredArgsConstructor
public class LegalAidController {

    private final LegalAidService legalAidService;

    /**
     * 申请
     */
    @PostMapping
    public ApiResult<LegalAid> apply(@Valid @RequestBody LegalAid legalAid, @RequestAttribute("authenticatedUserId") Long userId) {
        legalAid.setId(null);
        legalAid.setCreateTime(null);
        legalAid.setUserId(userId);
        return ApiResult.success(legalAidService.apply(legalAid));
    }

    /**
     * 我的申请
     */
    @GetMapping("/my")
    public ApiResult<PageResult<LegalAid>> my(
            @RequestAttribute("authenticatedUserId") Long userId, PageParam pageParam) {
        return ApiResult.success(legalAidService.my(userId, pageParam));
    }

    /**
     * 管理员列表
     */
    @Access(Access.Level.ADMIN)
    @GetMapping("/list")
    public ApiResult<PageResult<LegalAid>> list(
            @RequestParam(required = false) Integer status,
            PageParam pageParam) {
        return ApiResult.success(legalAidService.list(status, pageParam));
    }

    /**
     * 详情
     */
    @GetMapping("/{id}")
    public ApiResult<LegalAid> getById(@PathVariable Long id, @RequestAttribute("currentUser") CurrentUser user) {
        return ApiResult.success(legalAidService.getById(id, user));
    }

    public record AuditInput(Integer status, String remark, Long assignedLawyerId) {}

    @Access(Access.Level.ADMIN)
    @PostMapping("/{id}/audit")
    public ApiResult<LegalAid> audit(@PathVariable Long id, @RequestBody(required = false) AuditInput body,
            @RequestParam(required = false) Integer status,
            @RequestParam(required = false) String remark,
            @RequestParam(required = false) Long assignedLawyerId) {
        AuditInput input = body != null ? body : new AuditInput(status, remark, assignedLawyerId);
        return ApiResult.success(legalAidService.audit(id, input.status(), input.remark(), input.assignedLawyerId()));
    }
}
