package com.fazhitong.contract.dto;

import com.fazhitong.common.exception.BusinessException;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;

import java.math.BigDecimal;
import java.time.LocalDate;

public record ObligationInput(
        @NotBlank @Size(max = 160) String title,
        @NotBlank @Pattern(regexp = "RECEIVE|PAY|DELIVER|ACCEPT|RENEW|OTHER") String category,
        @Size(max = 64) String assignee,
        @NotNull LocalDate dueDate,
        @NotNull @Min(0) @Max(365) Integer remindDays,
        @Pattern(regexp = "[0-9]{1,14}([.][0-9]{1,2})?") String amount,
        @Size(max = 500) String clause,
        @Size(max = 2000) String description) {

    public static String clean(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    public MapSqlParameterSource values() {
        if (dueDate.getYear() < 1000 || dueDate.getYear() > 9999) {
            throw new BusinessException(400, "履约日期超出有效范围");
        }
        BigDecimal money = amount == null ? null : new BigDecimal(amount);
        if (money != null && (money.signum() <= 0 || !("RECEIVE".equals(category) || "PAY".equals(category)))) {
            throw new BusinessException(400, "只有收付款节点可填写金额，且金额必须大于零");
        }
        return new MapSqlParameterSource()
                .addValue("title", title.strip()).addValue("category", category)
                .addValue("assignee", clean(assignee)).addValue("due", dueDate)
                .addValue("days", remindDays).addValue("amount", money)
                .addValue("description", clean(description));
    }
}
