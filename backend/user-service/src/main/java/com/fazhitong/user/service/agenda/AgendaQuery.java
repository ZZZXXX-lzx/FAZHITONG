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
import org.springframework.jdbc.core.DataClassRowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AgendaQuery {
    private final NamedParameterJdbcTemplate db;
    private final AgendaAccess access;
    private static final int EXPORT_LIMIT = 1000;
    private static final String ORDER = "item_date,start_time IS NOT NULL,start_time,kind,id";

    public record Item(String kind, LocalDate itemDate, long id, String title, String startTime, String endTime,
                       String location, String note, Long caseId, Long contractId, String linkedTitle,
                       String category, int revision, String amount, String assignee) {}
    public record Day(LocalDate date, String kind, long count) {}
    public record Weekday(LocalDate date, long count) {}
    public record Counts(long month, long week, long overdue, long undated) {}
    public record Board(LocalDate today, String month, String linkedTitle, Counts counts, List<Day> days,
                        PageResult<Item> records) {}
    public record File(String calendar, int count) {}
    private record Totals(String kind, LocalDate gridDay, long entries, long weekTotal, long overdue, long undated) {}

    private record Query(AgendaFilter filter, String linkedTitle, YearMonth month, List<Source> sources,
                         Map<String,Object> params) {
        private String condition(Source source, boolean summary) {
            String date = source.date();
            String monthRange = date + " BETWEEN :first AND :last";
            String week = date + " BETWEEN :today AND :weekEnd";
            String overdue = source.actionable() ? date + " < :today" : "1=0";
            String undated = source.pendingTask() ? date + " IS NULL" : "1=0";
            if (summary) return String.join(" OR ", monthRange, week, overdue, undated);
            return switch (filter.view()) {
                case "DAY" -> date + "=:day" + (filter.itemId() == null ? "" : " AND " + source.id() + "=:itemId");
                case "WEEK" -> week;
                case "OVERDUE" -> overdue;
                case "UNDATED" -> undated;
                default -> monthRange;
            };
        }

        String from(Projection projection) {
            return sources.stream()
                    .map(s -> s.select(condition(s, projection == Projection.GRID),
                            projection, !filter.keyword().isEmpty()))
                    .collect(Collectors.joining(" UNION ALL ", " FROM (", ") agenda"));
        }
    }

    private Query prepare(CurrentUser user, AgendaFilter filter, LocalDate today) {
        YearMonth month = filter.validate(today);
        var scope = access.resolve(user, filter.caseId(), filter.contractId(), false);
        var sources = AgendaSources.available(scope, filter.kind());
        var args = new HashMap<String,Object>();
        args.put("owner", scope.owner());
        args.put("role", scope.role());
        args.put("workspace", scope.workspace());
        args.put("caseId", filter.caseId());
        args.put("contractId", filter.contractId());
        args.put("itemId", filter.itemId());
        args.put("q", filter.keyword());
        args.put("first", month.atDay(1));
        args.put("last", month.atEndOfMonth());
        args.put("today", today);
        args.put("weekEnd", today.plusDays(6));
        args.put("day", filter.day());
        return new Query(filter, scope.linkedTitle(), month, sources, args);
    }

    // Workspaces need seven totals, not the underlying titles, locations, amounts or notes.
    @Transactional(readOnly = true)
    public List<Weekday> week(CurrentUser user) {
        LocalDate today = BusinessDate.today();
        var query = prepare(user, new AgendaFilter(null, null, "WEEK", "ALL", null, null, null, null), today);
        var counts = new HashMap<LocalDate,Long>();
        db.query("SELECT item_date,COUNT(*)" + query.from(Projection.COUNT) + " GROUP BY item_date",
                query.params(), rs -> { counts.put(rs.getObject(1, LocalDate.class), rs.getLong(2)); });
        return today.datesUntil(today.plusDays(7)).map(date -> new Weekday(date, counts.getOrDefault(date, 0L))).toList();
    }

    @Transactional(readOnly = true)
    public Board list(CurrentUser user, AgendaFilter filter, PageParam page) {
        LocalDate today = BusinessDate.today();
        Query query = prepare(user, filter, today);
        // The month grid and shortcut counts cover all matches, even if the user is looking at one day or page.
        var totals = db.query("""
                SELECT kind, CASE WHEN item_date BETWEEN :first AND :last THEN item_date END AS grid_day,
                    COUNT(*) AS entries,
                    COUNT(CASE WHEN item_date BETWEEN :today AND :weekEnd THEN 1 END) AS week_total,
                    COUNT(CASE WHEN kind IN ('TASK','BOARD','OBLIGATION') AND item_date < :today THEN 1 END) AS overdue,
                    COUNT(CASE WHEN kind IN ('TASK','BOARD') AND item_date IS NULL THEN 1 END) AS undated
                """ + query.from(Projection.GRID) + " GROUP BY kind,grid_day ORDER BY grid_day,kind",
                query.params(), new DataClassRowMapper<>(Totals.class));
        var days = new ArrayList<Day>();
        long month = 0, week = 0, overdue = 0, undated = 0;
        for (var row : totals) {
            if (row.gridDay() != null) {
                days.add(new Day(row.gridDay(), row.kind(), row.entries()));
                month += row.entries();
            }
            week += row.weekTotal();
            overdue += row.overdue();
            undated += row.undated();
        }
        var records = JdbcPages.select(db, Item.class, page, "*", query.from(Projection.ITEMS), ORDER, query.params());
        return new Board(today, query.month().toString(), query.linkedTitle(), new Counts(month, week, overdue, undated),
                days, records);
    }

    @Transactional(readOnly = true)
    public File export(CurrentUser user, AgendaFilter filter, boolean includeTitles) {
        if ("UNDATED".equals(filter.view())) throw new BusinessException(400, "请先为待办设置日期");
        Query query = prepare(user, filter, BusinessDate.today());
        // Reapply the authenticated scope. Never accept client-supplied event bodies for export.
        var fields = includeTitles ? Projection.TITLED : Projection.REDACTED;
        var rows = db.query("SELECT *" + query.from(fields) + " ORDER BY " + ORDER + " LIMIT " + (EXPORT_LIMIT + 1),
                query.params(), new DataClassRowMapper<>(AgendaCalendar.Entry.class));
        if (rows.isEmpty()) throw new BusinessException(400, "当前范围没有可导出的日程");
        if (rows.size() > EXPORT_LIMIT) throw new BusinessException(400, "本次超过 1000 项，请缩小日程范围");
        return new File(AgendaCalendar.write(rows, user.id(), includeTitles, Instant.now()), rows.size());
    }
}
