package com.fazhitong.common.dto;

import lombok.Getter;

@Getter
public class PageParam {
    private int page = 1;
    private int size = 20;

    public void setPage(int page) {
        this.page = Math.max(1, page);
    }

    public void setSize(int size) {
        this.size = Math.max(1, Math.min(100, size));
    }
}
