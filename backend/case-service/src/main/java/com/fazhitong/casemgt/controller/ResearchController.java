package com.fazhitong.casemgt.controller;

import com.fazhitong.casemgt.service.ResearchLibrary;
import com.fazhitong.casemgt.service.ResearchLibrary.*;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.security.CurrentUser;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/case/research")
@RequiredArgsConstructor
public class ResearchController {
    private final ResearchLibrary library;

    @GetMapping
    public ApiResult<PageResult<Entry>> list(@RequestAttribute("currentUser") CurrentUser user,
            @ModelAttribute Filter filters, PageParam page) {
        if (filters.caseId() != null && !Access.Level.LAWYER.allows(user)) {
            throw new BusinessException(403, "无权访问案件资料");
        }
        return ApiResult.success(library.list(user.id(), filters, page));
    }

    @GetMapping("/folders")
    public ApiResult<List<Folder>> folders(@RequestAttribute("authenticatedUserId") Long owner) {
        return ApiResult.success(library.folders(owner));
    }

    @GetMapping("/find")
    public ApiResult<Entry> find(@RequestAttribute("authenticatedUserId") Long owner,
            @RequestParam String kind, @RequestParam Long targetId) {
        return ApiResult.success(library.find(owner, kind, targetId));
    }

    @PostMapping
    public ApiResult<Entry> save(@RequestAttribute("authenticatedUserId") Long owner, @RequestParam String kind,
            @RequestParam Long targetId, @Valid @RequestBody Annotation body) {
        return ApiResult.success(library.save(owner, kind, targetId, body));
    }

    @GetMapping("/{id}/source")
    public ApiResult<Source> source(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id) {
        return ApiResult.success(library.source(owner, id));
    }

    @PutMapping("/{id}")
    public ApiResult<Void> edit(@RequestAttribute("authenticatedUserId") Long owner,
            @PathVariable Long id, @RequestParam int revision, @Valid @RequestBody Annotation body) {
        library.edit(owner, id, revision, body);
        return ApiResult.success();
    }

    @PutMapping("/{id}/acknowledge")
    public ApiResult<Void> acknowledge(@RequestAttribute("authenticatedUserId") Long owner,
            @PathVariable Long id, @RequestParam int revision, @Valid @RequestBody Review review) {
        library.acknowledge(owner, id, revision, review);
        return ApiResult.success();
    }

    @DeleteMapping("/{id}")
    public ApiResult<Void> remove(@RequestAttribute("authenticatedUserId") Long owner,
            @PathVariable Long id, @RequestParam int revision) {
        library.remove(owner, id, revision);
        return ApiResult.success();
    }

    @Access(Access.Level.LAWYER)
    @PostMapping("/{id}/cases/{caseId}")
    public ApiResult<Void> link(@RequestAttribute("authenticatedUserId") Long owner,
            @PathVariable Long id, @PathVariable Long caseId) {
        library.link(owner, id, caseId, true);
        return ApiResult.success();
    }

    @Access(Access.Level.LAWYER)
    @DeleteMapping("/{id}/cases/{caseId}")
    public ApiResult<Void> unlink(@RequestAttribute("authenticatedUserId") Long owner,
            @PathVariable Long id, @PathVariable Long caseId) {
        library.link(owner, id, caseId, false);
        return ApiResult.success();
    }
}
