package com.fazhitong.user.entity;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@TableName("lawyer_info")
public class LawyerInfo {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long userId;
    @NotBlank
    @Size(max = 64)
    private String practiceCertNo;
    @NotBlank
    @Size(max = 128)
    private String lawFirm;
    @NotBlank
    @Size(max = 256)
    private String specialty;
    @Min(0)
    @Max(80)
    private Integer yearsExp;
    @Size(max = 4000)
    private String description;
    private Integer status;
    private Integer revision;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
}
