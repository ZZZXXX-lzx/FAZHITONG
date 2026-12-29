package com.fazhitong.casemgt.controller;

import com.fazhitong.casemgt.service.LibraryUpdates;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Access(Access.Level.ADMIN)
@RestController
@RequestMapping("/case/library")
@RequiredArgsConstructor
public class LibraryUpdatesController {
    private final LibraryUpdates updates;

    @GetMapping("/status")
    public ApiResult<Map<String, Object>> status() {
        return ApiResult.success(updates.status(true));
    }

    @PostMapping("/reviews/search")
    public ApiResult<Map<String, Object>> reviews(@RequestBody LibraryUpdates.ReviewFilter filter) {
        return ApiResult.success(updates.reviews(filter));
    }

    @PostMapping("/reviews/export")
    public ApiResult<Map<String, Object>> exportReviews(@RequestBody LibraryUpdates.ReviewFilter filter) {
        return ApiResult.success(updates.exportReviews(filter));
    }

    @PostMapping("/reviews/recheck")
    public ApiResult<Map<String, Object>> recheck(@RequestBody LibraryUpdates.Recheck request) {
        return ApiResult.success(updates.recheck(request));
    }

    @GetMapping("/quality")
    public ApiResult<Map<String, Object>> quality() {
        return ApiResult.success(updates.quality());
    }

    @PostMapping("/sync")
    public ApiResult<Map<String, Object>> request() {
        return ApiResult.success(updates.request());
    }
}
