package com.fazhitong.casemgt.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.fazhitong.casemgt.entity.KnowledgeArticle;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface KnowledgeArticleMapper extends BaseMapper<KnowledgeArticle> {

    record Nearby(Long id, String title, LocalDateTime createTime, Integer direction) {}

    // Match the published category's default order. Rank only metadata, returning
    // at most the first four candidates and the two neighbors, never the bodies.
    @Select("""
            WITH ranked AS (
                SELECT id, title, create_time,
                       ROW_NUMBER() OVER (ORDER BY is_top DESC, create_time DESC, id DESC) AS pos
                FROM knowledge_article
                WHERE category_id = #{categoryId} AND status = 1
            )
            SELECT item.id, item.title, item.create_time,
                   CASE WHEN item.pos + 1 = anchor.pos THEN -1
                        WHEN item.pos = anchor.pos + 1 THEN 1 ELSE 0 END AS direction
            FROM ranked anchor JOIN ranked item ON item.id <> anchor.id
            WHERE anchor.id = #{id}
              AND (item.pos <= 4 OR item.pos + 1 = anchor.pos OR item.pos = anchor.pos + 1)
            ORDER BY item.pos
            """)
    List<Nearby> nearby(@Param("categoryId") Long categoryId, @Param("id") Long id);
}
