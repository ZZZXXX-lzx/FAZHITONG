package com.fazhitong.contract.entity;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;
import java.time.LocalDateTime;

/**
 * 知识产权台账
 */
@Data
@TableName("ip_record")
public class IpRecord {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long enterpriseId;
    /** 类型：TRADEMARK 商标 / PATENT 专利 / COPYRIGHT 著作权 */
    @Pattern(regexp = "TRADEMARK|PATENT|COPYRIGHT")
    private String ipType;
    /** 名称 */
    @NotBlank
    @Size(max = 200)
    private String name;
    /** 注册号 / 申请号 / 登记号 */
    @Size(max = 128)
    private String registerNo;
    /** 权利状态：PENDING 申请中 / GRANTED 已授权 / INVALID 已失效 */
    @Pattern(regexp = "PENDING|GRANTED|INVALID")
    private String status;
    /** 申请日期 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDateTime applyDate;
    /** 到期日期 */
    @TableField(updateStrategy = FieldStrategy.ALWAYS)
    private LocalDateTime expireDate;
    /** 权利人 */
    @Size(max = 128)
    private String owner;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
    /** 距离到期剩余天数（非数据库字段） */
    @TableField(exist = false)
    private Integer daysToExpire;

    @AssertTrue(message = "到期日期不能早于申请日期")
    @com.fasterxml.jackson.annotation.JsonIgnore
    public boolean isDateRangeValid() {
        return applyDate == null || expireDate == null || !expireDate.isBefore(applyDate);
    }
}
