package com.fazhitong.contract.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.contract.entity.ContractRecord;
import com.fazhitong.contract.entity.ContractReviewRisk;
import com.fazhitong.contract.service.ContractService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/contract")
@RequiredArgsConstructor
public class ContractController {
    private final ContractService service;

    public record ReviewInput(String text, String dimension) {}

    @PostMapping("/upload")
    public ApiResult<ContractRecord> upload(@RequestAttribute("authenticatedUserId") Long userId,
            @RequestParam String title, @RequestParam String fileUrl) {
        return ApiResult.success(service.uploadReview(userId, title, fileUrl));
    }

    @PostMapping("/{id}/review")
    public ApiResult<ContractRecord> review(@RequestAttribute("authenticatedUserId") Long userId,
            @PathVariable Long id, @RequestParam String riskReport, @RequestParam String riskLevel) {
        return ApiResult.success(service.reviewResult(userId, id, riskReport, riskLevel));
    }

    @GetMapping("/records")
    public ApiResult<PageResult<ContractRecord>> listRecords(
            @RequestAttribute("authenticatedUserId") Long userId, PageParam pageParam) {
        return ApiResult.success(service.listRecords(userId, pageParam));
    }

    @PostMapping("/ai-review")
    public ApiResult<Map<String, Object>> aiReview(@RequestAttribute("authenticatedUserId") Long userId,
            @RequestBody ReviewInput body) {
        return ApiResult.success(service.aiReview(body.text(), body.dimension(), userId, null, null));
    }

    @GetMapping("/ai-review/{taskId}/risks")
    public ApiResult<List<ContractReviewRisk>> listRisks(
            @RequestAttribute("authenticatedUserId") Long userId, @PathVariable Long taskId) {
        return ApiResult.success(service.listRisks(userId, taskId));
    }
}
