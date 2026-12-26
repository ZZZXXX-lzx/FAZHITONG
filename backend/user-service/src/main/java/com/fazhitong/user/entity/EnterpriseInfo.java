package com.fazhitong.user.entity;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@TableName("enterprise_info")
public class EnterpriseInfo {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long userId;
    @NotBlank
    @Size(max = 128)
    private String enterpriseName;
    @NotBlank
    @Size(max = 64)
    private String creditCode;
    @Size(max = 32)
    private String enterpriseScale;
    @Size(max = 64)
    private String contactName;
    @Size(max = 20)
    private String contactPhone;
    private Integer status;
    private Integer revision;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
}
