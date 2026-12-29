package com.fazhitong.user.service.agenda;

import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.service.BoardStore;
import com.fazhitong.user.service.agenda.AgendaAccess.Scope;

import java.util.ArrayList;
import java.util.List;

/** Each source contributes the same fields. No business data is copied to the personal events table. */
final class AgendaSources {
    enum Projection { GRID, COUNT, ITEMS, REMINDERS, REDACTED, TITLED }

    record Source(String kind, String date, String id, String title, String fields, String scope, String keywords) {
        boolean pendingTask() { return kind.equals("TASK") || kind.equals("BOARD"); }
        boolean actionable() { return pendingTask() || kind.equals("OBLIGATION"); }

        String select(String condition, Projection projection, boolean search) {
            String projected = "";
            if (projection != Projection.GRID && projection != Projection.COUNT) {
                String times = kind.equals("EVENT")
                        ? "TIME_FORMAT(e.start_time,'%H:%i') AS start_time,TIME_FORMAT(e.end_time,'%H:%i') AS end_time"
                        : "NULL AS start_time,NULL AS end_time";
                projected = ", " + id + " AS id," + (projection == Projection.REDACTED ? "NULL" : title)
                        + " AS title," + times;
                if (projection == Projection.ITEMS) projected += "," + fields;
                if (projection == Projection.REMINDERS) {
                    projected += switch (kind) {
                        case "EVENT" -> ", e.revision,COALESCE(m.case_name,c.title) AS linked_title";
                        case "BOARD" -> ", t.revision,c.name AS linked_title";
                        case "TASK" -> ", t.revision,m.case_name AS linked_title";
                        case "OBLIGATION" -> ", o.revision,c.title AS linked_title";
                        case "CONTRACT" -> ", c.revision,c.contract_no AS linked_title";
                        case "IP" -> ", 0 AS revision,i.register_no AS linked_title";
                        default -> throw new IllegalStateException("未知提醒来源");
                    };
                }
            }
            return "SELECT '" + kind + "' AS kind, " + date + " AS item_date" + projected + " " + scope
                    + (search ? " AND (" + keywords + ")" : "") + " AND (" + condition + ")";
        }
    }

    private AgendaSources() {}

    static List<Source> available(Scope scope, String kind) {
        var all = new ArrayList<Source>();
        String eventFilter = scope.caseId() != null ? " AND e.case_id=:caseId"
                : scope.contractId() != null ? " AND e.contract_id=:contractId" : "";
        all.add(new Source("EVENT", "e.event_date", "e.id", "e.title", """
                e.location,e.note,m.id AS case_id,c.id AS contract_id,COALESCE(m.case_name,c.title) AS linked_title,
                NULL AS category,e.revision,NULL AS amount,NULL AS assignee
                """, """
                FROM agenda_event e
                LEFT JOIN lawyer_case m ON e.case_id=m.id AND m.lawyer_id=:owner
                LEFT JOIN enterprise_contract c ON e.contract_id=c.id AND c.enterprise_id=:workspace
                WHERE e.user_id=:owner AND e.owner_role=:role
                """ + eventFilter, "LOCATE(:q,e.title) OR LOCATE(:q,e.location) OR LOCATE(:q,m.case_name) OR LOCATE(:q,c.title)"));

        // Numeric team case IDs never refer to a lawyer case or enterprise contract.
        if (scope.caseId() == null && scope.contractId() == null) {
            all.add(new Source("BOARD", "t.due_date", "t.id", "t.title", """
                    NULL AS location,NULL AS note,NULL AS case_id,NULL AS contract_id,c.name AS linked_title,
                    t.stage AS category,t.revision,NULL AS amount,NULL AS assignee
                    """, """
                    FROM studio_task t JOIN studio_case c ON c.id=t.case_id
                    WHERE
                    """ + BoardStore.PENDING_FOR_ACCOUNT, "LOCATE(:q,t.title) OR LOCATE(:q,c.name)"));
        }

        if (scope.lawyer() && scope.contractId() == null) {
            all.add(new Source("TASK", "t.due_date", "t.id", "t.title", """
                    NULL AS location,NULL AS note,
                    m.id AS case_id,NULL AS contract_id,m.case_name AS linked_title,NULL AS category,t.revision,NULL AS amount,NULL AS assignee
                    """, """
                    FROM lawyer_task t LEFT JOIN lawyer_case m ON t.case_id=m.id AND m.lawyer_id=:owner
                    WHERE t.lawyer_id=:owner AND t.done=0
                    """ + (scope.caseId() == null ? "" : " AND t.case_id=:caseId"),
                    "LOCATE(:q,t.title) OR LOCATE(:q,m.case_name)"));
        }

        if (scope.workspace() != null && scope.caseId() == null) {
            String contractFilter = scope.contractId() == null ? "" : " AND c.id=:contractId";
            all.add(new Source("OBLIGATION", "o.due_date", "o.id", "o.title", """
                    NULL AS location,NULL AS note,
                    NULL AS case_id,c.id AS contract_id,c.title AS linked_title,o.category,o.revision,
                    CAST(o.amount AS CHAR) AS amount,o.assignee
                    """, """
                    FROM contract_obligation o JOIN enterprise_contract c
                        ON c.id=o.contract_id AND c.enterprise_id=o.enterprise_id
                    WHERE o.enterprise_id=:workspace AND o.status='OPEN'
                    """ + contractFilter,
                    "LOCATE(:q,o.title) OR LOCATE(:q,c.title) OR LOCATE(:q,c.contract_no) OR LOCATE(:q,o.assignee)"));
            all.add(new Source("CONTRACT", "c.expire_date", "c.id", "COALESCE(NULLIF(c.title,''),'未命名合同')", """
                    NULL AS location,NULL AS note,NULL AS case_id,c.id AS contract_id,c.contract_no AS linked_title,
                    c.status AS category,c.revision,NULL AS amount,NULL AS assignee
                    """, """
                    FROM enterprise_contract c WHERE c.enterprise_id=:workspace
                        AND c.status IN ('SIGNED','PENDING_SIGN') AND c.expire_date IS NOT NULL
                    """ + contractFilter, "LOCATE(:q,c.title) OR LOCATE(:q,c.contract_no)"));
            if (scope.contractId() == null) {
                all.add(new Source("IP", "DATE(i.expire_date)", "i.id", "COALESCE(NULLIF(i.name,''),'未命名知识产权')", """
                        NULL AS location,NULL AS note,NULL AS case_id,NULL AS contract_id,i.register_no AS linked_title,
                        i.ip_type AS category,0 AS revision,NULL AS amount,NULL AS assignee
                        """, """
                        FROM ip_record i WHERE i.enterprise_id=:workspace AND i.status='GRANTED' AND i.expire_date IS NOT NULL
                        """, "LOCATE(:q,i.name) OR LOCATE(:q,i.register_no)"));
            }
        }
        if ("ALL".equals(kind)) return all;
        var selected = all.stream().filter(source -> source.kind().equals(kind)).toList();
        if (selected.isEmpty()) throw new BusinessException(400, "此日程范围不支持该来源");
        return selected;
    }
}
