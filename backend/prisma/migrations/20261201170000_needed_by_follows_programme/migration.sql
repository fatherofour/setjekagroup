-- Needed-by dates that follow the programme (29 Nov 2026 review, item 17).
ALTER TABLE "OpportunityApproval" ADD COLUMN "milestoneId" TEXT;
ALTER TABLE "ConsentApproval" ADD COLUMN "scheduleActivityId" TEXT;
ALTER TABLE "ConsentApproval" ADD COLUMN "neededBy" TIMESTAMP(3);
