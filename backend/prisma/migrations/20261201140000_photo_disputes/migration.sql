-- Setjeka disputes an outside party's site photo, with its own photos as
-- evidence (29 Nov 2026 review, item 11).
ALTER TYPE "NotificationType" ADD VALUE 'PHOTO_DISPUTED';
CREATE TYPE "PhotoDisputeStatus" AS ENUM ('OPEN', 'RESOLVED');
CREATE TABLE "PhotoDispute" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "photoId" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "evidencePhotoIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "PhotoDisputeStatus" NOT NULL DEFAULT 'OPEN',
    "raisedById" TEXT NOT NULL,
    "raisedByName" TEXT NOT NULL,
    "resolution" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "resolvedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PhotoDispute_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PhotoDispute_projectId_idx" ON "PhotoDispute"("projectId");
CREATE INDEX "PhotoDispute_photoId_idx" ON "PhotoDispute"("photoId");
