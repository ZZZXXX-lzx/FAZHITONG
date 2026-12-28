package com.fazhitong.casemgt.controller;

import com.fazhitong.casemgt.service.CaseFollow;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/case/follow")
@RequiredArgsConstructor
public class CaseFollowController {
    private final CaseFollow watches;

    @GetMapping
    public ApiResult<?> list(@RequestAttribute("authenticatedUserId") long user) {
        return ApiResult.success(watches.list(user));
    }

    @GetMapping("/timeline")
    public ApiResult<?> timeline(@RequestAttribute("authenticatedUserId") long user) {
        return ApiResult.success(watches.timeline(user));
    }

    @PostMapping("/check-all")
    public ApiResult<?> checkAll(@RequestAttribute("authenticatedUserId") long user) {
        return ApiResult.success(watches.checkAll(user));
    }

    @PostMapping("/case/{caseId}")
    public ApiResult<?> start(@RequestAttribute("authenticatedUserId") long user, @PathVariable long caseId) {
        return ApiResult.success(watches.start(user, caseId));
    }

    @GetMapping("/{id}")
    public ApiResult<?> history(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(watches.history(user, id));
    }

    @PostMapping("/{id}/check")
    public ApiResult<?> check(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(watches.check(user, id));
    }

    @PostMapping("/{id}/read/{through}")
    public ApiResult<?> read(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id, @PathVariable long through) {
        return ApiResult.success(watches.read(user, id, through));
    }

    @DeleteMapping("/{id}")
    public ApiResult<?> stop(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(watches.stop(user, id));
    }
}
