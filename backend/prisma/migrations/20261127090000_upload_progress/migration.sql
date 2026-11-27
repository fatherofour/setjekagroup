-- Upload progress (27 Nov): how far a model's reading has got, and how long
-- converter take-offs take, for the upload buttons' progress bars.
ALTER TABLE "BimProcessing" ADD COLUMN "progress" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "BimProcessing" ADD COLUMN "phase" TEXT;
ALTER TABLE "ModelTakeoff" ADD COLUMN "fileSize" INTEGER;
ALTER TABLE "ModelTakeoff" ADD COLUMN "durationMs" INTEGER;
