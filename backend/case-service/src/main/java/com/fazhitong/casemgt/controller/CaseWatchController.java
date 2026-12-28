package com.fazhitong.casemgt.controller;

import com.fazhitong.casemgt.service.CaseWatch;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/case/watch")
@RequiredArgsConstructor
public class CaseWatchController {
    private final CaseWatch watches;

    @GetMapping
    public ApiResult<?> list(@RequestAttribute("authenticatedUserId") long user) {
        return ApiResult.success(watches.list(user));
    }

    @PostMapping("/search/{searchId}")
    public ApiResult<?> start(@RequestAttribute("authenticatedUserId") long user, @PathVariable long searchId) {
        return ApiResult.success(watches.start(user, searchId));
    }

    @GetMapping("/{id}")
    public ApiResult<?> hits(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestParam(defaultValue="1") int page, @RequestParam(defaultValue="false") boolean unread) {
        return ApiResult.success(watches.hits(user, id, page, unread));
    }

    @PostMapping("/{id}/read")
    public ApiResult<?> read(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestBody List<Long> cases) {
        watches.read(user, id, cases);
        return ApiResult.success();
    }

    @PostMapping("/{id}/check")
    public ApiResult<?> check(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(watches.check(user, id));
    }

    @DeleteMapping("/{id}")
    public ApiResult<?> stop(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        watches.stop(user, id);
        return ApiResult.success();
    }
}
