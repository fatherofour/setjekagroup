-- Setjeka's fees per project: a schedule, instalments, invoices and
-- payments received (29 Nov 2026 review, item 6).
ALTER TYPE "CommentEntityType" ADD VALUE 'FEE_INVOICE';
CREATE TYPE "FeeFrequency" AS ENUM ('MONTHLY', 'QUARTERLY', 'ONCE');
CREATE TYPE "FeeInvoiceStatus" AS ENUM ('ISSUED', 'PAID', 'CANCELLED');

CREATE TABLE "FeeSchedule" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "frequency" "FeeFrequency" NOT NULL DEFAULT 'MONTHLY',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "vatPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FeeSchedule_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FeeSchedule_projectId_key" ON "FeeSchedule"("projectId");

CREATE TABLE "FeeInstalment" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "description" TEXT NOT NULL,
    "fromSchedule" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FeeInstalment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FeeInstalment_projectId_idx" ON "FeeInstalment"("projectId");

CREATE TABLE "FeeInvoice" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "externalNumber" TEXT,
    "instalmentId" TEXT,
    "invoiceDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3),
    "description" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "vatPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vat" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "FeeInvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "storedName" TEXT,
    "originalFilename" TEXT,
    "mimeType" TEXT,
    "paidAt" TIMESTAMP(3),
    "paidAmount" DOUBLE PRECISION,
    "paymentReference" TEXT,
    "paymentRecordedById" TEXT,
    "cancelledReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FeeInvoice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FeeInvoice_number_key" ON "FeeInvoice"("number");
CREATE UNIQUE INDEX "FeeInvoice_instalmentId_key" ON "FeeInvoice"("instalmentId");
CREATE INDEX "FeeInvoice_projectId_idx" ON "FeeInvoice"("projectId");
