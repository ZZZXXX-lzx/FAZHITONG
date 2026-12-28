package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.user.service.LawWatch;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/law-watch")
@RequiredArgsConstructor
public class LawWatchController {
    private final LawWatch watch;

    @GetMapping
    public ApiResult<?> list(@RequestAttribute("authenticatedUserId") long user) {
        return ApiResult.success(watch.list(user));
    }

    @PostMapping("/{lawId}")
    public ApiResult<?> subscribe(@RequestAttribute("authenticatedUserId") long user, @PathVariable long lawId) {
        watch.add(user, lawId);
        return ApiResult.success();
    }

    @PostMapping("/check")
    public ApiResult<?> check(@RequestAttribute("authenticatedUserId") long user) {
        return ApiResult.success(watch.check(user));
    }

    @DeleteMapping("/{id}")
    public ApiResult<?> remove(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        watch.remove(user, id);
        return ApiResult.success();
    }
}
