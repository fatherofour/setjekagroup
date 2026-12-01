-- A refurbishment / revamp business case (29 Nov 2026 review, item 19).
ALTER TABLE "ViabilityScenario" ADD COLUMN "refurbishment" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ViabilityScenario" ADD COLUMN "existingBuildingValue" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "ViabilityScenario" ADD COLUMN "stripOutCost" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "ViabilityScenario" ADD COLUMN "incomeLostDuringWorks" DOUBLE PRECISION NOT NULL DEFAULT 0;
