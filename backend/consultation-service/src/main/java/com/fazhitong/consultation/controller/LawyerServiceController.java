package com.fazhitong.consultation.controller;

import jakarta.validation.Valid;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.consultation.entity.LawyerInfo;
import com.fazhitong.consultation.entity.LawyerService;
import com.fazhitong.consultation.entity.LawyerServicePrice;
import com.fazhitong.consultation.service.LawyerServiceService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/consultation/lawyer-service")
@RequiredArgsConstructor
public class LawyerServiceController {

    private final LawyerServiceService lawyerServiceService;
    public record AcceptInput(String lawyerRemark) {}

    /**
     * 创建委托
     */
    @PostMapping
    public ApiResult<LawyerService> create(@Valid @RequestBody LawyerService lawyerService, @RequestAttribute("authenticatedUserId") Long userId) {
        lawyerService.setId(null);
        lawyerService.setCreateTime(null);
        lawyerService.setUserId(userId);
        return ApiResult.success(lawyerServiceService.create(lawyerService));
    }

    /**
     * 我的委托
     */
    @GetMapping("/my")
    public ApiResult<PageResult<LawyerService>> my(
            @RequestAttribute("authenticatedUserId") Long userId, PageParam pageParam) {
        return ApiResult.success(lawyerServiceService.my(userId, pageParam));
    }

    /**
     * 律师收到的委托
     */
    @Access(Access.Level.VERIFIED_LAWYER)
    @GetMapping("/lawyer")
    public ApiResult<PageResult<LawyerService>> lawyerCases(
            @RequestAttribute("authenticatedUserId") Long lawyerId,
            @RequestParam(required = false) Integer status,
            PageParam pageParam) {
        return ApiResult.success(
                lawyerServiceService.lawyerCases(lawyerId, status, pageParam));
    }

    /**
     * 详情
     */
    @GetMapping("/{id}")
    public ApiResult<LawyerService> getById(@PathVariable Long id, @RequestAttribute("currentUser") CurrentUser user) {
        return ApiResult.success(lawyerServiceService.getById(id, user));
    }

    /**
     * 接单
     */
    @Access(Access.Level.VERIFIED_LAWYER)
    @PostMapping("/{id}/accept")
    public ApiResult<LawyerService> accept(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId,
            @RequestBody(required = false) AcceptInput body,
            @RequestParam(required = false) String lawyerRemark) {
        if (body != null) lawyerRemark = body.lawyerRemark();
        return ApiResult.success(lawyerServiceService.accept(id, userId, lawyerRemark));
    }

    /**
     * 开始服务
     */
    @Access(Access.Level.VERIFIED_LAWYER)
    @PostMapping("/{id}/start")
    public ApiResult<LawyerService> start(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(lawyerServiceService.startWork(id, userId));
    }

    /**
     * 完成
     */
    @Access(Access.Level.VERIFIED_LAWYER)
    @PostMapping("/{id}/finish")
    public ApiResult<LawyerService> finish(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(lawyerServiceService.finish(id, userId));
    }

    /**
     * 取消
     */
    @PostMapping("/{id}/cancel")
    public ApiResult<LawyerService> cancel(@PathVariable Long id, @RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(lawyerServiceService.cancel(id, userId));
    }

    /**
     * 查律师价格
     */
    @Access(Access.Level.PUBLIC)
    @GetMapping("/prices/{lawyerId}")
    public ApiResult<List<LawyerServicePrice>> prices(@PathVariable Long lawyerId) {
        return ApiResult.success(lawyerServiceService.getPrices(lawyerId));
    }

    /**
     * 设置价格
     */
    @Access(Access.Level.VERIFIED_LAWYER)
    @PostMapping("/prices")
    public ApiResult<LawyerServicePrice> setPrice(@RequestBody LawyerServicePrice price, @RequestAttribute("authenticatedUserId") Long lawyerId) {
        price.setLawyerId(lawyerId);
        price.setCreateTime(null);
        return ApiResult.success(lawyerServiceService.setPrice(price));
    }

    /**
     * 律师大厅
     */
    @Access(Access.Level.PUBLIC)
    @GetMapping("/lawyers")
    public ApiResult<PageResult<LawyerInfo>> lawyers(
            @RequestParam(required = false) String keyword,
            PageParam pageParam) {
        return ApiResult.success(lawyerServiceService.listLawyers(keyword, pageParam));
    }
}
