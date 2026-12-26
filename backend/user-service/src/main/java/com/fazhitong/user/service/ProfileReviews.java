package com.fazhitong.user.service;

import com.fazhitong.common.db.BusinessNotice;
import com.fazhitong.common.db.JdbcPages;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ProfileReviews {
    private final NamedParameterJdbcTemplate db;

    public enum Kind { LAWYER, ENTERPRISE }
    public record Input(String remark) {}
    public record Review(long id, Kind kind, long profileId, int revision, int decision, String remark,
                         LocalDateTime reviewedAt) {}
    private static final String COLUMNS = "id, kind, profile_id, revision, decision, remark, reviewed_at";

    static String reason(int decision, Input input) {
        String text = input == null || input.remark() == null ? "" : input.remark().strip();
        if (decision == -1 && text.isBlank()) throw new BusinessException(400, "请说明需要补正的资料");
        if (text.length() > 512) throw new BusinessException(400, "审核意见最多 512 个字符");
        return text.isEmpty() ? null : text;
    }

    // The caller has already checked and updated this exact application revision.
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(Kind kind, Long profileId, Long owner, int revision, int decision, Input input) {
        var keys = new GeneratedKeyHolder();
        var params = new MapSqlParameterSource("kind", kind.name()).addValue("id", profileId)
                .addValue("applicant", owner).addValue("revision", revision).addValue("decision", decision)
                .addValue("remark", reason(decision, input)).addValue("time", LocalDateTime.now());
        db.update("""
                INSERT INTO profile_review (kind, profile_id, applicant_id, revision, decision, remark, reviewed_at)
                VALUES (:kind, :id, :applicant, :revision, :decision, :remark, :time)
                """, params, keys, new String[]{"id"});
        var notice = switch (kind) {
            case LAWYER -> decision == 1 ? BusinessNotice.LAWYER_APPROVED : BusinessNotice.LAWYER_REJECTED;
            case ENTERPRISE -> decision == 1 ? BusinessNotice.COMPANY_APPROVED : BusinessNotice.COMPANY_REJECTED;
        };
        notice.send(db.getJdbcTemplate(), owner, keys.getKey().longValue());
    }

    private static String scope(CurrentUser user, Map<String, Object> args, Kind kind) {
        args.put("kind", kind.name());
        if (user.isAdmin()) return " FROM profile_review WHERE kind=:kind";
        if (!kind.name().equals(user.role())) throw new BusinessException(403, "无权查看这类审核记录");
        args.put("owner", user.id());
        return " FROM profile_review WHERE kind=:kind AND applicant_id=:owner";
    }

    public PageResult<Review> history(CurrentUser user, Kind kind, long profileId, PageParam page) {
        Map<String, Object> args = new HashMap<>();
        args.put("id", profileId);
        String from = scope(user, args, kind) + " AND profile_id=:id";
        return JdbcPages.select(db, Review.class, page, COLUMNS, from, "revision DESC", args);
    }

    public Review detail(CurrentUser user, Kind kind, long id) {
        Map<String, Object> args = new HashMap<>();
        args.put("id", id);
        String query = "SELECT " + COLUMNS + scope(user, args, kind) + " AND id=:id";
        return db.query(query, args, new DataClassRowMapper<>(Review.class)).stream().findFirst()
                .orElseThrow(() -> new BusinessException(404, "审核记录不存在或不可用"));
    }
}
