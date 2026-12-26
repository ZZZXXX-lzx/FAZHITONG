package com.fazhitong.consultation.controller;

import jakarta.validation.Valid;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.consultation.entity.LawyerClient;
import com.fazhitong.consultation.service.LawyerClientService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.LAWYER)
@RestController
@RequestMapping("/consultation/client")
@RequiredArgsConstructor
public class LawyerClientController {

    private final LawyerClientService clientService;

    @PostMapping
    public ApiResult<LawyerClient> create(@Valid @RequestBody LawyerClient c, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        c.setLawyerId(lawyerId);
        c.setCreateTime(null);
        return ApiResult.success(clientService.create(c));
    }

    @GetMapping("/list")
    public ApiResult<PageResult<LawyerClient>> list(
            @RequestAttribute("authenticatedUserId") Long lawyerId,
            @RequestParam(required = false) String keyword,
            PageParam pageParam) {
        return ApiResult.success(clientService.list(lawyerId, keyword, pageParam));
    }

    @GetMapping("/{id}")
    public ApiResult<LawyerClientService.ClientLabel> label(@PathVariable Long id,
            @RequestAttribute("authenticatedUserId") Long lawyerId) {
        return ApiResult.success(clientService.label(id, lawyerId));
    }

    @PutMapping
    public ApiResult<LawyerClient> update(@Valid @RequestBody LawyerClient c, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        c.setLawyerId(lawyerId);
        c.setCreateTime(null);
        return ApiResult.success(clientService.update(c));
    }

    @DeleteMapping("/{id}")
    public ApiResult<Void> delete(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        clientService.delete(id, lawyerId);
        return ApiResult.success();
    }
}
