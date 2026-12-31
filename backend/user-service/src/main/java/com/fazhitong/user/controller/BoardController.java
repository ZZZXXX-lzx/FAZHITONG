package com.fazhitong.user.controller;

import com.fazhitong.common.dto.ApiResult;
import com.fazhitong.common.security.Access;
import com.fazhitong.user.service.BoardReviews;
import com.fazhitong.user.service.BoardEffort;
import com.fazhitong.user.service.BoardWorkload;
import com.fazhitong.user.service.BoardTeam;
import com.fazhitong.user.service.BoardBatch;
import com.fazhitong.user.service.BoardHandover;
import com.fazhitong.user.service.HandoverReport;
import com.fazhitong.user.service.TaskBoard;
import com.fazhitong.user.service.TaskMaterials;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@Access(Access.Level.AUTHENTICATED)
@RestController
@RequestMapping("/user/board")
@RequiredArgsConstructor
public class BoardController {
    private final TaskBoard tasks;
    private final TaskMaterials materials;
    private final BoardTeam team;
    private final BoardBatch batches;
    private final BoardReviews reviews;
    private final BoardEffort effort;
    private final BoardWorkload workload;
    private final BoardHandover handover;
    private final HandoverReport handoverReport;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    @GetMapping
    public ApiResult<?> list(@RequestAttribute("authenticatedUserId") long user,
            @RequestParam(required=false) Long caseId, @RequestParam(required=false) String keyword,
            @RequestParam(defaultValue="ALL") String view, @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(tasks.list(user, caseId, keyword, view, page, null, false));
    }

    @GetMapping("/cases")
    public ApiResult<?> cases(@RequestAttribute("authenticatedUserId") long user,
            @RequestParam(required=false) String keyword, @RequestParam(defaultValue="false") boolean mine,
            @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(tasks.cases(user, keyword, mine, page));
    }

    public record Search(Boolean cases, Long caseId, String view, Boolean mine, String keyword, int page,
                         Long memberId, Boolean pendingOnly) {}

    // Keep free-text searches out of the portal's HTTP access logs.
    @PostMapping("/search")
    public ApiResult<?> search(@RequestAttribute("authenticatedUserId") long user, @RequestBody Search query) {
        if (Boolean.TRUE.equals(query.cases()))
            return ApiResult.success(tasks.cases(user, query.keyword(), Boolean.TRUE.equals(query.mine()), query.page()));
        String view = query.view() == null ? "ALL" : query.view();
        return ApiResult.success(tasks.list(user, query.caseId(), query.keyword(), view, query.page(),
                query.memberId(), Boolean.TRUE.equals(query.pendingOnly())));
    }

    @GetMapping("/cases/{caseId}/progress")
    public ApiResult<?> progress(@RequestAttribute("authenticatedUserId") long user, @PathVariable long caseId,
            @RequestParam(defaultValue="false") boolean titles) {
        return ApiResult.success(tasks.progress(user, caseId, titles));
    }

    @GetMapping("/cases/{caseId}/history")
    public ApiResult<?> events(@RequestAttribute("authenticatedUserId") long user, @PathVariable long caseId,
            @RequestParam(required=false) Long before) {
        return ApiResult.success(tasks.history(user, null, caseId, before));
    }

    @PostMapping
    public ApiResult<?> assign(@RequestAttribute("authenticatedUserId") long user, @RequestBody TaskBoard.Assignment a) {
        return ApiResult.success(tasks.assign(user, a));
    }

    @GetMapping("/members")
    public ApiResult<?> members(@RequestAttribute("authenticatedUserId") long user,
            @RequestParam(defaultValue="false") boolean incoming, @RequestParam(defaultValue="ALL") String state,
            @RequestParam(defaultValue="1") int page, @RequestParam(required=false) Long focus) {
        return ApiResult.success(team.list(user, incoming, state, page, focus));
    }

    @GetMapping("/roster")
    public ApiResult<?> roster(@RequestAttribute("authenticatedUserId") long user) {
        return ApiResult.success(team.roster(user));
    }

    @PostMapping("/members")
    public ApiResult<?> invite(@RequestAttribute("authenticatedUserId") long user,
            @RequestBody BoardTeam.Invitation request) {
        return ApiResult.success(team.invite(user, request));
    }

    @PostMapping("/members/{id}")
    public ApiResult<?> decide(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestBody BoardTeam.Decision decision) {
        team.decide(user, id, decision);
        return ApiResult.success();
    }

    @PostMapping("/batch")
    public ApiResult<?> batch(@RequestAttribute("authenticatedUserId") long user, @RequestBody BoardBatch.Request request) {
        return ApiResult.success(batches.assign(user, request));
    }

    @GetMapping("/{id}")
    public ApiResult<?> detail(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(tasks.detail(user, id));
    }

    @GetMapping("/{id}/history")
    public ApiResult<?> history(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestParam(required=false) Long before) {
        return ApiResult.success(tasks.history(user, id, null, before));
    }

    @PostMapping("/{id}")
    public ApiResult<?> change(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestBody TaskBoard.Change change) {
        tasks.change(user, id, change);
        return ApiResult.success();
    }

    public record HandoverQuery(Long sourceId, Long caseId, String keyword, String duty, String operation,
                                Boolean attention, Integer page) {
        int number() { return page == null ? 1 : page; }
    }

    // Names, owner labels and task titles should not end up in URLs or access logs.
    @PostMapping("/handover/people")
    public ApiResult<?> people(@RequestAttribute("authenticatedUserId") long user,
            @RequestBody HandoverQuery q) {
        return ApiResult.success(handoverReport.people(user, q.caseId(), q.keyword(),
                Boolean.TRUE.equals(q.attention()), q.number()));
    }

    @PostMapping("/handover/tasks")
    public ApiResult<?> access(@RequestAttribute("authenticatedUserId") long user,
            @RequestBody HandoverQuery q) {
        return ApiResult.success(handoverReport.tasks(user, q.sourceId() == null ? 0 : q.sourceId(),
                q.caseId(), q.keyword(), q.duty() == null ? "ALL" : q.duty(),
                q.operation() == null ? "ALL" : q.operation(), q.number()));
    }

    @GetMapping("/handover/receipts")
    public ApiResult<?> receipts(@RequestAttribute("authenticatedUserId") long user,
            @RequestParam(required=false) Long sourceId, @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(handoverReport.history(user, sourceId, page));
    }

    @GetMapping("/handover/receipts/{id}")
    public ApiResult<?> receipt(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(handoverReport.receipt(user, id, false));
    }

    @PostMapping("/handover")
    public ApiResult<?> handover(@RequestAttribute("authenticatedUserId") long user,
            @RequestBody BoardHandover.Request request) {
        return ApiResult.success(handover.apply(user, request));
    }

    @GetMapping("/workload")
    public ApiResult<?> workload(@RequestAttribute("authenticatedUserId") long user,
            @RequestParam(required=false) Long caseId, @RequestParam(required=false) String from,
            @RequestParam(required=false) String to, @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(workload.report(user, caseId, from, to, page));
    }

    @GetMapping("/{id}/effort")
    public ApiResult<?> effort(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(effort.list(user, id, page));
    }

    @PostMapping("/{id}/effort")
    public ApiResult<?> logTime(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestBody BoardEffort.Log request) {
        return ApiResult.success(effort.add(user, id, request));
    }

    @DeleteMapping("/{id}/effort/{entry}")
    public ApiResult<?> withdrawTime(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @PathVariable long entry, @RequestParam int revision) {
        effort.withdraw(user, id, entry, revision);
        return ApiResult.success();
    }

    @GetMapping("/{id}/review-draft")
    public ApiResult<?> draft(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id) {
        return ApiResult.success(reviews.draft(user, id));
    }

    @PostMapping("/{id}/review-draft")
    public ApiResult<?> editDraft(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestBody BoardReviews.Edit edit) {
        reviews.editDraft(user, id, edit);
        return ApiResult.success();
    }

    @GetMapping("/{id}/issues")
    public ApiResult<?> issues(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestParam(defaultValue="false") boolean resolved, @RequestParam(defaultValue="1") int page) {
        return ApiResult.success(reviews.list(user, id, resolved, page));
    }

    @PostMapping("/{id}/issues/{issueId}")
    public ApiResult<?> decideIssue(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @PathVariable long issueId, @RequestBody BoardReviews.Decision decision) {
        reviews.decide(user, id, issueId, decision);
        return ApiResult.success();
    }

    @PostMapping("/{id}/materials")
    public ApiResult<?> share(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @RequestBody TaskMaterials.Upload upload) {
        return ApiResult.success(materials.add(user, id, upload));
    }

    @PostMapping("/{id}/materials/{mid}/read")
    public ApiResult<?> read(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @PathVariable long mid) {
        return ApiResult.success(java.util.Map.of("body", materials.read(user, id, mid)));
    }

    @PostMapping("/{id}/materials/{mid}")
    public ApiResult<?> permit(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @PathVariable long mid, @RequestBody TaskMaterials.Permission p) {
        materials.permit(user, id, mid, p);
        return ApiResult.success();
    }

    @DeleteMapping("/{id}/materials/{mid}")
    public ApiResult<?> remove(@RequestAttribute("authenticatedUserId") long user, @PathVariable long id,
            @PathVariable long mid, @RequestParam int revision) {
        materials.remove(user, id, mid, revision);
        return ApiResult.success();
    }
}
