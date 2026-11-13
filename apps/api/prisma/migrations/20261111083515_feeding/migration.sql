-- CreateEnum
CREATE TYPE "MealShift" AS ENUM ('MORNING', 'MIDDAY', 'EVENING');

-- AlterTable
ALTER TABLE "Dog" ADD COLUMN     "dietNote" TEXT;

-- CreateTable
CREATE TABLE "FeedingRecord" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "shift" "MealShift" NOT NULL,
    "servedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "servedById" UUID NOT NULL,
    "specialDiet" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "source" "ActionSource" NOT NULL DEFAULT 'WEB',

    CONSTRAINT "FeedingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeedingRecord_centerId_day_idx" ON "FeedingRecord"("centerId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "FeedingRecord_dogId_day_shift_key" ON "FeedingRecord"("dogId", "day", "shift");

-- AddForeignKey
ALTER TABLE "FeedingRecord" ADD CONSTRAINT "FeedingRecord_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedingRecord" ADD CONSTRAINT "FeedingRecord_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
