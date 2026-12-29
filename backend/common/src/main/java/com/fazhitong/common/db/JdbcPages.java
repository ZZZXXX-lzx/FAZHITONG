package com.fazhitong.common.db;

import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.util.List;
import java.util.Map;

/** Use the same tenant scope and filters for the count and records. SQL fragments are server constants. */
public final class JdbcPages {
    private JdbcPages() {}

    public static <T> PageResult<T> select(NamedParameterJdbcTemplate db, Class<T> type, PageParam page,
            String columns, String fromWhere, String orderBy, Map<String, ?> params) {
        long count = db.queryForObject("SELECT COUNT(*) " + fromWhere, params, Long.class);
        return selectCounted(db, type, page, columns, fromWhere, orderBy, params, count);
    }

    /** Reuse a count already computed for this exact scope in the same snapshot. */
    public static <T> PageResult<T> selectCounted(NamedParameterJdbcTemplate db, Class<T> type, PageParam page,
            String columns, String fromWhere, String orderBy, Map<String, ?> params, long count) {
        int size = page.getSize();
        long offset = (long) (page.getPage() - 1) * size;
        var args = new MapSqlParameterSource(params);
        List<T> rows = offset >= count ? List.of() : db.query(
                "SELECT " + columns + " " + fromWhere + " ORDER BY " + orderBy + " LIMIT :limit OFFSET :offset",
                args.addValue("limit", size).addValue("offset", offset), new DataClassRowMapper<>(type));
        return PageResult.of(rows, count, page.getPage(), size);
    }
}
