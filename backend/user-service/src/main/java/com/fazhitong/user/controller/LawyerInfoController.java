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
import com.fazhitong.user.entity.LawyerInfo;
import com.fazhitong.user.service.LawyerInfoService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.LAWYER)
@RestController
@RequestMapping("/user/lawyer")
@RequiredArgsConstructor
public class LawyerInfoController {

    private final LawyerInfoService lawyerInfoService;

    private final OperationLogService logs;

    @GetMapping("/info/{userId}")
    public ApiResult<LawyerInfo> getByUserId(@PathVariable Long userId, @RequestAttribute("currentUser") CurrentUser user) {
        if (!user.isAdmin() && !user.id().equals(userId)) throw new BusinessException(403, "无权查看其他账号信息");
        return ApiResult.success(lawyerInfoService.getByUserId(userId));
    }

    @PostMapping("/submit")
    public ApiResult<LawyerInfo> submit(@Valid @RequestBody LawyerInfo info, @RequestAttribute("authenticatedUserId") Long userId) {
        info.setUserId(userId);
        info.setId(null);
        info.setCreateTime(null);
        return ApiResult.success(lawyerInfoService.submit(info));
    }

    @Access(Access.Level.ADMIN)
    @Transactional
    @PostMapping("/audit/{id}")
    public ApiResult<LawyerInfo> audit(@PathVariable Long id, @RequestParam int status,
                                     @RequestParam(required = false) Integer revision,
                                     @RequestBody(required = false) ProfileReviews.Input input,
                                     @RequestAttribute("currentUser") CurrentUser user, HttpServletRequest request) {
        LawyerInfo audited = lawyerInfoService.audit(id, status, revision, input);
        logs.log(user.id(), user.username(), (status == 1 ? "通过" : "驳回") + "律师资料 #" + id
                + " V" + audited.getRevision(), OperationLogService.clientIp(request), "成功");
        return ApiResult.success(audited);
    }

    @Access(Access.Level.ADMIN)
    @GetMapping("/list")
    public ApiResult<PageResult<LawyerInfo>> list(
            @RequestParam(required = false) Integer status,
            PageParam pageParam) {
        return ApiResult.success(lawyerInfoService.list(status, pageParam));
    }
}
