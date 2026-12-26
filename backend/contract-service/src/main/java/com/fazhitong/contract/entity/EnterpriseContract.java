package com.fazhitong.contract.entity;

import jakarta.validation.constraints.Size;
import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@TableName("enterprise_contract")
public class EnterpriseContract {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long enterpriseId;
    private String title;
    @Size(max = 64)
    private String contractNo;
    @Size(max = 512)
    private String fileUrl;
    @Size(max = 128)
    private String partyA;
    @Size(max = 128)
    private String partyB;
    @Size(max = 64)
    private String amount;
    /** DRAFT 草稿 / PENDING_SIGN 待签署 / SIGNED 已签署 / ARCHIVED 已归档 / VOID 已作废 */
    private String status;
    private LocalDate signDate;
    private LocalDate expireDate;
    private Integer revision;
    @TableField(exist = false)
    private String content;
    /** 签署人 */
    private String signerName;
    /** 旧版签章字段，仅供历史数据展示 */
    private String signCertNo;
    /** 签署时间 */
    private LocalDateTime signTime;
    /** 归档时间 */
    private LocalDateTime archiveTime;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    /** 距离到期剩余天数（非数据库字段，用于到期预警展示） */
    @TableField(exist = false)
    private Integer daysToExpire;
}
