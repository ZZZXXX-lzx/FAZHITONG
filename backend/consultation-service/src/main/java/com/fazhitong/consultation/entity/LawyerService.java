package com.fazhitong.consultation.entity;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("lawyer_service")
public class LawyerService {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long userId;
    private Long lawyerId;
    @NotBlank
    @Size(max = 64)
    private String serviceType;
    @NotBlank
    @Size(max = 256)
    private String title;
    @NotBlank
    @Size(max = 15000)
    private String description;
    @Digits(integer = 8, fraction = 2)
    @PositiveOrZero
    private BigDecimal budget;
    private Integer status = 0;
    private String lawyerRemark;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;

    private LocalDateTime acceptTime;
    private LocalDateTime finishTime;
}
