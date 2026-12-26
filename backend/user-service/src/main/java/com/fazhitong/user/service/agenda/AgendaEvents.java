package com.fazhitong.user.service.agenda;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.common.security.CurrentUser;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class AgendaEvents {
    private final NamedParameterJdbcTemplate db;
    private final AgendaAccess access;
    private static final Pattern TIME = Pattern.compile("(?:[01][0-9]|2[0-3]):[0-5][0-9]");
    private static final String OWN = "user_id=:owner AND owner_role=:role";
    private static final String TARGET = OWN + " AND id=:id AND revision=:revision";

    public record Input(@NotBlank @Size(max = 160) String title, @NotNull LocalDate date,
                        String startTime, String endTime, @Size(max = 160) String location,
                        @Size(max = 1000) String note, @Positive Long caseId, @Positive Long contractId) {
        void validate() {
            if (date.getYear() < 1000 || date.getYear() > 9999) {
                throw new BusinessException(400, "安排日期超出范围");
            }
            if (startTime == null && endTime == null) return;
            if (startTime == null || endTime == null || !TIME.matcher(startTime).matches()
                    || !TIME.matcher(endTime).matches() || startTime.compareTo(endTime) >= 0) {
                throw new BusinessException(400, "请填写同一天内有效的开始和结束时间");
            }
        }
    }

    private static String clean(String text) {
        return text == null || text.isBlank() ? null : text.strip();
    }

    private static MapSqlParameterSource params(CurrentUser user, Long id, int revision) {
        return new MapSqlParameterSource("owner", user.id()).addValue("role", user.role())
                .addValue("id", id).addValue("revision", revision);
    }

    private BusinessException changed() {
        return new BusinessException(409, "日程已更新或删除，请刷新后再操作");
    }

    @Transactional
    public long save(CurrentUser user, Long id, int revision, Input input, boolean allowOverlap) {
        input.validate();
        var args = params(user, id, revision).addValue("title", input.title().strip()).addValue("date", input.date())
                .addValue("start", input.startTime()).addValue("end", input.endTime())
                .addValue("location", clean(input.location())).addValue("note", clean(input.note()))
                .addValue("caseId", input.caseId()).addValue("contract", input.contractId());
        // Serialize the overlap check for this account, including the first appointment of an empty day.
        if (db.queryForList("SELECT id FROM `user` WHERE id=:owner AND user_type=:role AND status=1 FOR UPDATE",
                args, Long.class).isEmpty()) throw new BusinessException(401, "账号状态已变更，请重新登录");
        access.resolve(user, input.caseId(), input.contractId(), true);
        boolean sameTime = false;
        if (id != null) {
            var current = db.queryForList("SELECT event_date=:date AND start_time<=>:start AND end_time<=>:end"
                    + " FROM agenda_event WHERE " + TARGET + " FOR UPDATE", args, Integer.class);
            if (current.isEmpty()) throw changed();
            sameTime = current.get(0) == 1;
        }
        if (input.startTime() != null && !sameTime && !allowOverlap) {
            var occupied = db.query("SELECT TIME_FORMAT(start_time,'%H:%i'), TIME_FORMAT(end_time,'%H:%i')"
                    + " FROM agenda_event WHERE " + OWN + " AND event_date=:date AND end_time>:start"
                    + (id == null ? "" : " AND id<>:id") + " ORDER BY start_time, end_time FOR UPDATE",
                    args, (rs, index) -> new AgendaOverlap.Slot(rs.getString(1), rs.getString(2)));
            AgendaOverlap.check(input.startTime(), input.endTime(), occupied);
        }
        if (id != null) {
            int result = db.update("""
                    UPDATE agenda_event SET title=:title,event_date=:date,start_time=:start,end_time=:end,
                        location=:location,note=:note,case_id=:caseId,contract_id=:contract,revision=revision+1
                    WHERE
                    """ + TARGET, args);
            if (result != 1) throw changed();
            return id;
        }
        var keys = new GeneratedKeyHolder();
        db.update("""
                INSERT INTO agenda_event (user_id,owner_role,title,event_date,start_time,end_time,
                    location,note,case_id,contract_id)
                VALUES (:owner,:role,:title,:date,:start,:end,:location,:note,:caseId,:contract)
                """, args, keys, new String[]{"id"});
        return keys.getKey().longValue();
    }

    public void delete(CurrentUser user, long id, int revision) {
        if (db.update("DELETE FROM agenda_event WHERE " + TARGET, params(user, id, revision)) != 1) throw changed();
    }
}
