package com.fazhitong.consultation.controller;

import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.consultation.entity.Consultation;
import com.fazhitong.consultation.service.ConsultationService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/consultation")
@RequiredArgsConstructor
public class ConsultationController {

    private final ConsultationService consultationService;

    public record Question(String title, String question, String type) {}
    public record Reply(String answer) {}

    @PostMapping
    public ApiResult<Consultation> create(
            @RequestAttribute("authenticatedUserId") Long userId,
            @RequestParam(required = false) String title,
            @RequestParam(required = false) String question,
            @RequestParam(defaultValue = "AI") String type,
            @RequestBody(required = false) Question body) {
        if (body != null) {
            title = body.title();
            question = body.question();
            type = body.type() == null ? "AI" : body.type();
        }
        return ApiResult.success(consultationService.create(userId, title, question, type));
    }

    @Access(Access.Level.VERIFIED_LAWYER)
    @PostMapping("/{id}/answer")
    public ApiResult<Consultation> answer(
            @PathVariable Long id,
            @RequestAttribute("authenticatedUserId") Long lawyerId,
            @RequestParam(required = false) String answer,
            @RequestBody(required = false) Reply body) {
        if (body != null) answer = body.answer();
        return ApiResult.success(consultationService.answer(id, lawyerId, answer));
    }

    @GetMapping("/my")
    public ApiResult<PageResult<Consultation>> myConsultations(
            @RequestAttribute("authenticatedUserId") Long userId,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) Integer status, PageParam pageParam) {
        return ApiResult.success(consultationService.listByUser(userId, type, status, pageParam));
    }

    @Access(Access.Level.LAWYER)
    @GetMapping("/lawyer")
    public ApiResult<PageResult<Consultation>> lawyerConsultations(
            @RequestAttribute("authenticatedUserId") Long lawyerId, PageParam pageParam) {
        return ApiResult.success(consultationService.listByLawyer(lawyerId, pageParam));
    }

    @Access(Access.Level.VERIFIED_LAWYER)
    @GetMapping("/pending")
    public ApiResult<PageResult<Consultation>> pending(PageParam pageParam) {
        return ApiResult.success(consultationService.listPending(pageParam));
    }

    @Access(Access.Level.ADMIN)
    @GetMapping("/all")
    public ApiResult<PageResult<Consultation>> all(@RequestParam(required = false) Integer status, PageParam pageParam) {
        return ApiResult.success(consultationService.listAll(status, pageParam));
    }

    @GetMapping("/{id}")
    public ApiResult<Consultation> getById(@PathVariable Long id, @RequestAttribute("currentUser") CurrentUser user) {
        return ApiResult.success(consultationService.getById(id, user));
    }
}
