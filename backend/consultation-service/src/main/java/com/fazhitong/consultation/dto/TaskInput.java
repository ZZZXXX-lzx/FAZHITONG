package com.fazhitong.consultation.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record TaskInput(@NotBlank @Size(max = 200) String title, @Positive Long caseId, LocalDate dueDate) {}
