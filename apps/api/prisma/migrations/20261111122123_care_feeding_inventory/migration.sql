-- CreateEnum
CREATE TYPE "FeedingIntake" AS ENUM ('ALL', 'PARTIAL', 'NONE');

-- CreateEnum
CREATE TYPE "DoseStatus" AS ENUM ('GIVEN', 'SKIPPED');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InventoryArea" AS ENUM ('VET', 'DINING');

-- AlterTable
ALTER TABLE "Dog" ADD COLUMN     "foodItemId" UUID,
ADD COLUMN     "mealShifts" "MealShift"[] DEFAULT ARRAY['MORNING', 'EVENING']::"MealShift"[],
ADD COLUMN     "rationGrams" INTEGER;

-- AlterTable
ALTER TABLE "FeedingRecord" ADD COLUMN     "grams" INTEGER,
ADD COLUMN     "intake" "FeedingIntake",
ADD COLUMN     "intakeAt" TIMESTAMPTZ(3),
ADD COLUMN     "intakeById" UUID;

-- AlterTable
ALTER TABLE "Incident" ADD COLUMN     "needsVet" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vetOutcome" TEXT,
ADD COLUMN     "vetReviewedAt" TIMESTAMPTZ(3),
ADD COLUMN     "vetReviewedById" UUID;

-- CreateTable
CREATE TABLE "MedicationPlan" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "medication" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "times" TEXT[],
    "withFood" BOOLEAN NOT NULL DEFAULT false,
    "instructions" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "itemId" UUID,
    "doseAmount" DECIMAL(10,3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stoppedAt" TIMESTAMPTZ(3),
    "stoppedById" UUID,

    CONSTRAINT "MedicationPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MedicationDose" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "slot" TEXT NOT NULL,
    "status" "DoseStatus" NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" UUID NOT NULL,
    "note" TEXT,

    CONSTRAINT "MedicationDose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetFollowUp" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "incidentId" UUID,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "dueDate" DATE NOT NULL,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'OPEN',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneById" UUID,
    "doneAt" TIMESTAMPTZ(3),
    "outcome" TEXT,

    CONSTRAINT "VetFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "area" "InventoryArea" NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "unit" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "minQuantity" DECIMAL(12,3),
    "expiresAt" DATE,
    "place" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryMovement" (
    "id" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "delta" DECIMAL(12,3) NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "refId" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MedicationPlan_centerId_active_idx" ON "MedicationPlan"("centerId", "active");

-- CreateIndex
CREATE INDEX "MedicationPlan_dogId_idx" ON "MedicationPlan"("dogId");

-- CreateIndex
CREATE INDEX "MedicationDose_centerId_day_idx" ON "MedicationDose"("centerId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "MedicationDose_planId_day_slot_key" ON "MedicationDose"("planId", "day", "slot");

-- CreateIndex
CREATE INDEX "VetFollowUp_centerId_status_idx" ON "VetFollowUp"("centerId", "status");

-- CreateIndex
CREATE INDEX "VetFollowUp_dogId_idx" ON "VetFollowUp"("dogId");

-- CreateIndex
CREATE INDEX "InventoryItem_centerId_area_active_idx" ON "InventoryItem"("centerId", "area", "active");

-- CreateIndex
CREATE INDEX "InventoryMovement_itemId_createdAt_idx" ON "InventoryMovement"("itemId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryMovement_refId_idx" ON "InventoryMovement"("refId");

-- AddForeignKey
ALTER TABLE "Dog" ADD CONSTRAINT "Dog_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicationPlan" ADD CONSTRAINT "MedicationPlan_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicationPlan" ADD CONSTRAINT "MedicationPlan_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicationPlan" ADD CONSTRAINT "MedicationPlan_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicationDose" ADD CONSTRAINT "MedicationDose_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MedicationPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetFollowUp" ADD CONSTRAINT "VetFollowUp_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetFollowUp" ADD CONSTRAINT "VetFollowUp_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetFollowUp" ADD CONSTRAINT "VetFollowUp_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
