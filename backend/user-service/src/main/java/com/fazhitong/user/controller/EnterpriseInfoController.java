package com.fazhitong.user.controller;

import com.fazhitong.user.service.OperationLogService;
import com.fazhitong.user.service.ProfileReviews;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.transaction.annotation.Transactional;
import jakarta.validation.Valid;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.user.entity.EnterpriseInfo;
import com.fazhitong.user.service.EnterpriseInfoService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.ENTERPRISE)
@RestController
@RequestMapping("/user/enterprise")
@RequiredArgsConstructor
public class EnterpriseInfoController {

    private final EnterpriseInfoService enterpriseInfoService;

    private final OperationLogService logs;

    @GetMapping("/info/{userId}")
    public ApiResult<EnterpriseInfo> getByUserId(@PathVariable Long userId, @RequestAttribute("currentUser") CurrentUser user) {
        if (!user.isAdmin() && !user.id().equals(userId)) throw new BusinessException(403, "无权查看其他账号信息");
        return ApiResult.success(enterpriseInfoService.getByUserId(userId));
    }

    @PostMapping("/submit")
    public ApiResult<EnterpriseInfo> submit(@Valid @RequestBody EnterpriseInfo info, @RequestAttribute("authenticatedUserId") Long userId) {
        info.setUserId(userId);
        info.setId(null);
        info.setCreateTime(null);
        return ApiResult.success(enterpriseInfoService.submit(info));
    }

    @Access(Access.Level.ADMIN)
    @Transactional
    @PostMapping("/audit/{id}")
    public ApiResult<EnterpriseInfo> audit(@PathVariable Long id, @RequestParam int status,
                                     @RequestParam(required = false) Integer revision,
                                     @RequestBody(required = false) ProfileReviews.Input input,
                                     @RequestAttribute("currentUser") CurrentUser user, HttpServletRequest request) {
        EnterpriseInfo audited = enterpriseInfoService.audit(id, status, revision, input);
        logs.log(user.id(), user.username(), (status == 1 ? "通过" : "驳回") + "企业资料 #" + id
                + " V" + audited.getRevision(), OperationLogService.clientIp(request), "成功");
        return ApiResult.success(audited);
    }

    @Access(Access.Level.ADMIN)
    @GetMapping("/list")
    public ApiResult<PageResult<EnterpriseInfo>> list(
            @RequestParam(required = false) Integer status,
            PageParam pageParam) {
        return ApiResult.success(enterpriseInfoService.list(status, pageParam));
    }
}
