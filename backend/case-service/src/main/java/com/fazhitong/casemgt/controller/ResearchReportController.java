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
import java.util.List;
import org.springframework.transaction.annotation.Transactional;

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
        String payload = checkedPayload(change.report());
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

    private String checkedPayload(JsonNode report) {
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
        return payload;
    }

    public record Version(long id, String title, int materials, String savedAt) {}

    @GetMapping("/versions")
    public ApiResult<List<Version>> versions(@RequestAttribute("authenticatedUserId") Long owner) {
        return ApiResult.success(db.query("SELECT id,title,materials,saved_at FROM research_report_version "
                + "WHERE user_id=? ORDER BY id DESC", (rs, i) -> new Version(rs.getLong(1),
                rs.getString(2), rs.getInt(3), rs.getString(4)), owner));
    }

    @Transactional
    @PostMapping("/versions")
    public ApiResult<Void> archive(@RequestAttribute("authenticatedUserId") Long owner,
                                   @RequestBody Change change) {
        JsonNode report = change.report();
        String payload = checkedPayload(report);
        String title = report.path("name").asText().strip();
        if (title.isBlank()) throw new BusinessException(400, "请先填写报告标题");
        db.queryForObject("SELECT id FROM user WHERE id=? FOR UPDATE", Long.class, owner);
        if (db.queryForObject("SELECT COUNT(*) FROM research_report_version WHERE user_id=?", Integer.class, owner) >= 100) {
            throw new BusinessException(409, "已保存 100 个版本，请先删除不需要的版本");
        }
        db.update("INSERT INTO research_report_version(user_id,title,materials,payload) VALUES (?,?,?,?)",
                owner, title, report.path("items").size(), payload);
        return ApiResult.success();
    }

    @GetMapping("/versions/{id}")
    public ApiResult<String> readVersion(@RequestAttribute("authenticatedUserId") Long owner,
                                         @PathVariable long id) {
        return ApiResult.success(db.query("SELECT payload FROM research_report_version WHERE user_id=? AND id=?",
                (rs, i) -> rs.getString(1), owner, id).stream().findFirst()
                .orElseThrow(() -> new BusinessException(404, "版本不存在，请刷新列表")));
    }

    @DeleteMapping("/versions/{id}")
    public ApiResult<Void> removeVersion(@RequestAttribute("authenticatedUserId") Long owner,
                                         @PathVariable long id) {
        if (db.update("DELETE FROM research_report_version WHERE user_id=? AND id=?", owner, id) != 1) {
            throw new BusinessException(404, "版本不存在，请刷新列表");
        }
        return ApiResult.success();
    }
}
