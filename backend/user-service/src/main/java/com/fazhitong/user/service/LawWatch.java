package com.fazhitong.user.service;

import com.fazhitong.common.db.BusinessNotice;
import com.fazhitong.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

@Service
@EnableScheduling
@RequiredArgsConstructor
@Slf4j
public class LawWatch {
    private final JdbcTemplate db;
    private final TransactionTemplate transactions;
    private record Snapshot(String stamp, String summary, Long latest) {}

    private Snapshot snapshot(String title) {
        var rows = db.queryForList("""
            SELECT r.id,r.publish_date,r.effective_date,r.status,
                SHA2(JSON_ARRAY(r.id,r.status,r.publish_date,r.effective_date,r.issuing_authority,
                    r.source_url,r.content,r.law_type),256) AS signature,
                (SELECT COUNT(*) FROM regulation_article a WHERE a.regulation_id=r.id) AS articles,
                (SELECT BIT_XOR(CRC32(JSON_ARRAY(a.article_no,a.content))) FROM regulation_article a
                    WHERE a.regulation_id=r.id) AS body_hash
            FROM regulation r WHERE r.title=? ORDER BY r.effective_date DESC,r.publish_date DESC,r.id DESC
            """, title);
        var details = new StringJoiner("\n");
        var marks = new StringBuilder();
        for (var row : rows) {
            marks.append(row.get("signature")).append(':').append(row.get("articles"))
                .append(':').append(row.get("body_hash")).append(';');
            if (details.length() < 3000) {
                details.add("公布 " + Objects.toString(row.get("publish_date"), "待核")
                    + " · 施行 " + Objects.toString(row.get("effective_date"), "待核")
                    + " · " + Objects.toString(row.get("status"), "待核") + " · " + row.get("articles") + " 条");
            }
        }
        try {
            var hash = MessageDigest.getInstance("SHA-256").digest(marks.toString().getBytes(StandardCharsets.UTF_8));
            String summary = rows.isEmpty() ? "库内未找到同名记录，请核对名称" :
                "收录 " + rows.size() + " 版\n" + details + (details.length() >= 3000 ? "\n仅列出最近部分版本" : "");
            return new Snapshot(HexFormat.of().formatHex(hash), summary,
                rows.isEmpty() ? null : ((Number) rows.get(0).get("id")).longValue());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public List<Map<String,Object>> list(long user) {
        return db.queryForList("""
            SELECT id,title,law_id AS lawId,summary,previous_summary AS previousSummary,
                checked_at AS checkedAt,changed_at AS changedAt FROM law_watch
            WHERE user_id=? ORDER BY changed_at DESC,id DESC
            """, user);
    }

    @Transactional
    public void add(long user, long lawId) {
        db.queryForObject("SELECT id FROM `user` WHERE id=? FOR UPDATE", Long.class, user);
        var titles = db.queryForList("SELECT title FROM regulation WHERE id=?", String.class, lawId);
        if (titles.isEmpty()) throw new BusinessException(404, "法规未收录");
        String title = titles.get(0);
        if (db.queryForObject("SELECT COUNT(*) FROM law_watch WHERE user_id=? AND title=?", Integer.class, user, title) > 0)
            return;
        if (db.queryForObject("SELECT COUNT(*) FROM law_watch WHERE user_id=?", Integer.class, user) >= 50)
            throw new BusinessException(400, "每个账号最多订阅 50 个法规标题");
        var current = snapshot(title);
        db.update("INSERT INTO law_watch(user_id,title,fingerprint,summary,law_id) VALUES(?,?,?,?,?)",
            user, title, current.stamp, current.summary, current.latest);
    }

    public void remove(long user, long id) {
        if (db.update("DELETE FROM law_watch WHERE id=? AND user_id=?", id, user) != 1)
            throw new BusinessException(404, "订阅不存在");
    }

    // One transaction per subscription. Concurrent checks serialize before reading the baseline.
    private boolean inspect(long id) {
        return Boolean.TRUE.equals(transactions.execute(tx -> {
            var rows = db.queryForList("SELECT user_id,title,fingerprint FROM law_watch WHERE id=? FOR UPDATE", id);
            if (rows.isEmpty()) return false;
            var row = rows.get(0);
            var current = snapshot((String) row.get("title"));
            if (current.stamp.equals(row.get("fingerprint"))) {
                db.update("UPDATE law_watch SET checked_at=NOW() WHERE id=?", id);
                return false;
            }
            db.update("""
                UPDATE law_watch SET previous_summary=summary,summary=?,fingerprint=?,law_id=?,
                checked_at=NOW(),changed_at=NOW() WHERE id=?
                """, current.summary, current.stamp, current.latest, id);
            BusinessNotice.LAW_CHANGED.send(db, ((Number) row.get("user_id")).longValue(), id);
            return true;
        }));
    }

    public long check(long user) {
        return db.queryForList("SELECT id FROM law_watch WHERE user_id=?", Long.class, user)
            .stream().filter(this::inspect).count();
    }

    @Scheduled(initialDelayString="${law.watch.delay:60000}", fixedDelayString="${law.watch.interval:1800000}")
    public void poll() {
        long after = 0;
        long end = db.queryForObject("SELECT COALESCE(MAX(id),0) FROM law_watch", Long.class);
        while (after < end) {
            var ids = db.queryForList("SELECT id FROM law_watch WHERE id>? AND id<=? ORDER BY id LIMIT 200",
                Long.class, after, end);
            if (ids.isEmpty()) break;
            for (long id : ids) {
                try {
                    inspect(id);
                } catch (RuntimeException e) {
                    log.warn("法规订阅检查失败，将在下一轮重试：{}", e.getClass().getSimpleName());
                }
                after = id;
            }
        }
    }
}
