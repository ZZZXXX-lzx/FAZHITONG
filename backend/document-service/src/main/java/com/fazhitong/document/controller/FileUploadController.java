package com.fazhitong.document.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.exception.BusinessException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/document/file")
public class FileUploadController {
    private static final Set<String> FORMATS = Set.of("pdf", "docx", "doc", "txt", "png", "jpg", "jpeg", "xlsx", "xls", "csv");
    private final Path root;

    public FileUploadController(@Value("${file.upload-dir:uploads}") String directory) {
        this.root = Path.of(directory).toAbsolutePath().normalize();
    }

    @PostMapping("/upload")
    public ApiResult<String> upload(@RequestParam("file") MultipartFile file,
                                    @RequestAttribute("authenticatedUserId") Long userId) throws IOException {
        String name = file.getOriginalFilename();
        if (file.isEmpty() || name == null || name.lastIndexOf('.') <= 0) {
            throw new BusinessException("请选择有效的文件");
        }
        String suffix = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        if (!FORMATS.contains(suffix)) throw new BusinessException("不支持该文件类型");
        Path directory = Files.createDirectories(root.resolve(userId.toString()));
        String key = UUID.randomUUID() + "." + suffix;
        try (var input = file.getInputStream()) {
            Files.copy(input, directory.resolve(key));
        }
        return ApiResult.success("/api/document/file/" + key);
    }

    @GetMapping("/{key}")
    public ResponseEntity<Resource> download(@PathVariable String key,
                                              @RequestAttribute("authenticatedUserId") Long userId) {
        if (!key.matches("[a-f0-9-]{36}[.][a-z0-9]{1,5}")) throw new BusinessException(404, "文件不存在");
        Path path = root.resolve(userId.toString()).resolve(key);
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) throw new BusinessException(404, "文件不存在");
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + key + "\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(new FileSystemResource(path));
    }
}
