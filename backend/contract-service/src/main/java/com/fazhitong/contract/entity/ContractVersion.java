package com.fazhitong.contract.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/** 每次保存新增一条记录，审查和对比始终对应固定正文。 */
@Data
@TableName("contract_version")
public class ContractVersion {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long contractId;
    private Integer revision;
    private String content;
    private String changeNote;
    private Long authorId;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
}
