package com.fazhitong.consultation.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;

public record TaskChecklist(@NotNull @Size(min = 1, max = 20) List<@NotNull @Valid Item> items) {
    public record Item(@NotBlank @Size(max = 200) String title, LocalDate dueDate) {}
}
