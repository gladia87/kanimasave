-- Limpieza de boxes y dependencias: intervalo propio por ubicación e histórico de limpiezas.
ALTER TABLE "Location" ADD COLUMN "cleaningIntervalDays" INTEGER;
ALTER TABLE "Location" ADD CONSTRAINT "Location_cleaningIntervalDays_check"
  CHECK ("cleaningIntervalDays" IS NULL OR "cleaningIntervalDays" BETWEEN 1 AND 365);

CREATE TABLE "LocationCleaning" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "cleanedAt" TIMESTAMPTZ(3) NOT NULL,
    "cleanedById" UUID,
    "note" TEXT,
    "source" "ActionSource" NOT NULL DEFAULT 'WEB',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationCleaning_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LocationCleaning_locationId_cleanedAt_idx" ON "LocationCleaning"("locationId", "cleanedAt");
CREATE INDEX "LocationCleaning_centerId_cleanedAt_idx" ON "LocationCleaning"("centerId", "cleanedAt");

ALTER TABLE "LocationCleaning" ADD CONSTRAINT "LocationCleaning_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LocationCleaning" ADD CONSTRAINT "LocationCleaning_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
