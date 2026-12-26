package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.user.service.SavedSearchService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/saved-searches")
@RequiredArgsConstructor
public class SavedSearchController {
    private final SavedSearchService searches;

    @GetMapping
    public ApiResult<List<SavedSearchService.Entry>> list(
            @RequestAttribute("authenticatedUserId") long owner, @RequestParam String kind) {
        return ApiResult.success(searches.list(owner, kind));
    }

    @PostMapping
    public ApiResult<Void> save(@RequestAttribute("authenticatedUserId") long owner,
                                @RequestBody SavedSearchService.Input input) {
        searches.save(owner, input);
        return ApiResult.success();
    }

    @DeleteMapping("/{id}")
    public ApiResult<Void> remove(@RequestAttribute("authenticatedUserId") long owner, @PathVariable long id) {
        searches.remove(owner, id);
        return ApiResult.success();
    }
}
