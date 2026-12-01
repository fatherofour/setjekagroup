-- The client approves the concept design before design proceeds (29 Nov
-- 2026 review, item 18).
ALTER TYPE "ApprovalSubject" ADD VALUE 'CONCEPT_APPROVAL';
CREATE TYPE "ConceptApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN');
CREATE TABLE "ConceptApproval" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "requestComment" TEXT,
    "documentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ConceptApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "outcome" "ApprovalOutcome",
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionComment" TEXT,
    "approvalRecordId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConceptApproval_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ConceptApproval_projectId_idx" ON "ConceptApproval"("projectId");
ALTER TABLE "ConceptApproval" ADD CONSTRAINT "ConceptApproval_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConceptApproval" ADD CONSTRAINT "ConceptApproval_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
