package com.fazhitong.user.entity;

import java.util.List;

/** Include historical log entries without changing their original text. */
public enum OperationType {
    ACCOUNT("账号管理", "新增账号", "修改账号", "删除账号"),
    ROLE("角色管理", "新增角色", "修改角色", "删除角色"),
    PERMISSION("权限分配", "分配角色权限"),
    CONFIG("系统配置", "修改系统配置"),
    LAWYER_REVIEW("律师审核", "通过律师资料", "驳回律师资料"),
    ENTERPRISE_REVIEW("企业审核", "通过企业资料", "驳回企业资料"),
    EXPORT("日志导出", "导出操作日志"),
    OTHER("其他");

    public final String label;
    public final List<String> prefixes;

    OperationType(String label, String... prefixes) {
        this.label = label;
        this.prefixes = List.of(prefixes);
    }

    public static OperationType of(String action) {
        if (action != null) {
            for (OperationType type : values()) {
                if (type.prefixes.stream().anyMatch(action::startsWith)) return type;
            }
        }
        return OTHER;
    }
}
