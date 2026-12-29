package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.service.StudioFlow.Recipient;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static com.fazhitong.common.db.BusinessNotice.*;
import static com.fazhitong.user.service.StudioFlow.*;

/** A confirmed team entry is a shortcut for addressing a new task. It never grants access to a case. */
@Service
@RequiredArgsConstructor
public class BoardTeam {
    private final JdbcTemplate db;
    private final BoardStore store;

    public record Invitation(Recipient member, String label, String duty) {}
    public record Decision(int revision, String action, String label, String duty) {}

    record Entry(long id, long owner, long member, String duty, String state, int revision) {
        boolean current() { return "ACTIVE".equals(state) || "INVITED".equals(state); }

        boolean eligible(String role) {
            return "ACTIVE".equals(state) && (role.equals(duty) || "BOTH".equals(duty));
        }

        String next(long actor, String action, String newDuty) {
            boolean manager = actor == owner;
            boolean invitee = actor == member;
            String value = switch (action) {
                case "ACCEPT" -> invitee && "INVITED".equals(state) ? "ACTIVE" : null;
                case "DECLINE" -> invitee && "INVITED".equals(state) ? "DECLINED" : null;
                case "LEAVE" -> invitee && "ACTIVE".equals(state) ? "LEFT" : null;
                case "REMOVE" -> manager && current() ? "REMOVED" : null;
                case "EDIT" -> manager && current() ? duty.equals(newDuty) ? state : "INVITED" : null;
                default -> throw new BusinessException(400, "未知成员操作");
            };
            if (value == null) throw new BusinessException(403, "当前账号或成员状态不允许此操作");
            return value;
        }
    }

    private static String duty(String input) {
        if (!Set.of("HANDLER", "REVIEWER", "BOTH").contains(field(input, 12)))
            throw new BusinessException(400, "请选择经办、复核或两者兼任");
        return input.strip();
    }

    private List<Entry> locked(String where, Object... args) {
        return db.query("SELECT id,owner_id,member_id,duty,state,revision FROM studio_member WHERE " + where + " FOR UPDATE",
                (rs, n) -> new Entry(rs.getLong(1), rs.getLong(2), rs.getLong(3),
                        rs.getString(4), rs.getString(5), rs.getInt(6)), args);
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public long invite(long user, Invitation request) {
        String duty = duty(request.duty), label = field(request.label, 40);
        verify(db, request.member);
        long member = request.member.id();
        if (member == user) throw new BusinessException(400, "不能邀请自己加入团队");
        // Serialize the capacity check, including the first invitation to a new account.
        db.queryForObject("SELECT id FROM `user` WHERE id=? FOR UPDATE", Long.class, user);
        var existing = locked("owner_id=? AND member_id=?", user, member);
        if (!existing.isEmpty() && existing.get(0).current())
            throw new BusinessException(409, "此人已在团队或正在等待确认");
        if (db.queryForObject("SELECT COUNT(*) FROM studio_member WHERE owner_id=? AND state IN ('INVITED','ACTIVE')",
                Integer.class, user) >= 100) throw new BusinessException(400, "团队最多 100 位成员，含待确认邀请");
        long id;
        if (existing.isEmpty()) {
            db.update("INSERT INTO studio_member(owner_id,member_id,label,duty,state) VALUES(?,?,?,?,'INVITED')",
                    user, member, label, duty);
            id = store.insertedId();
        } else {
            id = existing.get(0).id;
            db.update("UPDATE studio_member SET label=?,duty=?,state='INVITED',revision=revision+1 WHERE id=?",
                    label, duty, id);
        }
        TEAM_INVITE.send(db, member, id);
        return id;
    }

    @Transactional
    public void decide(long user, long id, Decision request) {
        var entries = locked("id=? AND (owner_id=? OR member_id=?)", id, user, user);
        if (entries.isEmpty()) throw new BusinessException(404, "找不到成员记录");
        var entry = entries.get(0);
        if (entry.revision != request.revision) throw new BusinessException(409, "成员状态已变化，请刷新后核对");
        var action = field(request.action, 12);
        boolean edit = "EDIT".equals(action);
        String duty = edit ? duty(request.duty) : entry.duty;
        String state = entry.next(user, action, duty);
        db.update("UPDATE studio_member SET label=COALESCE(?,label),duty=?,state=?,revision=revision+1 WHERE id=?",
                edit ? field(request.label, 40) : null, duty, state, id);
        if (edit && !duty.equals(entry.duty)) TEAM_INVITE.send(db, entry.member, id);
        if (!edit) TEAM_CHANGE.send(db, user == entry.owner ? entry.member : entry.owner, id);
    }

    @Transactional(readOnly=true)
    public Map<String,Object> list(long user, boolean incoming, String state, int page, Long focus) {
        if (focus != null) {
            var ids = db.queryForList("SELECT member_id FROM studio_member WHERE id=? AND (owner_id=? OR member_id=?)",
                    Long.class, focus, user, user);
            if (ids.isEmpty()) throw new BusinessException(404, "找不到成员记录");
            incoming = user == ids.get(0);
        }
        String direction = incoming ? "member_id" : "owner_id";
        String where = " WHERE " + direction + "=?";
        String sql = "SELECT id,owner_id AS ownerId,member_id AS memberId,duty,state,revision,"
                + "DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i:%s') AS updatedAt"
                + (incoming ? "" : ",label") + " FROM studio_member" + where;
        sql += switch (state) {
            case "ALL" -> "";
            case "ACTIVE" -> " AND state='ACTIVE'";
            case "INVITED" -> " AND state='INVITED'";
            case "PAST" -> " AND state NOT IN ('INVITED','ACTIVE')";
            default -> throw new BusinessException(400, "未知成员筛选条件");
        };
        var rows = focus != null
                ? db.queryForList(sql + " AND id=?", user, focus)
                : db.queryForList(sql + " ORDER BY state='INVITED' DESC,updated_at DESC,id DESC LIMIT 21 OFFSET ?",
                    user, BoardStore.offset(page));
        var result = new java.util.LinkedHashMap<>(BoardStore.page(rows));
        result.put("pending", pending(user));
        result.put("incoming", incoming);
        return result;
    }

    int pending(long user) {
        return db.queryForObject("SELECT COUNT(*) FROM studio_member WHERE member_id=? AND state='INVITED'",
                Integer.class, user);
    }

    public List<Map<String,Object>> roster(long user) {
        return db.queryForList("""
                SELECT m.id,m.member_id AS memberId,m.label,m.duty FROM studio_member m
                JOIN `user` u ON m.member_id=u.id AND u.status=1
                WHERE m.owner_id=? AND m.state='ACTIVE' ORDER BY m.label,m.id
                """, user);
    }

    Entry replacement(long owner, long member) {
        var found = locked("owner_id=? AND member_id=?", owner, member);
        if (found.isEmpty() || !"ACTIVE".equals(found.get(0).state())
                || db.queryForList("SELECT id FROM `user` WHERE id=? AND status=1 FOR SHARE",
                        Long.class, member).isEmpty())
            throw new BusinessException(409, "接手人尚未确认、已退出或账号不可用，请重新选择");
        return found.get(0);
    }

    // A legacy single assignment can still address a non-member using both identifiers.
    // Entering a known member's account manually must not bypass role or withdrawal checks.
    Long recipient(long owner, Long membership, Recipient direct, String role) {
        if (membership == null && direct == null) return null;
        if (membership != null && direct != null) throw new BusinessException(400, "请选择一种分派方式");
        List<Entry> entries;
        if (direct != null) {
            verify(db, direct);
            entries = locked("owner_id=? AND member_id=?", owner, direct.id());
            if (entries.isEmpty()) return direct.id();
        } else {
            entries = locked("owner_id=? AND id=?", owner, membership);
        }
        if (entries.isEmpty() || !entries.get(0).eligible(role))
            throw new BusinessException(400, "成员未确认、已退出或分工不匹配，请重新选择");
        long id = entries.get(0).member;
        if (db.queryForObject("SELECT COUNT(*) FROM `user` WHERE id=? AND status=1", Integer.class, id) != 1)
            throw new BusinessException(400, "成员账号不可用，请重新选择");
        return id;
    }
}
