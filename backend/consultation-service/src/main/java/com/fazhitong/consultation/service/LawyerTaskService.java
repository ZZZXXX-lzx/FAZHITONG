package com.fazhitong.consultation.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fazhitong.common.dto.PageParam;
import com.fazhitong.common.dto.PageResult;
import com.fazhitong.common.exception.BusinessException;
import com.fazhitong.consultation.dto.TaskInput;
import com.fazhitong.consultation.dto.TaskChecklist;
import com.fazhitong.consultation.entity.LawyerCase;
import com.fazhitong.consultation.entity.LawyerTask;
import com.fazhitong.consultation.mapper.LawyerCaseMapper;
import com.fazhitong.consultation.mapper.LawyerTaskMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class LawyerTaskService {
    private final LawyerTaskMapper tasks;
    private final LawyerCaseMapper cases;
    private final CaseWorkspaceService workspace;

    public PageResult<LawyerTask> list(Long owner, boolean done, Long caseId, PageParam params) {
        Page<LawyerTask> page = tasks.list(new Page<>(params.getPage(), params.getSize()), owner, done, caseId);
        return PageResult.of(page.getRecords(), page.getTotal(), params.getPage(), params.getSize());
    }

    private void checkCase(Long owner, Long caseId, boolean exclusive) {
        if (caseId != null && cases.selectOne(new LambdaQueryWrapper<LawyerCase>()
                .select(LawyerCase::getId).eq(LawyerCase::getId, caseId)
                .eq(LawyerCase::getLawyerId, owner).last(exclusive ? "FOR UPDATE" : "FOR SHARE")) == null) {
            throw new BusinessException(404, "关联案件不存在，请重新选择");
        }
    }

    @Transactional
    public Long create(Long owner, TaskInput input) {
        checkCase(owner, input.caseId(), false);
        return insert(owner, input);
    }

    public record Applied(int created, int skipped) {}

    @Transactional
    public Applied apply(Long owner, Long caseId, TaskChecklist checklist) {
        // Serialize concurrent imports before reading the current pending tasks for this case.
        checkCase(owner, caseId, true);
        var titles = checklist.items().stream().map(item -> item.title().strip()).distinct().toList();
        var pending = tasks.selectList(new LambdaQueryWrapper<LawyerTask>()
                .select(LawyerTask::getTitle).eq(LawyerTask::getLawyerId, owner)
                .eq(LawyerTask::getCaseId, caseId).eq(LawyerTask::getDone, false)
                .in(LawyerTask::getTitle, titles))
                .stream().map(LawyerTask::getTitle).collect(Collectors.toSet());
        int created = 0;
        for (var item : checklist.items()) {
            String title = item.title().strip();
            if (!pending.add(title)) continue;
            insert(owner, new TaskInput(title, caseId, item.dueDate()));
            created++;
        }
        return new Applied(created, checklist.items().size() - created);
    }

    private void validateDate(TaskInput input) {
        if (input.dueDate() != null && (input.dueDate().getYear() < 1000 || input.dueDate().getYear() > 9999)) {
            throw new BusinessException(400, "待办日期超出有效范围");
        }
    }

    private Long insert(Long owner, TaskInput input) {
        validateDate(input);
        LawyerTask task = new LawyerTask();
        task.setLawyerId(owner);
        task.setTitle(input.title().strip());
        task.setCaseId(input.caseId());
        task.setDueDate(input.dueDate());
        tasks.insert(task);
        record(owner, input.caseId(), task.getId(), "添加");
        return task.getId();
    }

    private LambdaUpdateWrapper<LawyerTask> update(Long owner, Long id, int revision) {
        return new LambdaUpdateWrapper<LawyerTask>()
                .eq(LawyerTask::getLawyerId, owner).eq(LawyerTask::getId, id)
                .eq(LawyerTask::getRevision, revision).setSql("revision = revision + 1");
    }

    private void record(Long owner, Long caseId, Long id, String action) {
        // Keep the timeline useful without copying sensitive task text after deletion.
        if (caseId != null) workspace.record(owner, caseId, "TASK", action + "待办 #" + id);
    }

    private Long previousCase(Long owner, Long id, int revision) {
        var task = tasks.selectOne(new LambdaQueryWrapper<LawyerTask>()
                .select(LawyerTask::getId, LawyerTask::getCaseId)
                .eq(LawyerTask::getLawyerId, owner).eq(LawyerTask::getId, id)
                .eq(LawyerTask::getRevision, revision));
        if (task == null) throw changed();
        return task.getCaseId();
    }

    private BusinessException changed() {
        return new BusinessException(409, "待办已变更或已删除，请刷新后重试");
    }

    private void checkRows(int rows) {
        if (rows != 1) throw changed();
    }

    @Transactional
    public void edit(Long owner, Long id, int revision, TaskInput input) {
        checkCase(owner, input.caseId(), false);
        validateDate(input);
        Long before = previousCase(owner, id, revision);
        checkRows(tasks.update(null, update(owner, id, revision)
                .set(LawyerTask::getTitle, input.title().strip())
                .set(LawyerTask::getDueDate, input.dueDate())
                .set(LawyerTask::getCaseId, input.caseId())));
        boolean moved = !Objects.equals(before, input.caseId());
        if (moved) record(owner, before, id, "移出");
        record(owner, input.caseId(), id, moved ? "关联" : "修改");
    }

    @Transactional
    public void setDone(Long owner, Long id, int revision, boolean done) {
        Long caseId = previousCase(owner, id, revision);
        checkRows(tasks.update(null, update(owner, id, revision).eq(LawyerTask::getDone, !done)
                .set(LawyerTask::getDone, done)
                .set(LawyerTask::getCompletedAt, done ? LocalDateTime.now() : null)));
        record(owner, caseId, id, done ? "完成" : "重新打开");
    }

    @Transactional
    public void delete(Long owner, Long id, int revision) {
        Long caseId = previousCase(owner, id, revision);
        checkRows(tasks.delete(new LambdaQueryWrapper<LawyerTask>()
                .eq(LawyerTask::getLawyerId, owner).eq(LawyerTask::getId, id)
                .eq(LawyerTask::getRevision, revision)));
        record(owner, caseId, id, "删除");
    }
}
