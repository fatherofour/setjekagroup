-- BIM take-off measured to a standard (28 Nov 2026).
ALTER TYPE "TakeoffBasis" ADD VALUE 'WEIGHT';

ALTER TABLE "Estimate" ADD COLUMN "measurementStandard" TEXT NOT NULL DEFAULT 'ASAQS';
ALTER TABLE "Estimate" ADD COLUMN "measurementRules" JSONB;
-- Nigerian estimates measure to NIQS.
UPDATE "Estimate" e SET "measurementStandard" = 'NIQS' FROM "CostRegion" r WHERE r."id" = e."regionId" AND r."currency" = 'NGN';

ALTER TABLE "ModelTakeoff" ADD COLUMN "rawFile" TEXT;
ALTER TABLE "ModelTakeoff" ADD COLUMN "standard" TEXT;
ALTER TABLE "ModelTakeoff" ADD COLUMN "meta" JSONB;

ALTER TABLE "WorkItem" ADD COLUMN "takeoffClasses" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "WorkItem" ADD COLUMN "takeoffDerived" TEXT;
ALTER TABLE "WorkItem" ADD COLUMN "minThicknessMm" INTEGER;
ALTER TABLE "WorkItem" ADD COLUMN "maxThicknessMm" INTEGER;
ALTER TABLE "WorkItem" ADD COLUMN "tradeSection" TEXT;

CREATE TABLE "TakeoffMapping" (
    "id" TEXT NOT NULL,
    "matchKey" TEXT NOT NULL,
    "workItemId" TEXT NOT NULL,
    "basis" "TakeoffBasis" NOT NULL,
    "factor" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "uses" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TakeoffMapping_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TakeoffMapping_matchKey_workItemId_key" ON "TakeoffMapping"("matchKey", "workItemId");
CREATE INDEX "TakeoffMapping_matchKey_idx" ON "TakeoffMapping"("matchKey");
ALTER TABLE "TakeoffMapping" ADD CONSTRAINT "TakeoffMapping_workItemId_fkey" FOREIGN KEY ("workItemId") REFERENCES "WorkItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
