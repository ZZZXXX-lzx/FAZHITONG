package com.fazhitong.casemgt.controller;

import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.casemgt.entity.CaseGovernment;
import com.fazhitong.casemgt.service.CaseService;
import com.fazhitong.casemgt.service.CaseAnalytics;
import com.fazhitong.casemgt.service.LibraryUpdates;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Access(Access.Level.PUBLIC)
@RestController
@RequestMapping("/case")
@RequiredArgsConstructor
public class CaseController {

    private final CaseService caseService;
    private final LibraryUpdates updates;

    private final CaseAnalytics analytics;

    @GetMapping("/analytics")
    public ApiResult<Map<String,Object>> analytics(
            @RequestParam(required=false) String region, @RequestParam(required=false) String court,
            @RequestParam(required=false) String year, @RequestParam(required=false) String cause,
            @RequestParam(required=false) String label, @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(analytics.query(region,court,year,cause,label,page));
    }

    @GetMapping("/stats")
    public ApiResult<Map<String, Object>> stats() {
        var stats = caseService.stats();
        stats.put("library", updates.status(false));
        return ApiResult.success(stats);
    }

    @GetMapping("/search")
    public ApiResult<PageResult<CaseGovernment>> search(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String causeName,
            @RequestParam(required = false) String courtName,
            @RequestParam(required = false) String caseYear,
            @RequestParam(required = false) String lawArticle,
            @RequestParam(required = false) String courtLevel,
            @RequestParam(required = false) String sourceType,
            @RequestParam(required = false) String sort,
            PageParam pageParam) {
        return ApiResult.success(
                caseService.search(keyword, causeName, courtName, caseYear, lawArticle, courtLevel, sourceType, sort, pageParam));
    }

    @GetMapping("/links/records")
    public ApiResult<PageResult<CaseService.LinkedCase>> linkedCases(
            @RequestParam String sourceUrl, PageParam pageParam) {
        return ApiResult.success(caseService.linkedCases(sourceUrl, pageParam));
    }

    @GetMapping("/links")
    public ApiResult<PageResult<CaseService.CaseLink>> links(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String feed,
            @RequestParam(required = false) String year,
            @RequestParam(required = false) String coverage,
            PageParam pageParam) {
        return ApiResult.success(caseService.links(keyword, feed, year, coverage, pageParam));
    }

    @Access(Access.Level.AUTHENTICATED)
    @PostMapping("/{id}/analysis")
    public ApiResult<Map<String, String>> analyze(@PathVariable Long id) {
        return ApiResult.success(caseService.analyze(id));
    }

    @GetMapping("/{id}")
    public ApiResult<CaseGovernment> getById(@PathVariable Long id) {
        return ApiResult.success(caseService.getById(id));
    }
}
