package com.fazhitong.payment.controller;

import com.fazhitong.common.security.Access;
import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.payment.entity.Order;
import com.fazhitong.payment.entity.Member;
import com.fazhitong.payment.service.PaymentService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/payment")
@RequiredArgsConstructor
public class PaymentController {

    private final PaymentService paymentService;

    @PostMapping("/order")
    public ApiResult<Order> createOrder(
            @RequestAttribute("authenticatedUserId") Long userId,
            @RequestParam String orderType,
            @RequestParam String plan) {
        return ApiResult.success(paymentService.createOrder(userId, orderType, plan));
    }

    @PostMapping("/pay/{orderId}")
    public ApiResult<Order> pay(@PathVariable Long orderId, @RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(paymentService.pay(orderId, userId));
    }

    @GetMapping("/orders")
    public ApiResult<PageResult<Order>> listOrders(
            @RequestAttribute("authenticatedUserId") Long userId, PageParam pageParam) {
        return ApiResult.success(paymentService.listOrders(userId, pageParam));
    }

    @Access(Access.Level.ADMIN)
    @GetMapping("/admin/orders")
    public ApiResult<PageResult<Order>> listAllOrders(PageParam pageParam,
            @RequestParam(required = false) Integer status) {
        return ApiResult.success(paymentService.listAllOrders(pageParam, status));
    }

    @Access(Access.Level.ADMIN)
    @GetMapping("/admin/stats")
    public ApiResult<Map<String, Object>> stats() {
        return ApiResult.success(paymentService.stats());
    }

    @GetMapping("/member")
    public ApiResult<Member> getMember(@RequestAttribute("authenticatedUserId") Long userId) {
        return ApiResult.success(paymentService.getMember(userId));
    }
}
