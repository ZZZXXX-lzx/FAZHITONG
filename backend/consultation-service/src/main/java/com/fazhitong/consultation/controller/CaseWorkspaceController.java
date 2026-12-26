package com.fazhitong.consultation.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.consultation.service.CaseWorkspaceService;
import com.fazhitong.consultation.service.CaseWorkspaceService.Activity;
import com.fazhitong.consultation.service.CaseWorkspaceService.Document;
import com.fazhitong.consultation.service.CaseWorkspaceService.Overview;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.LAWYER)
@RestController
@RequestMapping("/consultation/case/{id}/workspace")
@RequiredArgsConstructor
public class CaseWorkspaceController {
    private final CaseWorkspaceService workspace;
    public record Note(@NotBlank @Size(max = 4000) String content) {}

    @GetMapping
    public ApiResult<Overview> overview(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id) {
        return ApiResult.success(workspace.overview(owner, id));
    }

    @GetMapping("/activities")
    public ApiResult<PageResult<Activity>> activities(@RequestAttribute("authenticatedUserId") Long owner,
            @PathVariable Long id, @RequestParam(defaultValue = "") String kind,
            @RequestParam(defaultValue = "") String keyword, PageParam page) {
        return ApiResult.success(workspace.activities(owner, id, kind, keyword, page));
    }

    @PostMapping("/notes")
    public ApiResult<Void> add(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id,
            @Valid @RequestBody Note input) {
        workspace.addNote(owner, id, input.content());
        return ApiResult.success();
    }

    @PutMapping("/notes/{note}")
    public ApiResult<Void> edit(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id,
            @PathVariable Long note, @RequestParam int revision, @Valid @RequestBody Note input) {
        workspace.changeNote(owner, id, note, revision, input.content());
        return ApiResult.success();
    }

    @DeleteMapping("/notes/{note}")
    public ApiResult<Void> delete(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id,
            @PathVariable Long note, @RequestParam int revision) {
        workspace.changeNote(owner, id, note, revision, null);
        return ApiResult.success();
    }

    @GetMapping("/documents")
    public ApiResult<PageResult<Document>> documents(@RequestAttribute("authenticatedUserId") Long owner,
            @PathVariable Long id, @RequestParam(defaultValue = "true") boolean linked,
            @RequestParam(defaultValue = "") String keyword, PageParam page) {
        return ApiResult.success(workspace.documents(owner, id, linked, keyword, page));
    }

    @PostMapping("/documents/{document}")
    public ApiResult<Void> link(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id,
            @PathVariable Long document) {
        workspace.link(owner, id, document, true);
        return ApiResult.success();
    }

    @DeleteMapping("/documents/{document}")
    public ApiResult<Void> unlink(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id,
            @PathVariable Long document) {
        workspace.link(owner, id, document, false);
        return ApiResult.success();
    }
}
