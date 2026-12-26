package com.fazhitong.contract.entity;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Size;
import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 企业投融资台账
 */
@Data
@TableName("investment_record")
public class InvestmentRecord {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long enterpriseId;
    /** 类型：FINANCING 融资 / INVESTMENT 对外投资 */
    @Pattern(regexp = "FINANCING|INVESTMENT")
    private String type;
    /** 轮次：天使轮 / Pre-A / A轮 / B轮 / C轮 / D轮 / 战略投资 / 其他 */
    @Size(max = 32)
    private String round;
    /** 投资方 / 被投企业 */
    @Size(max = 128)
    private String investor;
    /** 金额（万元） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    @PositiveOrZero
    @Digits(integer = 16, fraction = 2)
    private BigDecimal amount;
    /** 投后估值（万元） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    @PositiveOrZero
    @Digits(integer = 16, fraction = 2)
    private BigDecimal valuation;
    /** 股权比例（%） */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    @PositiveOrZero
    @DecimalMax("100")
    @Digits(integer = 3, fraction = 4)
    private BigDecimal equityRatio;
    /** 时间 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDateTime investDate;
    /** 状态：PLANNED 计划中 / IN_PROGRESS 进行中 / COMPLETED 已完成 / TERMINATED 已终止 */
    @Pattern(regexp = "PLANNED|IN_PROGRESS|COMPLETED|TERMINATED")
    private String status;
    /** 备注 */
    @Size(max = 512)
    private String remark;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
}
