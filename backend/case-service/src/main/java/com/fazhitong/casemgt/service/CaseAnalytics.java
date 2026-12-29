package com.fazhitong.casemgt.service;

import java.sql.*;
import java.util.*;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class CaseAnalytics {
    private final JdbcTemplate db;
    private record Rule(String name, Pattern pattern) {
        Rule(String name, String regex) { this(name, Pattern.compile(regex)); }
    }
    private static final List<Rule> RULES = List.of(
        new Rule("维持原判或裁定", "维持原(?:判|裁定)|维持一审(?:判决|裁定)"),
        new Rule("撤销或改判", "撤销[^。\n；]{0,75}(?:判决|裁定)|依法改判|改判为"),
        new Rule("发回重审", "发回[^，。\n]{0,28}重审"),
        new Rule("驳回请求或起诉", "驳回[^，。；\n]{0,30}(?:诉讼请求|起诉|再审申请)"),
        new Rule("调解或和解", "达成了?(?:调解|和解)协议|调解成功|调解结案"),
        new Rule("撤诉", "准许[^。\n]{0,24}撤(?:回起)?诉|撤诉结案"),
        new Rule("刑事判处", "判处[^。\n]{0,18}(?:有期徒刑|拘役|无期徒刑|死刑|罚金)"),
        new Rule("给付或赔偿", "(?:判决|判令)[^。\n]{0,45}(?:支付|偿还|赔偿|返还|给付)"));
    private static final Pattern NEGATIVE = Pattern.compile("(?:尚未|未能|未|无法|没有|不能|不予|并非|未曾|请求|要求|申请|建议|主张|希望|诉请|应当|不应)(?:法院|依法|双方|人民法院|予以|能够){0,2}$");
    private static final Pattern DENIAL = Pattern.compile("(?:无需|不予|不应|无须|不再|不得)(?:向.{1,10})?(?:支付|返还|给付|偿还|赔偿)");
    private static final Pattern SECTION = Pattern.compile("【(?:裁判内容|裁判结果|判决结果|调解结果)】([^【]+)");
    private static final Pattern AREA = Pattern.compile("^(北京|天津|河北|山西|内蒙古|辽宁|吉林|黑龙江|上海|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|广西|海南|重庆|四川|贵州|云南|西藏|陕西|甘肃|青海|宁夏|新疆|香港|澳门|台湾)");
    static String area(String court) {
        if (court.startsWith("最高人民法院")) return "最高人民法院";
        var m = AREA.matcher(court);
        return m.find() ? m.group() : "地区未识别";
    }
    static Map<String,String> signals(String result, String summary, String text) {
        var section = SECTION.matcher(text);
        var hits = new LinkedHashMap<String,String>();
        for (String source : List.of(result, section.find() ? section.group(1) : "", summary,
                text.split("\n(?:裁判要旨|关联索引)\\s*\n",2)[0])) {
            if (source.isBlank()) continue;
            for (var rule : RULES) {
                var m = rule.pattern.matcher(source);
                while (m.find()) {
                    if (NEGATIVE.matcher(source.substring(Math.max(0,m.start()-12),m.start())).find()
                            || DENIAL.matcher(m.group()).find()) continue;
                    hits.put(rule.name, source.substring(Math.max(0,m.start()-32),Math.min(source.length(),m.end()+32)));
                    break;
                }
            }
            if (!hits.isEmpty()) return hits;
        }
        return Map.of("未识别","");
    }
    private record Row(long id,String title,String court,String region,String year,String cause,Map<String,String> hits) {}
    private record Stamp(String editions, List<String> retired) {}
    private record Snapshot(long at, Stamp stamp, List<Row> rows) {}
    private Snapshot cache;

    // The worker writes via MySQL, outside this JVM. Check a covering index and the small
    // withdrawal list before reusing extracted text, including for a second service instance.
    private Stamp stamp() {
        String editions = db.queryForObject("""
                SELECT CONCAT_WS('/',COUNT(*),COALESCE(SUM(id),0),COALESCE(SUM(UNIX_TIMESTAMP(changed_at)),0))
                FROM case_government WHERE status=1
                """, String.class);
        var retired = db.queryForList("""
                SELECT source_url FROM library_sync_item WHERE state='retired' ORDER BY source_url
                """, String.class);
        return new Stamp(editions, retired);
    }

    private synchronized Snapshot snapshot() {
        Stamp current = stamp();
        if (cache != null && System.currentTimeMillis() - cache.at < 300_000 && cache.stamp.equals(current))
            return cache;
        var rows = new ArrayList<Row>();
        db.execute((ConnectionCallback<Void>) conn -> {
            try (var s = conn.createStatement(ResultSet.TYPE_FORWARD_ONLY,ResultSet.CONCUR_READ_ONLY)) {
                s.setFetchSize(Integer.MIN_VALUE);
                try (var r = s.executeQuery("""
                    SELECT c.id, COALESCE(NULLIF(TRIM(court_name),''),'法院未标注'),
                      COALESCE(NULLIF(TRIM(case_year),''),'年份未标注'),
                      COALESCE(NULLIF(TRIM(cause_name),''),'案由未标注'),
                      COALESCE(judgment_result,''),COALESCE(abstract,''),COALESCE(full_text,'')
                    FROM case_government c WHERE c.status=1 AND NOT EXISTS
                      (SELECT 1 FROM library_sync_item i WHERE i.state='retired' AND i.source_url=c.source)
                    ORDER BY c.id DESC
                    """)) {
                    while (r.next()) {
                        String summary=r.getString(6), court=r.getString(2);
                        String title=summary.substring(0,Math.min(summary.length(),100)).split("\n",2)[0];
                        rows.add(new Row(r.getLong(1),title.isBlank()?r.getString(4):title,court,area(court),
                            r.getString(3),r.getString(4),signals(r.getString(5),summary,r.getString(7))));
                    }
                }
            }
            return null;
        });
        return cache = new Snapshot(System.currentTimeMillis(), current, rows);
    }
    private static boolean matches(String choice,String value) {
        return choice==null || choice.isBlank() || value.equals(choice);
    }
    @org.springframework.transaction.annotation.Transactional(readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Map<String,Object> query(String region,String court,String year,String cause,String label,int page) {
        var data=snapshot();
        var regions=new TreeMap<String,Integer>();
        var courts=new TreeMap<String,Integer>();
        var years=new TreeMap<String,Integer>();
        var causes=new TreeMap<String,Integer>();
        var labels=new TreeMap<String,Integer>();
        var items=new ArrayList<Row>();
        int total=0;
        long offset=Math.max(0L,page-1L)*20;
        for (var row:data.rows) {
            if (!matches(region,row.region)||!matches(court,row.court)||!matches(year,row.year)
                ||!matches(cause,row.cause)||(!matches(label,"")&&!row.hits.containsKey(label))) continue;
            regions.merge(row.region,1,Integer::sum);
            courts.merge(row.court,1,Integer::sum);
            years.merge(row.year,1,Integer::sum);
            causes.merge(row.cause,1,Integer::sum);
            for (String hit:row.hits.keySet()) labels.merge(hit,1,Integer::sum);
            if (total++>=offset && items.size()<20) items.add(row);
        }
        return Map.of("at",data.at,"library",data.rows.size(),"total",total,"region",regions,
            "court",courts,"year",years,"cause",causes,"label",labels,"items",items);
    }
}
