package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.user.service.StudioFlow;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/studio")
@RequiredArgsConstructor
public class StudioController {
    private final StudioFlow flow;

    @PostMapping
    public ApiResult<?> create(@RequestAttribute("authenticatedUserId") long user, @RequestBody StudioFlow.Submission s) {
        return ApiResult.success(flow.create(user,s));
    }
    @GetMapping
    public ApiResult<?> list(@RequestAttribute("authenticatedUserId") long user,@RequestParam(defaultValue="1") int page) {
        return ApiResult.success(flow.list(user,page));
    }
    @GetMapping("/{id}")
    public ApiResult<?> detail(@RequestAttribute("authenticatedUserId") long user,@PathVariable String id) {
        return ApiResult.success(flow.detail(user,id));
    }
    @PostMapping("/{id}")
    public ApiResult<?> decide(@RequestAttribute("authenticatedUserId") long user,@PathVariable String id,@RequestBody StudioFlow.Decision d) {
        flow.decide(user,id,d);
        return ApiResult.success();
    }
}
