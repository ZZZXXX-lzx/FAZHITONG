package com.fazhitong.user.service.agenda;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class AgendaAccess {
    private final JdbcTemplate db;

    record Scope(long owner, String role, Long workspace, Long caseId, Long contractId, String linkedTitle) {
        boolean lawyer() { return "LAWYER".equals(role) || "ADMIN".equals(role); }
    }

    Scope resolve(CurrentUser user, Long caseId, Long contractId, boolean lock) {
        if (caseId != null && contractId != null) throw new BusinessException(400, "每次只能关联一个案件或合同");
        Long workspace = null;
        if ("ENTERPRISE".equals(user.role()) || user.isAdmin()) {
            workspace = db.queryForObject("SELECT MAX(id) FROM enterprise_workspace WHERE user_id=?", Long.class, user.id());
            if (workspace == null && !user.isAdmin()) throw new BusinessException(403, "企业工作空间未初始化，请重新登录");
        }
        String linked = null;
        String suffix = lock ? " FOR SHARE" : "";
        if (caseId != null) {
            if (!"LAWYER".equals(user.role()) && !user.isAdmin()) throw new BusinessException(403, "无法关联案件");
            linked = db.queryForList("SELECT COALESCE(NULLIF(case_name,''),'未命名案件') FROM lawyer_case"
                    + " WHERE id=? AND lawyer_id=?" + suffix, String.class, caseId, user.id()).stream()
                    .findFirst().orElseThrow(() -> new BusinessException(404, "案件不存在或不可用"));
        }
        if (contractId != null) {
            if (workspace == null) throw new BusinessException(403, "无法关联合同");
            linked = db.queryForList("SELECT COALESCE(NULLIF(title,''),'未命名合同') FROM enterprise_contract"
                    + " WHERE id=? AND enterprise_id=?" + suffix, String.class, contractId, workspace).stream()
                    .findFirst().orElseThrow(() -> new BusinessException(404, "合同不存在或不可用"));
        }
        return new Scope(user.id(), user.role(), workspace, caseId, contractId, linked);
    }
}
