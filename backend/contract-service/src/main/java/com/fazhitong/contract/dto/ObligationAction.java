package com.fazhitong.contract.dto;

import com.fazhitong.common.exception.BusinessException;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record ObligationAction(@NotBlank String action, LocalDate completedOn, @Size(max = 1000) String note) {
    public String target(String status, LocalDate today) {
        if ("COMPLETE".equals(action)) {
            if (completedOn == null || completedOn.isAfter(today) || completedOn.getYear() < 1000) {
                throw new BusinessException(400, "请填写不晚于今天的实际完成日期");
            }
        } else if (completedOn != null) {
            throw new BusinessException(400, "只有完成登记可填写完成日期");
        }
        if (("CANCEL".equals(action) || "REOPEN".equals(action)) && ObligationInput.clean(note) == null) {
            throw new BusinessException(400, "请说明取消或重新打开的原因");
        }
        String target = switch (action) {
            case "COMPLETE" -> "DONE";
            case "CANCEL" -> "CANCELED";
            case "REOPEN" -> "OPEN";
            default -> throw new BusinessException(400, "未知的履约操作");
        };
        if ("OPEN".equals(status) == "OPEN".equals(target)) {
            throw new BusinessException(409, "当前状态不允许该操作，请刷新后重试");
        }
        return target;
    }
}
