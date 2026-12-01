-- Stage checklist items: required or nice to have, set by Setjeka
-- (29 Nov 2026 review, item 15).
CREATE TABLE "ChecklistItemSetting" (
    "id" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "roleKey" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedByName" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ChecklistItemSetting_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ChecklistItemSetting_stage_roleKey_code_key" ON "ChecklistItemSetting"("stage", "roleKey", "code");
