package com.fazhitong.consultation.service;

import com.fazhitong.common.db.BusinessNotice;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import com.fazhitong.common.security.CurrentUser;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import java.util.Set;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.ai.AiClient;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.consultation.entity.Consultation;
import com.fazhitong.consultation.mapper.ConsultationMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class ConsultationService {

    private final JdbcTemplate db;

    private static final String LEGAL_SYSTEM_PROMPT =
            "你是一位专业的中国法律顾问。请用简洁、通俗的中文回答用户的法律问题，"
                    + "给出法律依据和可操作建议。涉及诉讼等复杂事务时，提示用户咨询执业律师。请勿编造法条。";

    private final ConsultationMapper consultationMapper;

    public Consultation create(Long userId, String title, String question, String type) {
        if (title == null || title.isBlank() || title.length() > 256
                || question == null || question.isBlank() || question.length() > 10000) {
            throw new BusinessException("请填写标题和问题，问题不超过 10000 字");
        }
        if (!Set.of("AI", "LAWYER").contains(type)) throw new BusinessException("咨询类型不正确");
        Consultation c = new Consultation();
        c.setUserId(userId);
        c.setTitle(title.strip());
        c.setQuestion(question.strip());
        c.setConsultationType(type);
        c.setStatus(0);
        if ("AI".equals(type)) {
            String result = AiClient.chat(LEGAL_SYSTEM_PROMPT, c.getQuestion());
            c.setAnswer(result != null ? result : generateAiAnswer(c.getQuestion()));
            c.setAnswerSource(result != null ? "AI" : "RULE");
            c.setStatus(1);
            c.setAnswerTime(LocalDateTime.now());
        }
        consultationMapper.insert(c);
        return c;
    }

    /** 未配置模型或模型暂时不可用时，仅提供本地关键词提示。 */
    private String generateAiAnswer(String question) {
        String q = question == null ? "" : question;
        String category = "民事法律问题";
        if (containsAny(q, "劳动", "工资", "加班", "辞退", "工伤", "社保")) {
            category = "劳动争议";
        } else if (containsAny(q, "离婚", "结婚", "抚养", "继承", "财产分割", "彩礼")) {
            category = "婚姻家庭";
        } else if (containsAny(q, "合同", "违约", "货款", "定金", "解除")) {
            category = "合同纠纷";
        } else if (containsAny(q, "交通事故", "车祸", "撞", "交强险")) {
            category = "交通事故";
        } else if (containsAny(q, "借款", "借条", "欠款", "利息", "担保")) {
            category = "民间借贷";
        } else if (containsAny(q, "商标", "专利", "著作权", "侵权")) {
            category = "知识产权";
        } else if (containsAny(q, "买房", "租房", "房产", "物业", "烂尾")) {
            category = "房产纠纷";
        } else if (containsAny(q, "消费", "网购", "退一赔三", "欺诈", "假货")) {
            category = "消费维权";
        }
        return "根据关键词，您的问题可能涉及【" + category + "】。\n\n"
                + "建议您：\n"
                + "1. 收集并保存相关证据（合同、聊天记录、转账凭证、票据等）；\n"
                + "2. 明确争议焦点与诉求，优先尝试与对方协商解决；\n"
                + "3. 协商不成的，可通过人民调解、仲裁或诉讼等途径维权。\n\n"
                + "（本提示由本地规则生成，不构成正式法律意见，如需精准判断建议咨询专业律师。）";
    }

    private boolean containsAny(String text, String... keywords) {
        for (String k : keywords) {
            if (text.contains(k)) {
                return true;
            }
        }
        return false;
    }

    @Transactional
    public Consultation answer(Long id, Long lawyerId, String answer) {
        if (answer == null || answer.isBlank() || answer.length() > 10000) {
            throw new BusinessException("回复内容须为 1 到 10000 字");
        }
        // 抢答只做一次带条件的 UPDATE。第二位回复者不会覆盖第一位的答案。
        int changed = consultationMapper.update(null, new LambdaUpdateWrapper<Consultation>()
                .eq(Consultation::getId, id)
                .eq(Consultation::getConsultationType, "LAWYER")
                .eq(Consultation::getStatus, 0)
                .isNull(Consultation::getLawyerId)
                .set(Consultation::getLawyerId, lawyerId)
                .set(Consultation::getAnswer, answer.strip())
                .set(Consultation::getAnswerSource, "LAWYER")
                .set(Consultation::getStatus, 1)
                .set(Consultation::getAnswerTime, LocalDateTime.now()));
        if (changed != 1) throw new BusinessException(409, "咨询已被回复或不在待回复队列，请刷新");
        Consultation result = consultationMapper.selectById(id);
        BusinessNotice.CONSULT_REPLIED.send(db, result.getUserId(), id);
        return result;
    }

    public PageResult<Consultation> listByUser(Long userId, String type, Integer status, PageParam pageParam) {
        if (type != null && !Set.of("AI", "LAWYER").contains(type)) {
            throw new BusinessException("咨询类型不正确");
        }
        if (status != null && status != 0 && status != 1) {
            throw new BusinessException("咨询状态不正确");
        }
        Page<Consultation> page = consultationMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()),
                new LambdaQueryWrapper<Consultation>()
                        .eq(Consultation::getUserId, userId)
                        .eq(type != null, Consultation::getConsultationType, type)
                        .eq(status != null, Consultation::getStatus, status)
                        .orderByDesc(Consultation::getCreateTime).orderByDesc(Consultation::getId));
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public PageResult<Consultation> listByLawyer(Long lawyerId, PageParam pageParam) {
        Page<Consultation> page = consultationMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()),
                new LambdaQueryWrapper<Consultation>()
                        .eq(Consultation::getLawyerId, lawyerId)
                        .orderByDesc(Consultation::getCreateTime).orderByDesc(Consultation::getId));
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public PageResult<Consultation> listPending(PageParam pageParam) {
        Page<Consultation> page = consultationMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()),
                new LambdaQueryWrapper<Consultation>()
                        .eq(Consultation::getStatus, 0)
                        .eq(Consultation::getConsultationType, "LAWYER")
                        .isNull(Consultation::getLawyerId)
                        .orderByDesc(Consultation::getCreateTime).orderByDesc(Consultation::getId));
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }

    public Consultation getById(Long id, CurrentUser user) {
        Consultation c = consultationMapper.selectById(id);
        if (c == null || (!user.isAdmin() && !user.id().equals(c.getUserId())
                && !user.id().equals(c.getLawyerId()))) {
            throw new BusinessException(404, "咨询记录不存在");
        }
        return c;
    }

    public PageResult<Consultation> listAll(Integer status, PageParam pageParam) {
        Page<Consultation> page = consultationMapper.selectPage(
                new Page<>(pageParam.getPage(), pageParam.getSize()),
                new LambdaQueryWrapper<Consultation>()
                        .eq(status != null, Consultation::getStatus, status)
                        .orderByDesc(Consultation::getCreateTime).orderByDesc(Consultation::getId));
        return PageResult.of(page.getRecords(), page.getTotal(), (int) page.getCurrent(), (int) page.getSize());
    }
}
