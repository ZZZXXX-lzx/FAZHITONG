package com.fazhitong.common.exception;

import com.fazhitong.common.dto.ApiResult;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.BindException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
@ConditionalOnClass(name = "org.springframework.web.servlet.DispatcherServlet")
public class GlobalExceptionHandler {
    private static final Logger LOG = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ApiResult<Void>> handleBusiness(BusinessException e) {
        int code = e.getCode();
        int status = (code >= 400 && code <= 599) ? code : 400;
        return ResponseEntity.status(status).body(ApiResult.error(code, e.getMessage()));
    }

    @ExceptionHandler(BindException.class)
    public ResponseEntity<ApiResult<Void>> handleBind(BindException e) {
        String msg = e.getBindingResult().getFieldErrors().stream()
                .map(f -> f.getDefaultMessage() == null || f.isBindingFailure()
                        ? f.getField() + " 格式错误" : f.getDefaultMessage())
                .findFirst().orElse("参数校验失败");
        return ResponseEntity.badRequest().body(ApiResult.error(400, msg));
    }

    @ExceptionHandler({ConstraintViolationException.class, IllegalArgumentException.class,
            HttpMessageNotReadableException.class})
    public ResponseEntity<ApiResult<Void>> invalidInput(Exception e) {
        return ResponseEntity.badRequest().body(ApiResult.error(400, "请求参数格式错误"));
    }

    @ExceptionHandler(DuplicateKeyException.class)
    public ResponseEntity<ApiResult<Void>> duplicate() {
        return ResponseEntity.status(409).body(ApiResult.error(409, "该记录已存在，请勿重复提交"));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiResult<Void>> tooLarge() {
        return ResponseEntity.status(413).body(ApiResult.error(413, "文件超过上传大小限制"));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResult<Void>> handleException(Exception e) {
        if (e instanceof ErrorResponse error) {
            int status = error.getStatusCode().value();
            return ResponseEntity.status(status).body(ApiResult.error(status,
                    status == 404 ? "资源不存在" : "请求方式或参数不正确"));
        }
        // 不把 SQL、密码、客户材料或服务内部异常回显到请求和常规日志。
        LOG.error("请求处理失败 [{}] {}", e.getClass().getSimpleName(),
                e.getStackTrace().length > 0 ? e.getStackTrace()[0] : "");
        return ResponseEntity.internalServerError().body(ApiResult.error(500, "服务暂时不可用，请稍后再试"));
    }
}
