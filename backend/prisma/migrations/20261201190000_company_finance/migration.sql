-- Company finance (1 Dec 2026): Finance is Setjeka Group's own money, apart
-- from a project's Commercial. An invoice may now be to anyone, not only a
-- project's client, and the company's expenses are recorded.
ALTER TABLE "FeeInvoice" ALTER COLUMN "projectId" DROP NOT NULL;
ALTER TABLE "FeeInvoice" ADD COLUMN "billTo" TEXT;
ALTER TABLE "FeeInvoice" ADD COLUMN "billToAddress" TEXT;
ALTER TABLE "FeeInvoice" ADD COLUMN "billToEmail" TEXT;

ALTER TYPE "CommentEntityType" ADD VALUE IF NOT EXISTS 'COMPANY_EXPENSE';

CREATE TABLE "CompanyExpense" (
    "id" TEXT NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "payee" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "vatPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vat" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "projectId" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentMethod" TEXT,
    "reference" TEXT,
    "storedName" TEXT,
    "originalFilename" TEXT,
    "mimeType" TEXT,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CompanyExpense_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CompanyExpense_expenseDate_idx" ON "CompanyExpense"("expenseDate");
CREATE INDEX "CompanyExpense_projectId_idx" ON "CompanyExpense"("projectId");
