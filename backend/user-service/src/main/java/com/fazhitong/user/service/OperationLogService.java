package com.fazhitong.user.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.user.entity.OperationLog;
import com.fazhitong.user.entity.OperationType;
import com.fazhitong.user.mapper.OperationLogMapper;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class OperationLogService {

    private final OperationLogMapper operationLogMapper;

    /** 记录一条操作日志 */
    public void log(Long userId, String username, String action, String ip, String result) {
        OperationLog l = new OperationLog();
        l.setUserId(userId);
        l.setUsername(username);
        l.setAction(action);
        l.setIp(ip);
        l.setResult(result);
        operationLogMapper.insert(l);
    }

    private static final int MAX_EXPORT = 5000;
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    public record Filter(String keyword, String result, OperationType type,
                         @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
                         @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate) {}
    public record Export(String csv, int count) {}

    private LambdaQueryWrapper<OperationLog> query(Filter filter) {
        var query = new LambdaQueryWrapper<OperationLog>()
                .orderByDesc(OperationLog::getCreateTime).orderByDesc(OperationLog::getId);
        if (filter.keyword() != null && !filter.keyword().isBlank()) {
            String keyword = filter.keyword().strip();
            if (keyword.length() > 255) throw new BusinessException(400, "关键词不能超过 255 个字符");
            query.apply("(LOCATE({0}, action) > 0 OR LOCATE({0}, username) > 0)", keyword);
        }
        if (filter.result() != null && !filter.result().isBlank()) {
            if (!Set.of("成功", "失败").contains(filter.result())) throw new BusinessException(400, "请选择操作结果");
            query.eq(OperationLog::getResult, filter.result());
        }
        var type = filter.type();
        if (type == OperationType.OTHER) {
            query.and(group -> group.isNull(OperationLog::getAction).or(unknown -> {
                for (OperationType known : OperationType.values()) {
                    for (String prefix : known.prefixes) unknown.notLikeRight(OperationLog::getAction, prefix);
                }
            }));
        } else if (type != null) {
            query.and(group -> {
                for (String prefix : type.prefixes) group.or().likeRight(OperationLog::getAction, prefix);
            });
        }
        LocalDate start = filter.startDate(), end = filter.endDate();
        if (start != null && end != null && start.isAfter(end)) {
            throw new BusinessException(400, "开始日期不能晚于结束日期");
        }
        if (start != null) query.ge(OperationLog::getCreateTime, start.atStartOfDay());
        if (end != null) query.lt(OperationLog::getCreateTime, end.plusDays(1).atStartOfDay());
        return query;
    }

    public PageResult<OperationLog> pageList(PageParam params, Filter filter) {
        Page<OperationLog> page = operationLogMapper.selectPage(
                new Page<>(params.getPage(), params.getSize()), query(filter));
        return PageResult.of(page.getRecords(), page.getTotal(), params.getPage(), params.getSize());
    }

    public Export export(Filter filter) {
        var rows = operationLogMapper.selectList(query(filter).last("LIMIT " + (MAX_EXPORT + 1)));
        if (rows.size() > MAX_EXPORT) throw new BusinessException(400, "超过 5000 条，请缩小查询范围后导出");
        StringBuilder csv = new StringBuilder("时间,操作人,操作类型,操作内容,IP地址,结果\r\n");
        for (var row : rows) {
            csv.append(String.join(",",
                    cell(row.getCreateTime() == null ? "" : TIME.format(row.getCreateTime())),
                    cell(row.getUsername()), cell(row.getActionType()), cell(row.getAction()),
                    cell(row.getIp()), cell(row.getResult()))).append("\r\n");
        }
        return new Export(csv.toString(), rows.size());
    }

    static String cell(String value) {
        if (value == null) return "\"\"";
        int i = 0;
        while (i < value.length()) {
            char ch = value.charAt(i);
            if (!Character.isWhitespace(ch) && !Character.isSpaceChar(ch) && ch != '\ufeff') break;
            i++;
        }
        if ((i < value.length() && "=+-@＝＋－＠".indexOf(value.charAt(i)) >= 0)
                || (!value.isEmpty() && "\t\r\n".indexOf(value.charAt(0)) >= 0)) {
            value = "'" + value;
        }
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }

    /** 从请求中取客户端 IP：优先 X-Forwarded-For，退化 remoteAddr */
    public static String clientIp(HttpServletRequest request) {
        if (request == null) return null;
        String xff = request.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            return xff.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
