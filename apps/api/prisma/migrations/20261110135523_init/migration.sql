-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'COORDINATOR', 'WALKER_CMS', 'VOLUNTEER', 'ETHOLOGY', 'VET');

-- CreateEnum
CREATE TYPE "DogStatus" AS ENUM ('PRESENT', 'UNAVAILABLE', 'LEFT', 'ADOPTED');

-- CreateEnum
CREATE TYPE "DogSex" AS ENUM ('M', 'F');

-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('BOX', 'VET', 'DINING', 'YARD', 'OTHER');

-- CreateEnum
CREATE TYPE "WalkStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED', 'CORRECTION_REQUIRED');

-- CreateEnum
CREATE TYPE "Relieved" AS ENUM ('YES', 'NO', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "RestrictionKind" AS ENUM ('ROLE_REQUIRED', 'SPECIFIC_USER', 'AUTHORIZATION_REQUIRED', 'NO_GROUP_WALK');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AlertState" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "AlertKind" AS ENUM ('DAYS_WITHOUT_WALK', 'WALK_TOO_LONG', 'VET_PENDING', 'INCIDENT', 'MANUAL', 'SYNC_CONFLICT');

-- CreateEnum
CREATE TYPE "VetNoticeStatus" AS ENUM ('PENDING', 'ACKNOWLEDGED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED');

-- CreateEnum
CREATE TYPE "RegistrationState" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SyncOpStatus" AS ENUM ('APPLIED', 'DUPLICATE', 'REJECTED', 'CONFLICT');

-- CreateEnum
CREATE TYPE "DeviceStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "ActionSource" AS ENUM ('WEB', 'PWA', 'PWA_OFFLINE', 'SYSTEM');

-- CreateTable
CREATE TABLE "Center" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Madrid',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Center_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "passwordHash" TEXT NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "photoAssetId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "csrfToken" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "deviceId" UUID,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserInvitation" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "email" TEXT,
    "proposedUsername" TEXT,
    "tokenHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegistrationRequest" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "passwordHash" TEXT NOT NULL,
    "centerId" UUID NOT NULL,
    "requestedRole" "Role" NOT NULL DEFAULT 'VOLUNTEER',
    "state" "RegistrationState" NOT NULL DEFAULT 'PENDING',
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegistrationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dog" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "externalCode" TEXT,
    "suriId" TEXT,
    "name" TEXT NOT NULL,
    "breed" TEXT,
    "sex" "DogSex",
    "birthDate" DATE,
    "weightKg" DECIMAL(5,2),
    "status" "DogStatus" NOT NULL DEFAULT 'PRESENT',
    "isGpp" BOOLEAN NOT NULL DEFAULT false,
    "muzzleSize" TEXT,
    "equipment" TEXT,
    "handlingNote" TEXT,
    "healthNote" TEXT,
    "needsEarlyWalk" BOOLEAN NOT NULL DEFAULT false,
    "needsCodeReview" BOOLEAN NOT NULL DEFAULT false,
    "photoAssetId" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Dog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LocationType" NOT NULL,
    "sceneKey" TEXT,
    "position" JSONB,
    "capacity" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DogLocation" (
    "id" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "validFrom" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validTo" TIMESTAMPTZ(3),
    "changedById" UUID,
    "reason" TEXT,

    CONSTRAINT "DogLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DogRestriction" (
    "id" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "kind" "RestrictionKind" NOT NULL,
    "requiredRole" "Role",
    "specificUserId" UUID,
    "startsAt" TIMESTAMPTZ(3),
    "endsAt" TIMESTAMPTZ(3),
    "note" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "DogRestriction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DogWalkPair" (
    "id" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "pairedDogId" UUID NOT NULL,
    "validFrom" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validTo" TIMESTAMPTZ(3),

    CONSTRAINT "DogWalkPair_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DogAuthorization" (
    "id" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "grantedById" UUID NOT NULL,
    "grantedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" UUID,
    "revokeReason" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'WALK',

    CONSTRAINT "DogAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GppLicense" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "licenseRef" TEXT,
    "validFrom" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "verifiedById" UUID NOT NULL,
    "verifiedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GppLicense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalkGroup" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "walkerId" UUID NOT NULL,
    "status" "WalkStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "startedAtClient" TIMESTAMPTZ(3),
    "endedAtClient" TIMESTAMPTZ(3),
    "clientTimezone" TEXT,
    "startSource" "ActionSource" NOT NULL DEFAULT 'WEB',
    "endSource" "ActionSource",
    "deviceId" UUID,
    "correctionReason" TEXT,
    "correctedById" UUID,
    "correctedAt" TIMESTAMPTZ(3),
    "warningsConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WalkGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalkDog" (
    "id" UUID NOT NULL,
    "walkGroupId" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "relieved" "Relieved",
    "outcome" TEXT,
    "notes" TEXT,

    CONSTRAINT "WalkDog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActiveDogWalk" (
    "dogId" UUID NOT NULL,
    "walkGroupId" UUID NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ActiveDogWalk_pkey" PRIMARY KEY ("dogId")
);

-- CreateTable
CREATE TABLE "Incident" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "walkGroupId" UUID,
    "dogId" UUID,
    "type" TEXT NOT NULL,
    "severity" "Severity" NOT NULL DEFAULT 'MEDIUM',
    "description" TEXT NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "reportedById" UUID NOT NULL,
    "assignedToId" UUID,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),
    "resolution" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VetNotice" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "dogId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAfterWalk" BOOLEAN NOT NULL DEFAULT true,
    "status" "VetNoticeStatus" NOT NULL DEFAULT 'PENDING',
    "fulfilledById" UUID,
    "fulfilledAt" TIMESTAMPTZ(3),
    "note" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VetNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "kind" "AlertKind" NOT NULL,
    "severity" "Severity" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "dogId" UUID,
    "sceneKey" TEXT,
    "dedupeKey" TEXT,
    "state" "AlertState" NOT NULL DEFAULT 'OPEN',
    "assignedToId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(3),
    "resolvedById" UUID,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "centerId" UUID,
    "ownerType" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "bucket" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "thumbKey" TEXT,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "checksum" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "centerId" UUID,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "result" TEXT NOT NULL DEFAULT 'OK',
    "reason" TEXT,
    "deviceId" TEXT,
    "requestId" TEXT,
    "ip" TEXT,
    "timestamp" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Device" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "kiosk" BOOLEAN NOT NULL DEFAULT true,
    "status" "DeviceStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastSeenAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncOperation" (
    "id" UUID NOT NULL,
    "centerId" UUID NOT NULL,
    "deviceId" UUID,
    "actorId" UUID NOT NULL,
    "opType" TEXT NOT NULL,
    "entityId" TEXT,
    "clientCreatedAt" TIMESTAMPTZ(3),
    "serverReceivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestHash" TEXT NOT NULL,
    "status" "SyncOpStatus" NOT NULL,
    "result" JSONB NOT NULL,

    CONSTRAINT "SyncOperation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Center_slug_key" ON "Center"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Membership_centerId_idx" ON "Membership"("centerId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_userId_centerId_role_key" ON "Membership"("userId", "centerId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "UserInvitation_tokenHash_key" ON "UserInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "RegistrationRequest_centerId_state_idx" ON "RegistrationRequest"("centerId", "state");

-- CreateIndex
CREATE INDEX "Dog_centerId_status_idx" ON "Dog"("centerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Location_centerId_code_key" ON "Location"("centerId", "code");

-- CreateIndex
CREATE INDEX "DogLocation_dogId_idx" ON "DogLocation"("dogId");

-- CreateIndex
CREATE INDEX "DogLocation_locationId_idx" ON "DogLocation"("locationId");

-- CreateIndex
CREATE INDEX "DogRestriction_dogId_idx" ON "DogRestriction"("dogId");

-- CreateIndex
CREATE INDEX "DogWalkPair_dogId_idx" ON "DogWalkPair"("dogId");

-- CreateIndex
CREATE INDEX "DogWalkPair_pairedDogId_idx" ON "DogWalkPair"("pairedDogId");

-- CreateIndex
CREATE INDEX "DogAuthorization_dogId_idx" ON "DogAuthorization"("dogId");

-- CreateIndex
CREATE INDEX "DogAuthorization_userId_idx" ON "DogAuthorization"("userId");

-- CreateIndex
CREATE INDEX "GppLicense_userId_idx" ON "GppLicense"("userId");

-- CreateIndex
CREATE INDEX "WalkGroup_centerId_status_idx" ON "WalkGroup"("centerId", "status");

-- CreateIndex
CREATE INDEX "WalkGroup_centerId_endedAt_idx" ON "WalkGroup"("centerId", "endedAt");

-- CreateIndex
CREATE INDEX "WalkGroup_walkerId_idx" ON "WalkGroup"("walkerId");

-- CreateIndex
CREATE INDEX "WalkDog_dogId_idx" ON "WalkDog"("dogId");

-- CreateIndex
CREATE UNIQUE INDEX "WalkDog_walkGroupId_dogId_key" ON "WalkDog"("walkGroupId", "dogId");

-- CreateIndex
CREATE INDEX "ActiveDogWalk_walkGroupId_idx" ON "ActiveDogWalk"("walkGroupId");

-- CreateIndex
CREATE INDEX "Incident_centerId_status_idx" ON "Incident"("centerId", "status");

-- CreateIndex
CREATE INDEX "VetNotice_centerId_status_idx" ON "VetNotice"("centerId", "status");

-- CreateIndex
CREATE INDEX "VetNotice_dogId_idx" ON "VetNotice"("dogId");

-- CreateIndex
CREATE INDEX "Alert_centerId_state_idx" ON "Alert"("centerId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_objectKey_key" ON "MediaAsset"("objectKey");

-- CreateIndex
CREATE INDEX "MediaAsset_ownerType_ownerId_idx" ON "MediaAsset"("ownerType", "ownerId");

-- CreateIndex
CREATE INDEX "AuditLog_centerId_timestamp_idx" ON "AuditLog"("centerId", "timestamp");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "SyncOperation_centerId_serverReceivedAt_idx" ON "SyncOperation"("centerId", "serverReceivedAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserInvitation" ADD CONSTRAINT "UserInvitation_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegistrationRequest" ADD CONSTRAINT "RegistrationRequest_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dog" ADD CONSTRAINT "Dog_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogLocation" ADD CONSTRAINT "DogLocation_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogLocation" ADD CONSTRAINT "DogLocation_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogRestriction" ADD CONSTRAINT "DogRestriction_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogRestriction" ADD CONSTRAINT "DogRestriction_specificUserId_fkey" FOREIGN KEY ("specificUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogWalkPair" ADD CONSTRAINT "DogWalkPair_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogWalkPair" ADD CONSTRAINT "DogWalkPair_pairedDogId_fkey" FOREIGN KEY ("pairedDogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogAuthorization" ADD CONSTRAINT "DogAuthorization_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogAuthorization" ADD CONSTRAINT "DogAuthorization_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DogAuthorization" ADD CONSTRAINT "DogAuthorization_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GppLicense" ADD CONSTRAINT "GppLicense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GppLicense" ADD CONSTRAINT "GppLicense_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalkGroup" ADD CONSTRAINT "WalkGroup_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalkGroup" ADD CONSTRAINT "WalkGroup_walkerId_fkey" FOREIGN KEY ("walkerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalkDog" ADD CONSTRAINT "WalkDog_walkGroupId_fkey" FOREIGN KEY ("walkGroupId") REFERENCES "WalkGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalkDog" ADD CONSTRAINT "WalkDog_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiveDogWalk" ADD CONSTRAINT "ActiveDogWalk_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiveDogWalk" ADD CONSTRAINT "ActiveDogWalk_walkGroupId_fkey" FOREIGN KEY ("walkGroupId") REFERENCES "WalkGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_walkGroupId_fkey" FOREIGN KEY ("walkGroupId") REFERENCES "WalkGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetNotice" ADD CONSTRAINT "VetNotice_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VetNotice" ADD CONSTRAINT "VetNotice_dogId_fkey" FOREIGN KEY ("dogId") REFERENCES "Dog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alert" ADD CONSTRAINT "Alert_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncOperation" ADD CONSTRAINT "SyncOperation_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===================================================================
-- Invariantes manuales (§3.2) — no expresables en el schema de Prisma
-- ===================================================================

-- externalCode único por centro cuando existe (no global; puede faltar).
CREATE UNIQUE INDEX "Dog_centerId_externalCode_key"
  ON "Dog"("centerId", "externalCode")
  WHERE "externalCode" IS NOT NULL AND "deletedAt" IS NULL;

-- Una única ubicación vigente por perro.
CREATE UNIQUE INDEX "DogLocation_current_key" ON "DogLocation"("dogId") WHERE "validTo" IS NULL;

-- Deduplicación de alertas activas.
CREATE UNIQUE INDEX "Alert_open_dedupe_key"
  ON "Alert"("centerId", "dedupeKey")
  WHERE "dedupeKey" IS NOT NULL AND "state" <> 'RESOLVED';

-- Coherencia temporal.
ALTER TABLE "WalkGroup" ADD CONSTRAINT "WalkGroup_end_after_start"
  CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");
ALTER TABLE "DogLocation" ADD CONSTRAINT "DogLocation_valid_range"
  CHECK ("validTo" IS NULL OR "validTo" >= "validFrom");
ALTER TABLE "GppLicense" ADD CONSTRAINT "GppLicense_valid_range" CHECK ("expiresAt" > "validFrom");

-- Usuario normalizado (minúsculas, sin espacios).
ALTER TABLE "User" ADD CONSTRAINT "User_username_normalized"
  CHECK ("username" = lower("username") AND "username" !~ '\s');

-- Coherencia multi-centro: perro y ubicación / perro y salida deben compartir centro.
CREATE FUNCTION kanimasave_check_dog_location_center() RETURNS trigger AS $$
BEGIN
  IF (SELECT "centerId" FROM "Dog" WHERE "id" = NEW."dogId")
     IS DISTINCT FROM (SELECT "centerId" FROM "Location" WHERE "id" = NEW."locationId") THEN
    RAISE EXCEPTION 'CENTER_MISMATCH: el perro y la ubicación pertenecen a centros distintos';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "DogLocation_center_check" BEFORE INSERT OR UPDATE ON "DogLocation"
  FOR EACH ROW EXECUTE FUNCTION kanimasave_check_dog_location_center();

CREATE FUNCTION kanimasave_check_walk_dog_center() RETURNS trigger AS $$
BEGIN
  IF (SELECT "centerId" FROM "Dog" WHERE "id" = NEW."dogId")
     IS DISTINCT FROM (SELECT "centerId" FROM "WalkGroup" WHERE "id" = NEW."walkGroupId") THEN
    RAISE EXCEPTION 'CENTER_MISMATCH: el perro y la salida pertenecen a centros distintos';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "WalkDog_center_check" BEFORE INSERT OR UPDATE ON "WalkDog"
  FOR EACH ROW EXECUTE FUNCTION kanimasave_check_walk_dog_center();

-- La auditoría es inmutable: sin UPDATE ni DELETE.
CREATE FUNCTION kanimasave_audit_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_IMMUTABLE: el registro de auditoría no se puede modificar';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "AuditLog_immutable" BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION kanimasave_audit_immutable();
