-- Client decisions are locked once made; Setjeka can reopen one with a
-- reason (29 Nov 2026 review, item 8).
ALTER TYPE "NotificationType" ADD VALUE 'APPROVAL_REOPENED';

CREATE TABLE "ApprovalReopening" (
    "id" TEXT NOT NULL,
    "projectId" TEXT,
    "opportunityId" TEXT,
    "subject" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "previousOutcome" TEXT,
    "approvalRecordId" TEXT,
    "reason" TEXT NOT NULL,
    "reopenedById" TEXT NOT NULL,
    "reopenedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApprovalReopening_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ApprovalReopening_subject_subjectId_idx" ON "ApprovalReopening"("subject", "subjectId");
CREATE INDEX "ApprovalReopening_projectId_idx" ON "ApprovalReopening"("projectId");
CREATE INDEX "ApprovalReopening_opportunityId_idx" ON "ApprovalReopening"("opportunityId");
