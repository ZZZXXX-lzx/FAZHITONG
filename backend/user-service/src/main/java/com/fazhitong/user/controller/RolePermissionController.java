package com.fazhitong.user.controller;

import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.user.entity.Permission;
import com.fazhitong.user.entity.Role;
import com.fazhitong.user.service.OperationLogService;
import com.fazhitong.user.service.RolePermissionService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Access(Access.Level.ADMIN)
@RestController
@RequestMapping("/user/role")
@RequiredArgsConstructor
public class RolePermissionController {

    private final RolePermissionService rolePermissionService;
    private final OperationLogService operationLogService;

    @Transactional
    @PostMapping
    public ApiResult<Role> create(@RequestBody Role role,
            @RequestAttribute("currentUser") CurrentUser user,
            HttpServletRequest request) {
        Role r = rolePermissionService.createRole(role);
        operationLogService.log(user.id(), user.username(), "新增角色 " + role.getRoleName(),
                OperationLogService.clientIp(request), "成功");
        return ApiResult.success(r);
    }

    @Transactional
    @PutMapping
    public ApiResult<Role> update(@RequestBody Role role,
            @RequestAttribute("currentUser") CurrentUser user,
            HttpServletRequest request) {
        Role r = rolePermissionService.updateRole(role);
        String name = role.getRoleName() != null ? role.getRoleName() : "ID=" + role.getId();
        operationLogService.log(user.id(), user.username(), "修改角色 " + name,
                OperationLogService.clientIp(request), "成功");
        return ApiResult.success(r);
    }

    @Transactional
    @DeleteMapping("/{id}")
    public ApiResult<Void> delete(@PathVariable Long id,
            @RequestAttribute("currentUser") CurrentUser user,
            HttpServletRequest request) {
        rolePermissionService.deleteRole(id);
        operationLogService.log(user.id(), user.username(), "删除角色 ID=" + id,
                OperationLogService.clientIp(request), "成功");
        return ApiResult.success();
    }

    @GetMapping("/permissions")
    public ApiResult<List<Permission>> permissions() {
        return ApiResult.success(rolePermissionService.listPermissions());
    }

    @GetMapping("/{id}")
    public ApiResult<Map<String, Object>> detail(@PathVariable Long id) {
        return ApiResult.success(rolePermissionService.roleDetail(id));
    }

    @Transactional
    @PutMapping("/{id}/permissions")
    public ApiResult<Void> assign(@PathVariable Long id, @RequestBody List<Long> permissionIds,
            @RequestAttribute("currentUser") CurrentUser user,
            HttpServletRequest request) {
        rolePermissionService.assignPermissions(id, permissionIds);
        operationLogService.log(user.id(), user.username(), "分配角色权限 ID=" + id,
                OperationLogService.clientIp(request), "成功");
        return ApiResult.success();
    }

    @Access(Access.Level.AUTHENTICATED)
    @GetMapping("/perms")
    public ApiResult<List<String>> perms(
            @RequestAttribute("currentUser") CurrentUser user) {
        return ApiResult.success(rolePermissionService.listCodesByUserType(user.role()));
    }
}
