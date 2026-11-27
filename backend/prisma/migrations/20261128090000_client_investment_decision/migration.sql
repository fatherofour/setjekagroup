-- The client makes the investment decision on an opportunity (28 Nov 2026):
-- a signed record before there is a project, and the outcome on the decision.
ALTER TYPE "ApprovalSubject" ADD VALUE 'INVESTMENT_DECISION';

ALTER TABLE "ApprovalRecord" ALTER COLUMN "projectId" DROP NOT NULL;
ALTER TABLE "ApprovalRecord" ADD COLUMN "opportunityId" TEXT;
ALTER TABLE "ApprovalRecord" ADD CONSTRAINT "ApprovalRecord_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "ApprovalRecord_opportunityId_idx" ON "ApprovalRecord"("opportunityId");

ALTER TABLE "InvestmentDecision" ADD COLUMN "outcome" "ApprovalOutcome";
ALTER TABLE "InvestmentDecision" ADD COLUMN "approvalRecordId" TEXT;
