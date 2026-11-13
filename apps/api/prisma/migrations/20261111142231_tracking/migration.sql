-- CreateEnum
CREATE TYPE "TrackingStage" AS ENUM ('TODO', 'IN_PROGRESS', 'WAITING', 'DONE');

-- CreateTable
CREATE TABLE "TrackingTask" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "alertId" UUID NOT NULL,
    "stage" "TrackingStage" NOT NULL DEFAULT 'TODO',
    "position" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "assignedToId" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TrackingTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingNote" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "authorId" UUID,
    "body" TEXT,
    "toStage" "TrackingStage",
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackingNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrackingTask_alertId_key" ON "TrackingTask"("alertId");

-- CreateIndex
CREATE INDEX "TrackingTask_centerId_stage_idx" ON "TrackingTask"("centerId", "stage");

-- CreateIndex
CREATE INDEX "TrackingNote_taskId_createdAt_idx" ON "TrackingNote"("taskId", "createdAt");

-- AddForeignKey
ALTER TABLE "TrackingTask" ADD CONSTRAINT "TrackingTask_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingTask" ADD CONSTRAINT "TrackingTask_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "Alert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingNote" ADD CONSTRAINT "TrackingNote_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "TrackingTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
