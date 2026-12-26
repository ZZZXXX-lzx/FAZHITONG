package com.fazhitong.user.controller;

import com.fazhitong.common.security.Access;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.user.entity.OperationLog;
import com.fazhitong.user.entity.OperationType;
import com.fazhitong.user.service.OperationLogService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

@Access(Access.Level.ADMIN)
@RestController
@RequestMapping("/user/operation-log")
@RequiredArgsConstructor
public class OperationLogController {

    private final OperationLogService operationLogService;

    @GetMapping("/types")
    public ApiResult<Map<String, String>> types() {
        Map<String, String> options = new LinkedHashMap<>();
        for (OperationType type : OperationType.values()) options.put(type.name(), type.label);
        return ApiResult.success(options);
    }

    @GetMapping("/list")
    public ApiResult<PageResult<OperationLog>> list(PageParam pageParam, OperationLogService.Filter filter) {
        return ApiResult.success(operationLogService.pageList(pageParam, filter));
    }

    @PostMapping("/export")
    public ApiResult<OperationLogService.Export> export(@RequestBody OperationLogService.Filter filter,
            @RequestAttribute("currentUser") CurrentUser user, HttpServletRequest request) {
        var file = operationLogService.export(filter);
        operationLogService.log(user.id(), user.username(), "导出操作日志 " + file.count() + " 条",
                OperationLogService.clientIp(request), "成功");
        return ApiResult.success(file);
    }
}
