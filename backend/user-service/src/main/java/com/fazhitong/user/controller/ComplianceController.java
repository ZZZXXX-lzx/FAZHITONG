package com.fazhitong.user.controller;

import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.user.service.ComplianceService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Access(Access.Level.ENTERPRISE)
@RestController
@RequestMapping("/user/compliance")
@RequiredArgsConstructor
public class ComplianceController {

    private final ComplianceService complianceService;

    /**
     * 获取问卷（含已有草稿答案）
     */
    @GetMapping("/questions")
    public ApiResult<Map<String, Object>> questions(@RequestAttribute("enterpriseId") Long enterpriseId) {
        return ApiResult.success(complianceService.getQuestions(enterpriseId));
    }

    public record Submission(List<ComplianceService.Answer> answers, boolean submit) {}

    @PostMapping("/answers")
    public ApiResult<Map<String, Object>> submitAnswers(@RequestBody Submission body,
            @RequestAttribute("enterpriseId") Long enterpriseId) {
        return ApiResult.success(complianceService.submitAnswers(enterpriseId, body.answers(), body.submit()));
    }

    /**
     * 获取最近一次报告
     */
    @GetMapping("/report")
    public ApiResult<Map<String, Object>> report(@RequestAttribute("enterpriseId") Long enterpriseId) {
        return ApiResult.success(complianceService.latestReport(enterpriseId));
    }
}
