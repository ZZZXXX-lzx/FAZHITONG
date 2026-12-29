package com.fazhitong.payment.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.payment.entity.Order;
import com.fazhitong.payment.entity.Member;
import com.fazhitong.payment.mapper.OrderMapper;
import com.fazhitong.payment.mapper.MemberMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PaymentService {

    private final OrderMapper orderMapper;
    private final MemberMapper memberMapper;

    public Order createOrder(Long userId, String orderType, String plan) {
        if (!"MEMBER".equals(orderType)) throw new BusinessException("不支持的订单类型");
        String configured = switch (plan) {
            case "STANDARD" -> System.getenv("MEMBER_STANDARD_PRICE");
            case "PRO" -> System.getenv("MEMBER_PRO_PRICE");
            default -> throw new BusinessException("无效的会员套餐");
        };
        if (configured == null || configured.isBlank()) throw new BusinessException("会员价格尚未配置");
        if (!configured.matches("[0-9]{1,8}([.][0-9]{1,2})?")) {
            throw new BusinessException("会员价格配置无效");
        }
        BigDecimal amount = new BigDecimal(configured);
        if (amount.signum() <= 0) throw new BusinessException("会员价格配置无效");
        Order order = new Order();
        order.setUserId(userId);
        order.setOrderNo("FBT" + UUID.randomUUID().toString().substring(0, 16).toUpperCase());
        order.setOrderType(orderType);
        order.setMemberPlan(plan);
        order.setAmount(amount);
        order.setStatus(0);
        orderMapper.insert(order);
        return order;
    }

    /** 未接入支付渠道前禁止客户端改变支付状态，亦不授予会员权益。 */
    public Order pay(Long orderId, Long userId) {
        Order order = orderMapper.selectById(orderId);
        if (order == null || !userId.equals(order.getUserId())) throw new BusinessException("订单不存在");
        throw new BusinessException("支付渠道尚未接入，暂不支持支付");
    }

    public PageResult<Order> listOrders(Long userId, PageParam pageParam) {
        Page<Order> page = orderMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()),
                new LambdaQueryWrapper<Order>()
                        .eq(Order::getUserId, userId)
                        .orderByDesc(Order::getCreateTime).orderByDesc(Order::getId));
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public PageResult<Order> listAllOrders(PageParam pageParam, Integer status) {
        LambdaQueryWrapper<Order> qw = new LambdaQueryWrapper<Order>()
                .orderByDesc(Order::getCreateTime).orderByDesc(Order::getId);
        if (status != null) {
            qw.eq(Order::getStatus, status);
        }
        Page<Order> page = orderMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()), qw);
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    /** 财务统计汇总：总收入、本月收入、订单总量及各状态数量 */
    public Map<String, Object> stats() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("totalIncome", sumPaidAmount(null));
        result.put("monthIncome", sumPaidAmount(LocalDate.now().withDayOfMonth(1).atStartOfDay()));
        result.put("totalOrders", orderMapper.selectCount(null));
        result.put("pendingOrders", countByStatus(0));
        result.put("paidOrders", countByStatus(1));
        result.put("cancelledOrders", countByStatus(2));
        return result;
    }

    private BigDecimal sumPaidAmount(LocalDateTime from) {
        QueryWrapper<Order> qw = new QueryWrapper<Order>()
                .select("COALESCE(SUM(amount),0) AS total")
                .eq("status", 1);
        if (from != null) {
            qw.ge("pay_time", from);
        }
        Map<String, Object> row = orderMapper.selectMaps(qw).get(0);
        Object v = row.values().iterator().next();
        return v == null ? BigDecimal.ZERO : new BigDecimal(v.toString());
    }

    private long countByStatus(int status) {
        return orderMapper.selectCount(
                new LambdaQueryWrapper<Order>().eq(Order::getStatus, status));
    }

    public Member getMember(Long userId) {
        return memberMapper.selectOne(
                new LambdaQueryWrapper<Member>().eq(Member::getUserId, userId));
    }
}
