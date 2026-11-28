-- Setjeka's own charge on an estimate (28 Nov 2026).
ALTER TABLE "Estimate" ADD COLUMN "setjekaFeePct" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Estimate" ADD COLUMN "setjekaFeeAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;
