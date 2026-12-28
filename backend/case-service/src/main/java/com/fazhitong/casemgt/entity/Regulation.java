package com.fazhitong.casemgt.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

@Data
@TableName("regulation")
public class Regulation {
    @TableId(type = IdType.AUTO)
    private Long id;
    @TableField(updateStrategy = FieldStrategy.NEVER)
    private Integer revision;
    private String title;
    private String lawType;
    private String issuingAuthority;
    private String publishDate;
    private String effectiveDate;
    private String status;
    private String content;
    private String keywords;
    private String sourceUrl;
    @TableField(exist = false)
    private String editionLabel;
    public record Edition(Long id, String publishDate, String effectiveDate, String editionLabel,
                          String status, Long articleCount) {}
    @TableField(exist = false)
    private List<Edition> editions;
    @TableField(exist = false)
    private List<RegulationArticle> articles;
    @TableField(exist = false)
    private Long articleCount;
    @TableField(exist = false)
    private List<RegulationArticle> matchArticles;
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
}
