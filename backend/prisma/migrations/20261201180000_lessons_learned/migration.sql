-- Lessons learned at every stage (29 Nov 2026 review, item 20).
ALTER TYPE "CommentEntityType" ADD VALUE 'LESSON_LEARNED';
CREATE TABLE "LessonLearned" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "stage" "ProjectStage" NOT NULL,
    "title" TEXT NOT NULL,
    "whatHappened" TEXT NOT NULL,
    "impact" TEXT,
    "nextTime" TEXT NOT NULL,
    "category" TEXT,
    "recordedById" TEXT NOT NULL,
    "recordedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LessonLearned_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LessonLearned_projectId_idx" ON "LessonLearned"("projectId");
