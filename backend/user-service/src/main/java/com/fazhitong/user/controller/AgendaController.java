package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.security.Access;
import com.fazhitong.common.security.CurrentUser;
import com.fazhitong.user.service.agenda.AgendaEvents;
import com.fazhitong.user.service.agenda.AgendaFilter;
import com.fazhitong.user.service.agenda.AgendaOverlap;
import com.fazhitong.user.service.agenda.AgendaQuery;
import com.fazhitong.user.service.agenda.AgendaReminders;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/agenda")
@RequiredArgsConstructor
public class AgendaController {
    private final AgendaQuery query;
    private final AgendaEvents events;
    private final AgendaReminders reminders;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    @ExceptionHandler(AgendaOverlap.class)
    public ResponseEntity<ApiResult<AgendaOverlap.Report>> conflict(AgendaOverlap conflict) {
        var message = ApiResult.<AgendaOverlap.Report>error(conflict.getCode(), conflict.getMessage());
        message.setData(conflict.report());
        return ResponseEntity.status(conflict.getCode()).body(message);
    }

    @GetMapping
    public ApiResult<AgendaQuery.Board> list(@RequestAttribute("currentUser") CurrentUser user,
            @ModelAttribute AgendaFilter filter, PageParam page) {
        return ApiResult.success(query.list(user, filter, page));
    }

    // Keep free-text searches out of browser history and HTTP access-log request targets.
    @PostMapping("/search")
    public ApiResult<AgendaQuery.Board> search(@RequestAttribute("currentUser") CurrentUser user,
            @RequestBody AgendaFilter filter, PageParam page) {
        return ApiResult.success(query.list(user, filter, page));
    }

    @GetMapping("/week")
    public ApiResult<List<AgendaQuery.Weekday>> week(@RequestAttribute("currentUser") CurrentUser user) {
        return ApiResult.success(query.week(user));
    }

    @GetMapping("/reminders")
    public ApiResult<AgendaReminders.Board> reminders(@RequestAttribute("currentUser") CurrentUser user,
            @RequestParam(defaultValue = "OPEN") String view, @RequestParam(defaultValue = "ALL") String kind,
            PageParam page) {
        return ApiResult.success(reminders.list(user, view, kind, page));
    }

    @PostMapping("/reminders/snooze")
    public ApiResult<Void> snooze(@RequestAttribute("currentUser") CurrentUser user,
            @RequestBody AgendaReminders.Change change) {
        reminders.change(user, change);
        return ApiResult.success();
    }

    @PostMapping("/export")
    public ApiResult<AgendaQuery.File> export(@RequestAttribute("currentUser") CurrentUser user,
            @RequestBody AgendaFilter filter, @RequestParam(defaultValue = "false") boolean includeTitles) {
        return ApiResult.success(query.export(user, filter, includeTitles));
    }

    @PostMapping("/events")
    public ApiResult<Long> create(@RequestAttribute("currentUser") CurrentUser user,
            @Valid @RequestBody AgendaEvents.Input input, @RequestParam(defaultValue = "false") boolean allowOverlap) {
        return ApiResult.success(events.save(user, null, 0, input, allowOverlap));
    }

    @PutMapping("/events/{id}")
    public ApiResult<Long> update(@RequestAttribute("currentUser") CurrentUser user,
            @PathVariable long id, @RequestParam int revision, @Valid @RequestBody AgendaEvents.Input input,
            @RequestParam(defaultValue = "false") boolean allowOverlap) {
        return ApiResult.success(events.save(user, id, revision, input, allowOverlap));
    }

    @DeleteMapping("/events/{id}")
    public ApiResult<Void> delete(@RequestAttribute("currentUser") CurrentUser user,
            @PathVariable long id, @RequestParam int revision) {
        events.delete(user, id, revision);
        return ApiResult.success();
    }
}
