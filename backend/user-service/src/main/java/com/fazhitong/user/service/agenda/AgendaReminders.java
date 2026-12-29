package com.fazhitong.user.service.agenda;

import com.fazhitong.common.db.JdbcPages;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.common.utils.BusinessDate;
import com.fazhitong.user.service.agenda.AgendaSources.Projection;
import com.fazhitong.user.service.agenda.AgendaSources.Source;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** Reminders are a live projection of the same private sources as the agenda. No deadline is copied or rescheduled. */
@Service
@RequiredArgsConstructor
public class AgendaReminders {
    private final NamedParameterJdbcTemplate db;
    private final AgendaAccess access;

    public record Row(String kind, long id, String title, String linkedTitle, LocalDate itemDate,
                      String startTime, int revision, LocalDate remindOn) {}
    public record Counts(long overdue, long today, long upcoming, long later) {}
    public record Board(LocalDate today, Counts counts, PageResult<Row> records) {}
    public record Change(String kind, long id, int revision, LocalDate itemDate, LocalDate previous, LocalDate remindOn) {}
    private static final Set<String> FILTERS = Set.of("OPEN", "OVERDUE", "TODAY", "UPCOMING", "LATER");
    private static final String KEY = """
            user_id=:owner AND owner_role=:role AND source_kind=:source AND source_id=:id
            """;
    private static final String BUCKET = """
            CASE WHEN s.remind_on IS NOT NULL THEN 'LATER'
                 WHEN a.item_date < :today THEN 'OVERDUE'
                 WHEN a.item_date = :today THEN 'TODAY' ELSE 'UPCOMING' END
            """;

    // Only actionable items remain after their due date. Respect each obligation's own reminder interval.
    static String window(Source source) {
        String date = source.date();
        return switch (source.kind()) {
            case "EVENT" -> date + " BETWEEN :today AND :weekEnd";
            case "TASK", "BOARD" -> date + "<=:weekEnd";
            case "OBLIGATION" -> date + "<=:latest AND DATEDIFF(o.due_date,:today)<=o.remind_days";
            case "CONTRACT", "IP" -> date + " BETWEEN :today AND :expiryEnd";
            default -> throw new IllegalArgumentException("未知提醒来源");
        };
    }

    private record Query(List<Source> sources, Map<String, Object> args) {
        String from() {
            String union = sources.stream().map(s -> s.select(window(s), Projection.REMINDERS, false))
                    .collect(Collectors.joining(" UNION ALL "));
            return " FROM (" + union + """
                    ) a LEFT JOIN agenda_snooze s ON s.user_id=:owner AND s.owner_role=:role
                        AND s.source_kind=a.kind AND s.source_id=a.id AND s.item_date=a.item_date
                        AND s.source_revision=a.revision AND s.remind_on>:today AND s.remind_on<=a.item_date
                    """;
        }
    }

    private Query resolve(CurrentUser user, String kind, LocalDate today) {
        var scope = access.resolve(user, null, null, false);
        Map<String, Object> args = new HashMap<>();
        args.put("owner", scope.owner());
        args.put("role", scope.role());
        args.put("workspace", scope.workspace());
        args.put("today", today);
        args.put("weekEnd", today.plusDays(6));
        args.put("expiryEnd", today.plusDays(30));
        args.put("latest", today.plusDays(365));
        return new Query(AgendaSources.available(scope, kind), args);
    }

    // Polling the header should not retrieve titles or run a join against each user's snooze choices.
    @Transactional(readOnly = true)
    public long due(CurrentUser user) {
        var query = resolve(user, "ALL", BusinessDate.today());
        String from = query.sources().stream().map(s -> s.select(s.date() + (s.actionable() ? "<=" : "=")
                + ":today", Projection.COUNT, false)).collect(Collectors.joining(" UNION ALL "));
        return db.queryForObject("SELECT COUNT(*) FROM (" + from + ") due_now", query.args(), Long.class);
    }

    @Transactional(readOnly = true)
    public Board list(CurrentUser user, String view, String kind, PageParam page) {
        if (!FILTERS.contains(view)) throw new BusinessException(400, "请选择提醒范围");
        LocalDate today = BusinessDate.today();
        Query query = resolve(user, kind, today);
        String from = query.from();
        Map<String, Long> buckets = new HashMap<>();
        db.query("SELECT " + BUCKET + " AS bucket,COUNT(*)" + from + " GROUP BY bucket",
                query.args(), rs -> { buckets.put(rs.getString(1), rs.getLong(2)); });
        Counts counts = new Counts(buckets.getOrDefault("OVERDUE", 0L), buckets.getOrDefault("TODAY", 0L),
                buckets.getOrDefault("UPCOMING", 0L), buckets.getOrDefault("LATER", 0L));
        query.args().put("view", view);
        String where = view.equals("OPEN") ? " WHERE s.remind_on IS NULL" : " WHERE " + BUCKET + "=:view";
        var rows = JdbcPages.select(db, Row.class, page,
                "a.kind,a.id,a.title,a.linked_title,a.item_date,a.start_time,a.revision,s.remind_on",
                from + where, "s.remind_on,a.item_date,a.start_time IS NOT NULL,a.start_time,a.kind,a.id", query.args());
        return new Board(today, counts, rows);
    }

    static void validate(Change change, LocalDate today) {
        if (change.kind() == null || change.kind().equals("ALL") || change.id() <= 0 || change.revision() < 0
                || change.itemDate() == null || change.previous() == null && change.remindOn() == null) {
            throw new BusinessException(400, "请选择具体提醒");
        }
        if (change.remindOn() != null && (!change.remindOn().isAfter(today)
                || change.remindOn().isAfter(change.itemDate()))) {
            throw new BusinessException(400, "提醒日期应晚于今天，且不能晚于事项日期");
        }
    }

    @Transactional
    public void change(CurrentUser user, Change change) {
        LocalDate today = BusinessDate.today();
        validate(change, today);
        Query query = resolve(user, change.kind(), today);
        Source source = query.sources().get(0);
        var args = query.args();
        args.put("source", change.kind());
        args.put("id", change.id());
        args.put("revision", change.revision());
        args.put("date", change.itemDate());
        args.put("next", change.remindOn());
        // Serialise this user's preferences, including concurrent inserts into an empty preference list.
        db.queryForObject("SELECT id FROM `user` WHERE id=:owner FOR UPDATE", args, Long.class);
        db.update("DELETE FROM agenda_snooze WHERE user_id=:owner AND owner_role=:role AND remind_on<=:today", args);
        // Lock the source before looking up a potentially absent personal setting. Concurrent edits cannot hide a new version.
        String current = source.select(window(source) + " AND " + source.id() + "=:id",
                Projection.REMINDERS, false);
        var items = db.query(current + " FOR UPDATE", args,
                (rs, index) -> rs.getInt("revision") == change.revision()
                        && change.itemDate().equals(rs.getObject("item_date", LocalDate.class)));
        if (items.isEmpty()) throw new BusinessException(404, "提醒已失效或不可用，请刷新");
        if (!items.get(0)) throw new BusinessException(409, "事项已更新，请核对新的日期和内容");
        var currentSetting = db.queryForList("SELECT remind_on FROM agenda_snooze WHERE " + KEY
                + " AND source_revision=:revision AND item_date=:date AND remind_on>:today FOR UPDATE", args, LocalDate.class);
        if (!Objects.equals(currentSetting.stream().findFirst().orElse(null), change.previous())) {
            throw new BusinessException(409, "提醒日期已变更，请刷新后再试");
        }
        db.update("DELETE FROM agenda_snooze WHERE " + KEY, args);
        if (change.remindOn() != null) {
            db.update("""
                    INSERT INTO agenda_snooze(user_id,owner_role,source_kind,source_id,source_revision,item_date,remind_on)
                    VALUES (:owner,:role,:source,:id,:revision,:date,:next)
                    """, args);
        }
    }
}
