package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.user.service.StudioArchives;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/studio-archives")
@RequiredArgsConstructor
public class ArchiveController {
    private final StudioArchives archives;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    @GetMapping
    public ApiResult<?> list(@RequestAttribute("authenticatedUserId") long user) {
        return ApiResult.success(archives.list(user));
    }

    @GetMapping("/{id}")
    public ApiResult<?> load(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(archives.load(user, id));
    }

    @PostMapping(consumes=MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public ApiResult<?> create(@RequestAttribute("authenticatedUserId") long user,
            HttpServletRequest request) throws IOException {
        return ApiResult.success(archives.create(user, request.getInputStream().readNBytes(StudioArchives.MAX_BYTES + 1)));
    }

    @PutMapping(value="/{id}", consumes=MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public ApiResult<?> replace(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestParam int revision, HttpServletRequest request) throws IOException {
        archives.replace(user, id, revision, request.getInputStream().readNBytes(StudioArchives.MAX_BYTES + 1));
        return ApiResult.success();
    }

    @DeleteMapping("/{id}")
    public ApiResult<?> remove(@RequestAttribute("authenticatedUserId") long user,
            @PathVariable long id, @RequestParam int revision) {
        archives.remove(user, id, revision);
        return ApiResult.success();
    }
}
