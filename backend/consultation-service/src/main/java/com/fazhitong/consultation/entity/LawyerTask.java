package com.fazhitong.consultation.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@TableName("lawyer_task")
public class LawyerTask {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long lawyerId;
    private String title;
    private Long caseId;
    @TableField(exist = false)
    private String caseName;
    private LocalDate dueDate;
    private Boolean done;
    private Integer revision;
    private LocalDateTime createTime;
    private LocalDateTime completedAt;
}
