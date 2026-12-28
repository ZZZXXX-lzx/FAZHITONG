package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class SavedSearchService {
    private static final int LIMIT = 20;
    private static final Map<String, Set<String>> FIELDS = Map.of(
            "cases", Set.of("keyword", "causeName", "courtName", "caseYear", "lawArticle", "courtLevel", "sourceType", "sort"),
            "regulations", Set.of("keyword", "lawType", "edition", "titleOnly"));
    private static final Map<String, Set<String>> OPTIONS = Map.of(
            "sort", Set.of("newest", "oldest"),
            "edition", Set.of("history", "recent"),
            "titleOnly", Set.of("true"),
            "sourceType", Set.of("court", "guidance", "procuratorial", "spp", "reference"),
            "courtLevel", Set.of("BASE", "INTERMEDIATE", "HIGH", "SUPREME"),
            "lawType", Set.of("法律", "行政法规", "司法解释", "部门规章", "地方性法规", "国际条约"));
    private static final TypeReference<Map<String, String>> FILTERS = new TypeReference<>() {};

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    public record Input(String kind, String name, Map<String, Object> filters) {}
    public record Entry(long id, String name, Map<String, String> filters) {}

    private static Set<String> fields(String kind) {
        if (kind == null || !FIELDS.containsKey(kind)) throw new BusinessException(400, "不支持的检索类型");
        return FIELDS.get(kind);
    }

    static Map<String, String> normalize(Input input) {
        var allowed = fields(input.kind());
        if (input.filters() == null || input.filters().isEmpty()) {
            throw new BusinessException(400, "请先提交检索条件");
        }
        Map<String, String> filters = new LinkedHashMap<>();
        input.filters().forEach((key, value) -> {
            if (!allowed.contains(key) || !(value instanceof String text)) {
                throw new BusinessException(400, "检索条件格式不正确");
            }
            String clean = text.strip();
            if (clean.isEmpty() || clean.length() > 300 || clean.chars().anyMatch(Character::isISOControl)) {
                throw new BusinessException(400, "单项检索条件请填写 1～300 个字符");
            }
            if (OPTIONS.containsKey(key) && !OPTIONS.get(key).contains(clean)) {
                throw new BusinessException(400, "不支持的检索选项");
            }
            filters.put(key, clean);
        });
        return filters;
    }

    public List<Entry> list(long owner, String kind) {
        fields(kind);
        return jdbc.query("""
                SELECT id, name, filters FROM saved_search
                WHERE user_id = ? AND kind = ? ORDER BY id DESC
                """, (row, n) -> new Entry(row.getLong("id"), row.getString("name"),
                json.readValue(row.getString("filters"), FILTERS)), owner, kind);
    }

    @Transactional
    public void save(long owner, Input input) {
        var filters = normalize(input);
        String name = input.name() == null ? "" : input.name().strip();
        if (name.isEmpty() || name.length() > 40 || name.chars().anyMatch(Character::isISOControl)) {
            throw new BusinessException(400, "名称请填写 1～40 个字符");
        }
        // Serialize saves from the same account, including the first save on two devices.
        if (jdbc.queryForList("SELECT id FROM `user` WHERE id = ? AND status = 1 FOR UPDATE", Long.class, owner).isEmpty()) {
            throw new BusinessException(401, "请重新登录");
        }
        var entries = list(owner, input.kind());
        if (entries.stream().anyMatch(entry -> filters.equals(entry.filters()))) {
            throw new BusinessException(409, "这组检索条件已保存到账号");
        }
        if (entries.size() >= LIMIT) throw new BusinessException(409, "每类最多保存 20 组检索，请先删除不再使用的条件");
        jdbc.update("INSERT INTO saved_search (user_id, kind, name, filters) VALUES (?, ?, ?, ?)",
                owner, input.kind(), name, json.writeValueAsString(filters));
    }

    public void remove(long owner, long id) {
        if (jdbc.update("DELETE FROM saved_search WHERE id = ? AND user_id = ?", id, owner) != 1) {
            throw new BusinessException(404, "检索记录不存在");
        }
    }
}
