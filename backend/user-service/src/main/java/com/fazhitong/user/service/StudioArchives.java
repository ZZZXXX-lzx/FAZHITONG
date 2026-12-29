package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class StudioArchives {
    private final JdbcTemplate db;
    public static final int MAX_BYTES = 8 * 1024 * 1024;

    static void validate(byte[] file) {
        if (file.length > MAX_BYTES) throw new BusinessException(413, "账号档案超过 8 MiB，请改用本地加密下载");
        if (file.length <= 48 || file[0] != 'F' || file[1] != 'Z' || file[2] != 'T' || file[3] != '1')
            throw new BusinessException(400, "请选择法智通加密档案");
    }

    public List<Map<String,Object>> list(long user) {
        return db.queryForList("""
                SELECT id,revision,OCTET_LENGTH(payload) AS size,
                       DATE_FORMAT(updated_at,'%Y-%m-%d %H:%i:%s') AS updatedAt
                FROM studio_archive WHERE owner_id=? ORDER BY updated_at DESC,id DESC
                """, user);
    }

    public Map<String,Object> load(long user, long id) {
        var rows = db.queryForList("SELECT revision,payload FROM studio_archive WHERE owner_id=? AND id=?", user, id);
        if (rows.isEmpty()) throw new BusinessException(404, "档案不可用");
        return rows.get(0);
    }

    @Transactional
    public long create(long user, byte[] payload) {
        validate(payload);
        // Serialize additions on this account, including simultaneous saves from different devices.
        db.queryForObject("SELECT id FROM `user` WHERE id=? FOR UPDATE", Long.class, user);
        if (db.queryForObject("SELECT COUNT(*) FROM studio_archive WHERE owner_id=?", Integer.class, user) >= 20)
            throw new BusinessException(409, "账号已有 20 份档案，请先备份并清理，或更新已有档案");
        db.update("INSERT INTO studio_archive(owner_id,payload) VALUES(?,?)", user, payload);
        return db.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
    }

    private static void requireUpdated(int rows) {
        if (rows != 1) throw new BusinessException(409, "档案已变化或不可用，请先另存本地副本，再获取最新版");
    }

    @Transactional
    public void replace(long user, long id, int revision, byte[] payload) {
        validate(payload);
        requireUpdated(db.update("""
                UPDATE studio_archive SET payload=?,revision=revision+1
                WHERE owner_id=? AND id=? AND revision=?
                """, payload, user, id, revision));
    }

    @Transactional
    public void remove(long user, long id, int revision) {
        requireUpdated(db.update("DELETE FROM studio_archive WHERE owner_id=? AND id=? AND revision=?", user, id, revision));
    }
}
