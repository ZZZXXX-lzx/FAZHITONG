package com.fazhitong.consultation.entity;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@TableName("legal_aid")
public class LegalAid {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long userId;
    @NotBlank
    @Size(max = 64)
    private String applicantName;
    @Size(max = 18)
    private String idCard;
    @NotBlank
    @Size(max = 20)
    private String phone;
    @Size(max = 256)
    private String address;
    @Size(max = 64)
    private String caseType;
    @NotBlank
    @Size(max = 15000)
    private String caseDesc;
    @Size(max = 1024)
    private String evidenceUrls;
    @Size(max = 128)
    private String incomeStatus;
    private Integer status = 0;
    private Long assignedLawyerId;
    private String reviewRemark;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;

    private LocalDateTime reviewTime;
}
