package com.fazhitong.casemgt.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.security.Access;
import tools.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/case/research/report")
@RequiredArgsConstructor
public class ResearchReportController {
    private final JdbcTemplate db;

    public record Draft(String revision, String payload) {}
    public record Change(String revision, JsonNode report) {}

    @GetMapping
    public ApiResult<Draft> read(@RequestAttribute("authenticatedUserId") Long owner) {
        return ApiResult.success(db.query("SELECT revision,payload FROM research_report WHERE user_id=?",
                (rs, index) -> new Draft(rs.getString(1), rs.getString(2)), owner)
                .stream().findFirst().orElse(new Draft(null, null)));
    }

    @PutMapping
    public ApiResult<String> write(@RequestAttribute("authenticatedUserId") Long owner,
                                   @RequestBody Change change) {
        JsonNode report = change.report();
        if (report == null || !report.path("schema").isInt() || report.path("schema").intValue() != 1
                || !report.path("items").isArray() || report.path("items").size() > 200
                || !report.path("name").isTextual() || report.path("name").asText().length() > 80
                || !report.path("notes").isTextual() || report.path("notes").asText().length() > 4000
                || !report.path("date").isTextual()) {
            throw new BusinessException(400, "请检查报告格式，最多保存 200 份材料");
        }
        String payload = report.toString();
        if (payload.getBytes(StandardCharsets.UTF_8).length > 1048576) {
            throw new BusinessException(400, "报告超过 1 MB，请精简后保存");
        }
        // Never reuse a revision, even after deletion and recreation.
        String next = UUID.randomUUID().toString();
        if (change.revision() == null) {
            try {
                db.update("INSERT INTO research_report(user_id,revision,payload) VALUES (?,?,?)",
                        owner, next, payload);
            } catch (DuplicateKeyException ex) {
                throw conflict();
            }
        } else if (db.update("UPDATE research_report SET revision=?,payload=? WHERE user_id=? AND revision=?",
                next, payload, owner, change.revision()) != 1) {
            throw conflict();
        }
        return ApiResult.success(next);
    }

    @DeleteMapping
    public ApiResult<Void> delete(@RequestAttribute("authenticatedUserId") Long owner,
                                  @RequestParam String revision) {
        if (db.update("DELETE FROM research_report WHERE user_id=? AND revision=?", owner, revision) != 1) {
            throw conflict();
        }
        return ApiResult.success();
    }

    private BusinessException conflict() {
        return new BusinessException(409, "账号草稿已存在、变更或删除，请先读取核对");
    }
}
