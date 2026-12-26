package com.fazhitong.user.controller;

import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.user.service.OperationLogService;
import com.fazhitong.user.service.SystemConfigService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/user/system-config")
@RequiredArgsConstructor
public class SystemConfigController {

    private final SystemConfigService systemConfigService;
    private final OperationLogService operationLogService;

    @Access(Access.Level.PUBLIC)
    @GetMapping
    public ApiResult<Map<String, String>> get() {
        return ApiResult.success(systemConfigService.getMap());
    }

    @Access(Access.Level.ADMIN)
    @Transactional
    @PutMapping
    public ApiResult<Void> save(@RequestBody Map<String, String> config,
            @RequestAttribute("currentUser") CurrentUser user,
            HttpServletRequest request) {
        systemConfigService.saveAll(config);
        operationLogService.log(user.id(), user.username(), "修改系统配置",
                OperationLogService.clientIp(request), "成功");
        return ApiResult.success();
    }
}
