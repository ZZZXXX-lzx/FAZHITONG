package com.fazhitong.user.service;

import com.fazhitong.common.exception.BusinessException;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;

import static com.fazhitong.user.service.BoardHandover.*;
import static org.junit.jupiter.api.Assertions.*;

class BoardHandoverTest {
    private static BoardTask task(String stage, boolean open) {
        return new BoardTask(9, 1, 2, 3L, stage, open, null, 4);
    }

    private static BoardTeam.Entry member(String role) {
        return new BoardTeam.Entry(10, 1, 4, role, "ACTIVE", 3);
    }

    private static Request request(List<Line> items) {
        return new Request(UUID.randomUUID().toString(), 2, "TRANSFER", 4L, "移交核对", true, items);
    }

    @Test
    void validateEverySelectedRevisionAndLimitTheBatch() {
        var items = IntStream.rangeClosed(1,31).mapToObj(i -> new Line(i,1)).toList();
        assertDoesNotThrow(() -> validate(1, request(items.subList(0,30))));
        assertThrows(BusinessException.class, () -> validate(1, request(items)));
        assertThrows(BusinessException.class, () -> validate(1, request(List.of(new Line(1,1), new Line(1,2)))));
        assertThrows(BusinessException.class, () -> validate(1, request(List.of(new Line(1,0)))));
        assertThrows(BusinessException.class, () -> validate(2, request(List.of(new Line(1,1)))));
    }

    @Test
    void transferRequiresAnEligibleMemberOfThisOwnerAndADistinctRole() {
        var task = task("REVIEW", true);
        for (var wrong : List.of(member("REVIEWER"), new BoardTeam.Entry(5,1,4,"BOTH","INVITED",2),
                new BoardTeam.Entry(5,6,4,"BOTH","ACTIVE",2), new BoardTeam.Entry(5,1,5,"BOTH","ACTIVE",2)))
            assertThrows(BusinessException.class, () -> plan(task, 2, "TRANSFER", 4L, wrong, false));
        var reviewer = new BoardTeam.Entry(5,1,3,"BOTH","ACTIVE",2);
        assertThrows(BusinessException.class, () -> plan(task, 2, "TRANSFER", 3L, reviewer, false));
        assertThrows(BusinessException.class, () -> plan(task, 9, "TRANSFER", 4L, member("BOTH"), false));
    }

    @Test
    void replacingAnActiveHandlerRequiresFreshAcceptanceWithoutRemovingReviewer() {
        var planned = plan(task("REVIEW", true), 2, "TRANSFER", 4L, member("HANDLER"), true);
        assertEquals(new Plan("HANDLER",4L,3L,"OFFERED",true,false), planned);
        var offered = new BoardTask(9,1,4,3L,"OFFERED",true,null,5);
        assertFalse(offered.participating(4));
        assertTrue(offered.participating(3));
        assertEquals(Set.of(1L,4L), offered.dueRecipients());
        assertThrows(BusinessException.class, () -> offered.next(3,"APPROVE"));
    }

    @Test
    void ownerTakingOverCanAddressPendingIssuesWithoutAcceptingTheirOwnInvite() {
        var task = task("RETURNED", true);
        assertEquals("RETURNED", plan(task,2,"TRANSFER",1L,null,true).stage());
        assertEquals("ACTIVE", plan(task,2,"TRANSFER",1L,null,false).stage());
        var reviewingOwner = new BoardTask(9,1,2,1L,"REVIEW",true,null,5);
        assertThrows(BusinessException.class, () -> plan(reviewingOwner,2,"TRANSFER",1L,null,false));
    }

    @Test
    void newReviewerOnlyGetsAccessOnSubmission() {
        var both = member("BOTH");
        for (var stage : List.of("OFFERED","RETURNED","ACTIVE","REVIEW")) {
            var p = plan(task(stage,true),3,"TRANSFER",4L,both,false);
            assertEquals(stage, p.stage());
            assertEquals("REVIEW".equals(stage), p.reviewOpen());
            assertEquals(4L, p.reviewer());
            assertEquals(2, p.handler());
        }
    }

    @Test
    void closingOnePersonsAccessDoesNotCloseTheOtherPersonsAccess() {
        var done = new BoardTask(9,1,2,3L,"DONE",true,null,5,true,false);
        assertFalse(done.participating(2));
        assertTrue(done.canRead(3,"REVIEWER"));
        assertEquals(Set.of(1L,3L), done.recipients());
        assertThrows(BusinessException.class, () -> done.next(1,"REOPEN"));
        assertThrows(BusinessException.class, () -> TaskMaterials.audience(done,"BOTH"));
        assertThrows(BusinessException.class, () -> TaskMaterials.audience(done,"HANDLER"));
        assertThrows(BusinessException.class, () -> plan(done,2,"SEAL",null,null,false));
        assertTrue(plan(done,3,"SEAL",null,null,false).seal());
        assertEquals("REVIEWER", TaskMaterials.audience(done,"REVIEWER"));
        assertEquals("OWNER", remainingAudience(done,"REVIEWER"));
    }

    @Test
    void onlyCompletedTasksCanBeSealedAndOnlyUnfinishedTasksCanBeTransferred() {
        assertThrows(BusinessException.class, () -> plan(task("ACTIVE",false),2,"SEAL",null,null,false));
        assertThrows(BusinessException.class, () -> plan(task("DONE",true),2,"TRANSFER",1L,null,false));
        for (var stage : List.of("CANCELLED","DECLINED"))
            assertThrows(BusinessException.class, () -> plan(task(stage,false),2,"FILES",null,null,false));
        assertFalse(plan(task("DONE",true),2,"FILES",null,null,false).seal());
    }

    @Test
    void materialRecallRetainsOnlyTheUnchangedRole() {
        var task = task("ACTIVE",false);
        assertEquals("REVIEWER", remainingAudience(task,"HANDLER"));
        assertEquals("HANDLER", remainingAudience(task,"REVIEWER"));
        assertEquals("OWNER", remainingAudience(new BoardTask(9,1,2,null,"ACTIVE",false,null,4),"HANDLER"));
        assertEquals("OWNER", remainingAudience(new BoardTask(9,1,1,3L,"ACTIVE",false,null,4),"REVIEWER"));
    }
}
