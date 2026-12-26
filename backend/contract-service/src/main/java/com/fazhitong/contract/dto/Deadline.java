package com.fazhitong.contract.dto;

import java.time.LocalDate;

/** A dashboard row without contract text, signing credentials or owner details. */
public record Deadline(String kind, Long id, String title, String status, LocalDate expireDate, int daysToExpire) {}
