package com.fazhitong.common.db;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDateTime;

/** Fixed summaries only. Details stay with the owning service and require a fresh authorization check. */
public enum BusinessNotice {
    CASE_UPDATE("CASE_UPDATE", "关注的案例有变动", "请查看单篇追踪记录，核对最新收录状态。"),
    CASE_MATCH("CASE_MATCH", "追踪的检索有新案例", "查看本组新增案例，核对来源与裁判要点。"),
    LAW_CHANGED("LAW", "订阅的法规收录信息有变化", "请查看本次检查记录，核对版本和官方原文。"),
    TEAM_INVITE("TEAM", "收到团队邀请", "请到团队成员核对发起人编号和分工，再决定是否加入。"),
    TEAM_CHANGE("TEAM", "团队成员状态已更新", "请到团队成员查看变动，原有任务仍按原授权办理。"),
    TASK_OFFER("TASK", "有新的办案任务待接收", "请核对任务，再决定是否接收。"),
    TASK_ACCEPT("TASK", "办案任务已接收", "经办人已确认接收。"),
    TASK_DECLINE("TASK", "办案任务已拒收", "请核对原因并重新安排。"),
    TASK_REVIEW("TASK", "办案任务待复核", "经办人已提交办理结果，请核对。"),
    TASK_RETURN("TASK", "办案任务已退回", "请根据复核意见补充办理。"),
    TASK_DONE("TASK", "办案任务已办结", "请查看办理记录。"),
    TASK_CHANGE("TASK", "办案任务已更新", "请到团队办案查看最新进展。"),
    TASK_TRANSFERRED("TASK_CLOSED", "办案任务已转交", "发起人已将原分工转交，你对此任务和共享材料的访问已结束。"),
    TASK_SEALED("TASK_CLOSED", "已办结任务访问结束", "发起人已关闭你对该任务和共享材料的访问，原有工时和办结记录保留。"),
    TASK_CLOSE("TASK_CLOSED", "办案任务已撤回", "任务和共享材料已停止访问。"),
    TASK_SOON("TASK_DUE", "办案任务三天内到期", "请在团队办案中核对期限。"),
    TASK_TODAY("TASK_DUE", "办案任务今日到期", "请及时处理，并核对复核进度。"),
    TASK_LATE("TASK_DUE", "办案任务已逾期", "请查看任务并跟进办理。"),
    STUDIO_FIRST("STUDIO", "有新的协作待经办", "请在办案工作台核对内容并办理。"),
    STUDIO_SECOND("STUDIO", "有协作待复核", "请在办案工作台查看经办意见。"),
    STUDIO_PROGRESS("STUDIO", "协作已转交复核", "经办人已提交处理结果。"),
    STUDIO_DONE("STUDIO", "协作已完成", "请在办案工作台核对最终结果。"),
    STUDIO_RETURN("STUDIO", "协作已退回", "请在办案工作台查看退回意见。"),
    STUDIO_CANCEL("STUDIO_CLOSED", "协作已撤回", "发起人已停止共享，原记录不再可访问。"),
    CONSULT_REPLIED("CONSULT", "律师已答复你的咨询", "查看问题和律师的答复。"),
    ASSIGNED("RECEIVED", "收到新的委托", "请核对委托内容，再决定是否受理。"),
    CANCELLED("RECEIVED", "委托人已取消委托", "这项委托已取消，无需受理。"),
    ACCEPTED("ENTRUST", "律师已受理委托", "查看最新进度和律师留言。"),
    STARTED("ENTRUST", "律师已开始办理", "可在委托详情查看办理进度。"),
    FINISHED("ENTRUST", "律师已完成委托", "请核对委托的办理结果。"),
    AID_APPROVED("AID", "法律援助申请已通过", "查看本次审核意见和指派情况。"),
    AID_REJECTED("AID", "法律援助申请未通过", "请查阅本次审核意见。"),
    FEEDBACK_REPLIED("FEEDBACK", "平台已回复你的反馈", "查看反馈原文和最新回复。"),
    LAWYER_APPROVED("LAWYER", "律师资料审核通过", "查看本次审核记录。"),
    LAWYER_REJECTED("LAWYER", "律师资料需补正", "查看驳回原因，修改资料后可再次提交。"),
    COMPANY_APPROVED("ENTERPRISE", "企业资料审核通过", "查看本次审核记录。"),
    COMPANY_REJECTED("ENTERPRISE", "企业资料需补正", "查看驳回原因，修改资料后可再次提交。");

    public static final String PREFIX = "BIZ_";
    private final String type;
    private final String title;
    private final String content;

    BusinessNotice(String category, String title, String content) {
        this.type = PREFIX + category;
        this.title = title;
        this.content = content;
    }

    /** Use the transaction that won the conditional state change. A rollback removes both writes. */
    public void send(JdbcTemplate db, Long recipient, Long reference) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("业务通知必须与业务记录一起提交");
        }
        if (recipient == null || reference == null) throw new IllegalArgumentException("缺少消息接收人或业务编号");
        db.update("""
                INSERT INTO notification (user_id, title, content, type, ref_id, is_read, create_time)
                VALUES (?, ?, ?, ?, ?, 0, ?)
                """, recipient, title, content, type, reference, LocalDateTime.now());
    }
}
