package com.fazhitong.common.security;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** 方法声明优先于类声明。未标注的业务接口一律需要登录。 */
@Target({ElementType.TYPE, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface Access {
    Level value();

    enum Level {
        PUBLIC, AUTHENTICATED, LAWYER, VERIFIED_LAWYER, ENTERPRISE, ADMIN;

        public boolean allows(CurrentUser user) {
            if (user.isAdmin()) return true;
            return switch (this) {
                case PUBLIC, AUTHENTICATED -> true;
                case LAWYER, VERIFIED_LAWYER -> "LAWYER".equals(user.role());
                case ENTERPRISE -> "ENTERPRISE".equals(user.role());
                case ADMIN -> false;
            };
        }
    }
}
