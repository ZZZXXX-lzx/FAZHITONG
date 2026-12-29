package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import static com.fazhitong.common.db.BusinessNotice.*;

@Service
@RequiredArgsConstructor
public class StudioFlow {
    private final JdbcTemplate db;
    public record Recipient(long id, String account) {}
    public record Submission(String kind, String title, String brief, Recipient first, Recipient second) {}
    public record Decision(int revision, String action, String note) {}
    private static final String SCOPE = "(owner_id=? OR (stage<>'CANCELLED' AND (first_id=? OR second_id=?)))";
    static String field(String input, int max) {
        if (input == null || input.isBlank() || input.length() > max) throw new BusinessException(400, "请检查填写内容和长度");
        return input.strip();
    }
    static void verify(JdbcTemplate db, Recipient user) {
        if (user == null || user.id <= 0 || !Integer.valueOf(1).equals(db.queryForObject(
                "SELECT COUNT(*) FROM `user` WHERE id=? AND BINARY account=? AND status=1",
                Integer.class, user.id, field(user.account, 64))))
            throw new BusinessException(400, "请核对接收人编号、登录账号和启用状态");
    }
    @Transactional
    public String create(long uid, Submission s) {
        if (s == null || !Set.of("CASE","CONTRACT","RESEARCH","HANDOVER").contains(field(s.kind,20)))
            throw new BusinessException(400,"不支持的流程");
        verify(db,s.first);
        if (s.second != null) verify(db,s.second);
        if (s.first.id == uid || (s.second != null && (s.second.id == uid || s.second.id == s.first.id)))
            throw new BusinessException(400,"各环节需使用不同的账号");
        String id = UUID.randomUUID().toString();
        db.update("""
                INSERT INTO studio_flow(id,owner_id,first_id,second_id,kind,title,brief,stage)
                VALUES(?,?,?,?,?,?,?,'FIRST')
                """,id,uid,s.first.id,s.second == null ? null : s.second.id,s.kind,field(s.title,120),field(s.brief,30000));
        event(id,1,uid,"CREATE","");
        return id;
    }
    public List<Map<String,Object>> list(long uid, int page, String view, Long ref, String keyword) {
        if (page < 1 || page > 100000) throw new BusinessException(400,"页码无效");
        var args = new ArrayList<Object>(List.of(uid, uid, uid));
        String filter = switch (view) {
            case "ALL" -> "";
            case "TODO" -> {
                args.add(uid);
                args.add(uid);
                yield " AND ((stage='FIRST' AND first_id=?) OR (stage='SECOND' AND second_id=?))";
            }
            case "MINE" -> {
                args.add(uid);
                yield " AND owner_id=?";
            }
            case "RETURNED", "DONE", "CANCELLED" -> {
                args.add(view);
                yield " AND stage=?";
            }
            default -> throw new BusinessException(400, "未知协作视图");
        };
        if (ref != null) {
            filter += " AND id=(SELECT flow_id FROM studio_reference WHERE ref_id=?)";
            args.add(ref);
        }
        if (keyword != null && !keyword.isBlank()) {
            filter += " AND LOCATE(?, title)>0";
            args.add(field(keyword, 120));
        }
        args.add((page - 1) * 20);
        return db.queryForList("""
                SELECT id,owner_id AS ownerId,first_id AS firstId,second_id AS secondId,
                       kind,title,stage,revision,updated_at AS updatedAt
                FROM studio_flow WHERE
                """ + SCOPE + filter + " ORDER BY updated_at DESC,id LIMIT 20 OFFSET ?", args.toArray());
    }
    @Transactional(readOnly=true)
    public Map<String,Object> detail(long uid,String id) {
        var rows=db.queryForList("SELECT brief,revision FROM studio_flow WHERE id=? AND "+SCOPE,id,uid,uid,uid);
        if(rows.isEmpty()) throw new BusinessException(404,"协作记录不可用");
        return Map.of("brief",rows.get(0).get("brief"),"revision",rows.get(0).get("revision"),"events",
            db.queryForList("SELECT revision,actor_id AS actorId,action,note,created_at AS createdAt FROM studio_flow_event WHERE flow_id=? ORDER BY revision",id));
    }
    @Transactional
    public void decide(long uid,String id,Decision d) {
        if(d==null || d.revision<1) throw new BusinessException(400,"版本无效");
        String action=field(d.action,16);
        String note=field(d.note,3000);
        String condition=switch(action){
            case "CANCEL" -> "owner_id=? AND stage<>'CANCELLED'";
            case "RETURN","PASS" -> "((stage='FIRST' AND first_id=?) OR (stage='SECOND' AND second_id=?))";
            default -> throw new BusinessException(400,"未知操作");
        };
        String target=switch(action){
            case "CANCEL" -> "'CANCELLED'";
            case "RETURN" -> "'RETURNED'";
            default -> "IF(stage='FIRST' AND second_id IS NOT NULL,'SECOND','DONE')";
        };
        Object[] args=action.equals("CANCEL") ? new Object[]{id,d.revision,uid} : new Object[]{id,d.revision,uid,uid};
        int count=db.update("UPDATE studio_flow SET stage="+target+",revision=revision+1 WHERE id=? AND revision=? AND "+condition,args);
        if(count!=1) throw new BusinessException(409,"状态已变化或当前账号不能办理，请刷新");
        event(id,d.revision+1,uid,action,note);
    }
    private void event(String id,int revision,long actor,String action,String note){
        db.update("INSERT INTO studio_flow_event(flow_id,revision,actor_id,action,note) VALUES(?,?,?,?,?)",id,revision,actor,action,note);
        // Called after the winning write locks this flow, including records created before v1.0.11.
        db.update("INSERT INTO studio_reference(flow_id) VALUES(?) ON DUPLICATE KEY UPDATE flow_id=flow_id", id);
        db.queryForObject("""
                SELECT ref_id,owner_id,first_id,second_id,stage FROM studio_flow
                JOIN studio_reference ON flow_id=id WHERE id=?
                """, (rs, row) -> {
            long ref = rs.getLong("ref_id"), owner = rs.getLong("owner_id"), first = rs.getLong("first_id");
            Long second = rs.getObject("second_id", Long.class);
            switch (rs.getString("stage")) {
                case "FIRST" -> STUDIO_FIRST.send(db, first, ref);
                case "SECOND" -> {
                    STUDIO_SECOND.send(db, second, ref);
                    STUDIO_PROGRESS.send(db, owner, ref);
                }
                case "RETURNED", "DONE" -> {
                    var notice = "RETURN".equals(action) ? STUDIO_RETURN : STUDIO_DONE;
                    notice.send(db, owner, ref);
                    if (actor != first) notice.send(db, first, ref);
                }
                case "CANCELLED" -> {
                    STUDIO_CANCEL.send(db, first, ref);
                    if (second != null) STUDIO_CANCEL.send(db, second, ref);
                }
                default -> throw new IllegalStateException("无效协作状态");
            }
            return ref;
        }, id);
    }
}
