package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.user.service.ProfileReviews;
import com.fazhitong.user.service.ProfileReviews.Kind;
import com.fazhitong.user.service.ProfileReviews.Review;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/profile-reviews/{kind}")
@RequiredArgsConstructor
public class ProfileReviewController {
    private final ProfileReviews reviews;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    @GetMapping
    public ApiResult<PageResult<Review>> history(@RequestAttribute("currentUser") CurrentUser user,
            @PathVariable Kind kind, @RequestParam long profileId, PageParam page) {
        return ApiResult.success(reviews.history(user, kind, profileId, page));
    }

    @GetMapping("/{id}")
    public ApiResult<Review> detail(@RequestAttribute("currentUser") CurrentUser user,
            @PathVariable Kind kind, @PathVariable long id) {
        return ApiResult.success(reviews.detail(user, kind, id));
    }
}
