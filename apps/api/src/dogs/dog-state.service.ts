import { Injectable } from '@nestjs/common';
import {
  daysSinceLastWalk,
  deriveSceneDogState,
  mergeCenterSettings,
  walkAgeInfo,
  type CenterSettings,
  type DogListItemDto,
} from '@kanimasave/shared';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Center, Prisma } from '../generated/prisma/client.js';

export const dogInclude = {
  locations: { where: { validTo: null }, include: { location: true } },
  activeWalk: true,
  restrictions: { where: { revokedAt: null } },
} satisfies Prisma.DogInclude;

export type DogRow = Prisma.DogGetPayload<{ include: typeof dogInclude }>;

export interface CenterDogState {
  center: Center;
  settings: CenterSettings;
  dogs: DogRow[];
  lastWalk: Map<string, Date>;
  pendingVet: Set<string>;
  criticalAlertDogs: Set<string>;
  openAlertDogs: Set<string>;
  photos: Map<string, string>;
  now: Date;
}

/** Cálculo del estado derivado de los perros de un centro (estado de paseo nunca es un campo manual). */
@Injectable()
export class DogStateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  async centerSettings(centerId: string): Promise<{ center: Center; settings: CenterSettings }> {
    const center = await this.prisma.center.findUniqueOrThrow({ where: { id: centerId } });
    return { center, settings: mergeCenterSettings(center.settings) };
  }

  async load(
    centerId: string,
    where: Prisma.DogWhereInput = {},
    opts: { includeGone?: boolean } = {},
  ): Promise<CenterDogState> {
    const { center, settings } = await this.centerSettings(centerId);
    const dogs = await this.prisma.dog.findMany({
      where: {
        centerId,
        deletedAt: null,
        ...(opts.includeGone ? {} : { status: { in: ['PRESENT', 'UNAVAILABLE'] } }),
        ...where,
      },
      include: dogInclude,
      orderBy: { name: 'asc' },
    });
    const ids = dogs.map((d) => d.id);
    const [lastRows, vet, alerts, photos] = await Promise.all([
      ids.length
        ? this.prisma.$queryRaw<{ dogId: string; last: Date }[]>`
            SELECT wd."dogId" AS "dogId", max(wg."endedAt") AS "last"
            FROM "WalkDog" wd JOIN "WalkGroup" wg ON wg."id" = wd."walkGroupId"
            WHERE wg."centerId" = ${centerId}::uuid AND wg."status" = 'COMPLETED' AND wg."endedAt" IS NOT NULL
            GROUP BY wd."dogId"`
        : Promise.resolve([]),
      this.prisma.vetNotice.findMany({
        where: { centerId, status: { in: ['PENDING', 'ACKNOWLEDGED'] }, dogId: { in: ids } },
        select: { dogId: true },
      }),
      this.prisma.alert.findMany({
        where: { centerId, state: { not: 'RESOLVED' }, dogId: { in: ids } },
        select: { dogId: true, severity: true },
      }),
      this.media.signedUrls(dogs.map((d) => d.photoAssetId)),
    ]);
    return {
      center,
      settings,
      dogs,
      lastWalk: new Map(lastRows.map((r) => [r.dogId, new Date(r.last)])),
      pendingVet: new Set(vet.map((v) => v.dogId)),
      criticalAlertDogs: new Set(
        alerts.filter((a) => a.severity === 'HIGH' || a.severity === 'CRITICAL').map((a) => a.dogId!),
      ),
      openAlertDogs: new Set(alerts.map((a) => a.dogId!)),
      photos,
      now: new Date(),
    };
  }

  toListItem(d: DogRow, s: CenterDogState): DogListItemDto {
    const loc = d.locations[0]?.location ?? null;
    const days = daysSinceLastWalk(s.lastWalk.get(d.id) ?? null, s.now, s.center.timezone);
    const onWalk = !!d.activeWalk;
    return {
      id: d.id,
      name: d.name,
      externalCode: d.externalCode,
      boxCode: loc?.code ?? null,
      locationId: loc?.id ?? null,
      status: d.status,
      isGpp: d.isGpp,
      needsEarlyWalk: d.needsEarlyWalk,
      photoUrl: d.photoAssetId ? (s.photos.get(d.photoAssetId) ?? null) : null,
      walkAge: walkAgeInfo(days, s.settings),
      activeWalkId: d.activeWalk?.walkGroupId ?? null,
      sceneState: deriveSceneDogState({
        status: d.status,
        onWalk,
        hasOpenCriticalAlert: s.criticalAlertDogs.has(d.id),
        hasPendingVetNotice: s.pendingVet.has(d.id),
      }),
      flags: {
        hasRestrictions: d.restrictions.length > 0,
        hasPendingVetNotice: s.pendingVet.has(d.id),
        hasOpenAlert: s.openAlertDogs.has(d.id),
        needsCodeReview: d.needsCodeReview,
      },
      version: d.version,
    };
  }
}
