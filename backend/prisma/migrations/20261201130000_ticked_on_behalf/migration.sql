-- A tick made on another role's behalf, e.g. the PM for the QS (29 Nov
-- 2026 review, item 10).
ALTER TABLE "ResponsibilityCheck" ADD COLUMN "onBehalfOf" TEXT;
