package com.fazhitong.consultation.controller;

import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.consultation.dto.TaskInput;
import com.fazhitong.consultation.dto.TaskChecklist;
import com.fazhitong.consultation.entity.LawyerTask;
import com.fazhitong.consultation.service.LawyerTaskService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.LAWYER)
@RestController
@RequestMapping("/consultation/tasks")
@RequiredArgsConstructor
public class LawyerTaskController {
    private final LawyerTaskService tasks;

    @GetMapping
    public ApiResult<PageResult<LawyerTask>> list(@RequestAttribute("authenticatedUserId") Long owner,
            @RequestParam(defaultValue = "false") boolean done, @RequestParam(required = false) Long caseId, PageParam page) {
        return ApiResult.success(tasks.list(owner, done, caseId, page));
    }

    @PostMapping
    public ApiResult<Long> create(@RequestAttribute("authenticatedUserId") Long owner,
            @Valid @RequestBody TaskInput input) {
        return ApiResult.success(tasks.create(owner, input));
    }

    @PostMapping("/case/{caseId}/checklist")
    public ApiResult<LawyerTaskService.Applied> apply(@RequestAttribute("authenticatedUserId") Long owner,
            @PathVariable Long caseId, @Valid @RequestBody TaskChecklist checklist) {
        return ApiResult.success(tasks.apply(owner, caseId, checklist));
    }

    @PutMapping("/{id}")
    public ApiResult<Void> edit(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id,
            @RequestParam int revision, @Valid @RequestBody TaskInput input) {
        tasks.edit(owner, id, revision, input);
        return ApiResult.success();
    }

    @PutMapping("/{id}/done")
    public ApiResult<Void> setDone(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id,
            @RequestParam int revision, @RequestParam boolean done) {
        tasks.setDone(owner, id, revision, done);
        return ApiResult.success();
    }

    @DeleteMapping("/{id}")
    public ApiResult<Void> delete(@RequestAttribute("authenticatedUserId") Long owner, @PathVariable Long id,
            @RequestParam int revision) {
        tasks.delete(owner, id, revision);
        return ApiResult.success();
    }
}
