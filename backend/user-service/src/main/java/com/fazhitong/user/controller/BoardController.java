package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.user.service.TaskBoard;
import com.fazhitong.user.service.TaskMaterials;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/board")
@RequiredArgsConstructor
public class BoardController {
    private final TaskBoard tasks;
    private final TaskMaterials materials;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    @GetMapping
    public ApiResult<?> list(@RequestAttribute("authenticatedUserId") long user,
            @RequestParam(required=false) Long caseId, @RequestParam(required=false) String keyword,
            @RequestParam(defaultValue="ALL") String view, @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(tasks.list(user, caseId, keyword, view, page));
    }

    @GetMapping("/cases")
    public ApiResult<?> cases(@RequestAttribute("authenticatedUserId") long user,
            @RequestParam(required=false) String keyword, @RequestParam(defaultValue="false") boolean mine,
            @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(tasks.cases(user, keyword, mine, page));
    }

    public record Search(Boolean cases, Long caseId, String view, Boolean mine, String keyword, int page) {}

    // Keep free-text searches out of the portal's HTTP access logs.
    @PostMapping("/search")
    public ApiResult<?> search(@RequestAttribute("authenticatedUserId") long user, @RequestBody Search query) {
        if (Boolean.TRUE.equals(query.cases()))
            return ApiResult.success(tasks.cases(user, query.keyword(), Boolean.TRUE.equals(query.mine()), query.page()));
        String view = query.view() == null ? "ALL" : query.view();
        return ApiResult.success(tasks.list(user, query.caseId(), query.keyword(), view, query.page()));
    }

    @GetMapping("/cases/{caseId}/progress")
    public ApiResult<?> progress(@RequestAttribute("authenticatedUserId") long user, @PathVariable long caseId,
            @RequestParam(defaultValue="false") boolean titles) {
        return ApiResult.success(tasks.progress(user, caseId, titles));
    }

    @GetMapping("/cases/{caseId}/history")
    public ApiResult<?> events(@RequestAttribute("authenticatedUserId") long user, @PathVariable long caseId,
            @RequestParam(required=false) Long before) {
        return ApiResult.success(tasks.history(user, null, caseId, before));
    }

    @PostMapping
    public ApiResult<?> assign(@RequestAttribute("authenticatedUserId") long user, @RequestBody TaskBoard.Assignment a) {
        return ApiResult.success(tasks.assign(user, a));
    }

    @GetMapping("/{id}")
    public ApiResult<?> detail(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(tasks.detail(user, id));
    }

    @GetMapping("/{id}/history")
    public ApiResult<?> history(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestParam(required=false) Long before) {
        return ApiResult.success(tasks.history(user, id, null, before));
    }

    @PostMapping("/{id}")
    public ApiResult<?> change(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestBody TaskBoard.Change change) {
        tasks.change(user, id, change);
        return ApiResult.success();
    }

    @PostMapping("/{id}/materials")
    public ApiResult<?> share(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestBody TaskMaterials.Upload upload) {
        return ApiResult.success(materials.add(user, id, upload));
    }

    @PostMapping("/{id}/materials/{mid}/read")
    public ApiResult<?> read(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @PathVariable long mid) {
        return ApiResult.success(java.util.Map.of("body", materials.read(user, id, mid)));
    }

    @PostMapping("/{id}/materials/{mid}")
    public ApiResult<?> permit(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @PathVariable long mid, @RequestBody TaskMaterials.Permission p) {
        materials.permit(user, id, mid, p);
        return ApiResult.success();
    }

    @DeleteMapping("/{id}/materials/{mid}")
    public ApiResult<?> remove(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @PathVariable long mid, @RequestParam int revision) {
        materials.remove(user, id, mid, revision);
        return ApiResult.success();
    }
}
