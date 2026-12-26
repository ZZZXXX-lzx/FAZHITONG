package com.fazhitong.consultation.controller;

import jakarta.validation.Valid;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.consultation.entity.TeamMember;
import com.fazhitong.consultation.service.TeamMemberService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.LAWYER)
@RestController
@RequestMapping("/consultation/team")
@RequiredArgsConstructor
public class TeamMemberController {

    private final TeamMemberService teamMemberService;

    @PostMapping
    public ApiResult<TeamMember> create(@Valid @RequestBody TeamMember m, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        m.setLawyerId(lawyerId);
        m.setCreateTime(null);
        return ApiResult.success(teamMemberService.create(m));
    }

    @GetMapping("/list")
    public ApiResult<PageResult<TeamMember>> list(
            @RequestAttribute("authenticatedUserId") Long lawyerId,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String status,
            PageParam pageParam) {
        return ApiResult.success(teamMemberService.list(lawyerId, keyword, status, pageParam));
    }

    @PutMapping
    public ApiResult<TeamMember> update(@Valid @RequestBody TeamMember m, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        m.setLawyerId(lawyerId);
        m.setCreateTime(null);
        return ApiResult.success(teamMemberService.update(m));
    }

    @DeleteMapping("/{id}")
    public ApiResult<Void> delete(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        teamMemberService.delete(id, lawyerId);
        return ApiResult.success();
    }
}
