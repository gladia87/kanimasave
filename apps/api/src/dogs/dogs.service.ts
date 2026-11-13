import { Injectable } from '@nestjs/common';
import {
  checkWalkDuration,
  minutesBetween,
  type CenterSettings,
  type DogDetailDto,
  type DogListItemDto,
  type Role,
  type VetNoticeDto,
} from '@kanimasave/shared';
import type { AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { AuditService } from '../audit/audit.service.js';
import { MediaService } from '../media/media.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { walkInclude, type WalkRow } from '../walks/walks-include.js';
import { DogStateService } from './dog-state.service.js';
import type { Prisma } from '../generated/prisma/client.js';

export interface DogWriteInput {
  name?: string;
  externalCode?: string | null;
  suriId?: string | null;
  breed?: string | null;
  sex?: 'M' | 'F' | null;
  birthDate?: string | null;
  weightKg?: number | null;
  status?: 'PRESENT' | 'UNAVAILABLE' | 'LEFT' | 'ADOPTED';
  isGpp?: boolean;
  needsEarlyWalk?: boolean;
  muzzleSize?: string | null;
  equipment?: string | null;
  handlingNote?: string | null;
  healthNote?: string | null;
  dietNote?: string | null;
  needsCodeReview?: boolean;
  locationId?: string | null;
  version?: number;
}

const userName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;

@Injectable()
export class DogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly realtime: RealtimeService,
    private readonly state: DogStateService,
    private readonly alerts: AlertsService,
  ) {}

  /** Alertas abiertas del perro, con la misma visibilidad que el centro de alertas. */
  private async openAlerts(ctx: AuthContext, centerId: string, dogId: string) {
    const rows = await this.prisma.alert.findMany({
      where: { centerId, dogId, state: { not: 'RESOLVED' } },
      orderBy: { createdAt: 'desc' },
    });
    const canManage = this.access.has(ctx, centerId, 'alert.manage');
    const PUBLIC_KINDS = ['DAYS_WITHOUT_WALK', 'WALK_TOO_LONG', 'VET_PENDING', 'MEAL_MISSED'];
    const visible = canManage
      ? rows
      : rows.filter((a) => a.assignedToId === ctx.user.id || PUBLIC_KINDS.includes(a.kind));
    const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
    visible.sort((a, b) => order[a.severity] - order[b.severity]);
    return { openAlerts: await this.alerts.toDto(visible), hiddenAlertCount: rows.length - visible.length };
  }

  async list(
    ctx: AuthContext,
    centerId: string,
    q: { search?: string; locationId?: string; status?: string; includeGone?: boolean },
  ): Promise<DogListItemDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const where: Prisma.DogWhereInput = {};
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: 'insensitive' } },
        { externalCode: { contains: q.search, mode: 'insensitive' } },
        {
          locations: {
            some: { validTo: null, location: { code: { contains: q.search, mode: 'insensitive' } } },
          },
        },
      ];
    }
    if (q.locationId) where.locations = { some: { validTo: null, locationId: q.locationId } };
    if (q.status) where.status = q.status as never;
    const s = await this.state.load(centerId, where, { includeGone: q.includeGone || !!q.status });
    return s.dogs.map((d) => this.state.toListItem(d, s));
  }

  private async findDog(ctx: AuthContext, id: string) {
    const dog = await this.prisma.dog.findFirst({ where: { id, deletedAt: null } });
    if (!dog || !ctx.centers.has(dog.centerId)) throw Errors.notFound('Perro');
    return dog;
  }

  async detail(ctx: AuthContext, id: string): Promise<DogDetailDto> {
    const base = await this.findDog(ctx, id);
    const centerId = base.centerId;
    this.access.require(ctx, centerId, 'dog.read.basic');
    const perms = this.access.permissions(ctx, centerId);
    const s = await this.state.load(centerId, { id }, { includeGone: true });
    const d = s.dogs[0]!;
    const item = this.state.toListItem(d, s);
    const full = await this.prisma.dog.findUniqueOrThrow({
      where: { id },
      include: {
        restrictions: {
          where: { revokedAt: null },
          include: { specificUser: { select: { id: true, firstName: true, lastName: true } } },
        },
        pairs: {
          where: { validTo: null },
          include: {
            pairedDog: { include: { locations: { where: { validTo: null }, include: { location: true } } } },
          },
        },
        pairedWith: {
          where: { validTo: null },
          include: {
            dog: { include: { locations: { where: { validTo: null }, include: { location: true } } } },
          },
        },
      },
    });
    const dto: DogDetailDto = {
      ...item,
      suriId: d.suriId,
      breed: d.breed,
      sex: d.sex,
      birthDate: d.birthDate ? d.birthDate.toISOString().slice(0, 10) : null,
      weightKg: d.weightKg ? Number(d.weightKg) : null,
      dietNote: d.dietNote,
      foodItem: d.foodItemId
        ? await this.prisma.inventoryItem.findUnique({
            where: { id: d.foodItemId },
            select: { id: true, name: true },
          })
        : null,
      rationGrams: d.rationGrams,
      mealShifts: d.mealShifts,
      lastWalkEndedAt: s.lastWalk.get(id)?.toISOString() ?? null,
      pairedDogs: [
        ...full.pairs.map((p) => ({
          id: p.pairedDog.id,
          name: p.pairedDog.name,
          boxCode: p.pairedDog.locations[0]?.location.code ?? null,
        })),
        ...full.pairedWith.map((p) => ({
          id: p.dog.id,
          name: p.dog.name,
          boxCode: p.dog.locations[0]?.location.code ?? null,
        })),
      ],
      activeWalk: null,
      photoUrl: await this.media.signedUrl(d.photoAssetId, 'full'),
      ...(await this.openAlerts(ctx, centerId, id)),
    };
    if (d.activeWalk) {
      const w = await this.prisma.walkGroup.findUnique({
        where: { id: d.activeWalk.walkGroupId },
        include: walkInclude,
      });
      if (w && (w.walkerId === ctx.user.id || perms.has('walk.read.all')))
        dto.activeWalk = (await this.walkDtos([w], s.settings))[0]!;
    }
    // Manejo/restricciones: solo roles autorizados (§1.1 regla 5). El voluntariado ve solo los chips.
    if (perms.has('dog.read.handling')) {
      dto.handling = {
        muzzleSize: full.muzzleSize,
        equipment: full.equipment,
        handlingNote: full.handlingNote,
        restrictions: full.restrictions.map((r) => ({
          id: r.id,
          kind: r.kind,
          requiredRole: r.requiredRole as Role | null,
          specificUser: r.specificUser
            ? { id: r.specificUser.id, displayName: userName(r.specificUser) }
            : null,
          startsAt: r.startsAt?.toISOString() ?? null,
          endsAt: r.endsAt?.toISOString() ?? null,
          note: r.note,
        })),
      };
    }
    if (perms.has('dog.read.health')) {
      dto.vetNotices = await this.vetNotices(id, true);
      await this.audit.log(ctx, { action: 'dog.read.health', entity: 'Dog', entityId: id, centerId });
    }
    if (perms.has('authorization.grant') || perms.has('walk.read.all')) {
      const auths = await this.prisma.dogAuthorization.findMany({
        where: { dogId: id },
        include: { user: true, grantedBy: true },
        orderBy: { grantedAt: 'desc' },
      });
      const now = Date.now();
      dto.authorizations = auths.map((a) => ({
        id: a.id,
        user: { id: a.user.id, displayName: userName(a.user) },
        grantedBy: { id: a.grantedBy.id, displayName: userName(a.grantedBy) },
        grantedAt: a.grantedAt.toISOString(),
        expiresAt: a.expiresAt?.toISOString() ?? null,
        revokedAt: a.revokedAt?.toISOString() ?? null,
        scope: a.scope,
        active: !a.revokedAt && (!a.expiresAt || a.expiresAt.getTime() > now),
      }));
    }
    if (perms.has('dog.read.handling') || perms.has('location.write')) {
      const moves = await this.prisma.dogLocation.findMany({
        where: { dogId: id },
        include: { location: true },
        orderBy: { validFrom: 'desc' },
        take: 30,
      });
      const changers = await this.prisma.user.findMany({
        where: { id: { in: moves.map((m) => m.changedById).filter((x): x is string => !!x) } },
      });
      const cm = new Map(changers.map((u) => [u.id, u]));
      dto.movements = moves.map((m) => ({
        id: m.id,
        locationCode: m.location.code,
        locationName: m.location.name,
        validFrom: m.validFrom.toISOString(),
        validTo: m.validTo?.toISOString() ?? null,
        changedBy:
          m.changedById && cm.get(m.changedById)
            ? { id: m.changedById, displayName: userName(cm.get(m.changedById)!) }
            : null,
      }));
    }
    return dto;
  }

  /** El DTO de walks se construye aquí para no acoplar módulos (evita dependencia circular). */
  private async walkDtos(walks: WalkRow[], settings: CenterSettings) {
    const photos = await this.media.signedUrls([
      ...walks.map((w) => w.walker.photoAssetId),
      ...walks.flatMap((w) => w.dogs.map((d) => d.dog.photoAssetId)),
    ]);
    return walks.map((w) => {
      const minutes = minutesBetween(w.startedAt, w.endedAt ?? new Date());
      return {
        id: w.id,
        centerId: w.centerId,
        walker: {
          id: w.walker.id,
          displayName: userName(w.walker),
          photoUrl: w.walker.photoAssetId ? (photos.get(w.walker.photoAssetId) ?? null) : null,
        },
        status: w.status,
        startedAt: w.startedAt.toISOString(),
        endedAt: w.endedAt?.toISOString() ?? null,
        durationMinutes: minutes,
        durationCheck: checkWalkDuration(minutes, settings),
        dogs: w.dogs.map((d) => ({
          dogId: d.dogId,
          name: d.dog.name,
          boxCode: d.dog.locations[0]?.location.code ?? null,
          photoUrl: d.dog.photoAssetId ? (photos.get(d.dog.photoAssetId) ?? null) : null,
          relieved: d.relieved,
          notes: d.notes,
        })),
        correctionReason: w.correctionReason,
        version: w.version,
      };
    });
  }

  async vetNotices(dogId: string, withNotes: boolean): Promise<VetNoticeDto[]> {
    const rows = await this.prisma.vetNotice.findMany({
      where: { dogId },
      include: { dog: { include: { locations: { where: { validTo: null }, include: { location: true } } } } },
      orderBy: { requestedAt: 'desc' },
      take: 20,
    });
    const users = await this.prisma.user.findMany({
      where: {
        id: { in: rows.flatMap((r) => [r.requestedById, r.fulfilledById]).filter((x): x is string => !!x) },
      },
    });
    const um = new Map(users.map((u) => [u.id, { id: u.id, displayName: userName(u) }]));
    return rows.map((r) => ({
      id: r.id,
      dogId: r.dogId,
      dogName: r.dog.name,
      boxCode: r.dog.locations[0]?.location.code ?? null,
      requestedBy: um.get(r.requestedById) ?? { id: r.requestedById, displayName: '—' },
      requestedAt: r.requestedAt.toISOString(),
      dueAfterWalk: r.dueAfterWalk,
      status: r.status,
      fulfilledBy: r.fulfilledById ? (um.get(r.fulfilledById) ?? null) : null,
      fulfilledAt: r.fulfilledAt?.toISOString() ?? null,
      note: withNotes ? r.note : null,
    }));
  }

  private dogData(input: DogWriteInput, canHealth: boolean): Prisma.DogUncheckedUpdateInput {
    const data: Prisma.DogUncheckedUpdateInput = {};
    const set = <K extends keyof DogWriteInput>(
      k: K,
      transform?: (v: NonNullable<DogWriteInput[K]>) => unknown,
    ) => {
      if (input[k] === undefined) return;
      (data as Record<string, unknown>)[k] =
        input[k] === null ? null : transform ? transform(input[k] as never) : input[k];
    };
    set('name', (v) => String(v).trim());
    set('externalCode', (v) => String(v).trim().toUpperCase() || null);
    set('suriId');
    set('breed');
    set('sex');
    set('birthDate', (v) => new Date(`${v}T00:00:00Z`));
    set('weightKg');
    set('status');
    set('isGpp');
    set('needsEarlyWalk');
    set('muzzleSize');
    set('equipment');
    set('handlingNote');
    set('dietNote', (v) => String(v).trim() || null);
    set('needsCodeReview');
    if (canHealth) set('healthNote');
    return data;
  }

  async create(ctx: AuthContext, centerId: string, input: DogWriteInput) {
    this.access.require(ctx, centerId, 'dog.write');
    if (!input.name?.trim()) throw Errors.invalid('NAME_REQUIRED', 'El nombre es obligatorio.');
    const canHealth = this.access.has(ctx, centerId, 'dog.read.health');
    if (input.locationId) await this.assertLocation(centerId, input.locationId);
    const dog = await this.prisma.$transaction(async (tx) => {
      const created = await tx.dog.create({
        data: {
          ...(this.dogData(input, canHealth) as Prisma.DogUncheckedCreateInput),
          name: input.name!.trim(),
          centerId,
        },
      });
      if (input.locationId)
        await tx.dogLocation.create({
          data: { dogId: created.id, locationId: input.locationId, changedById: ctx.user.id, reason: 'Alta' },
        });
      await this.audit.log(
        ctx,
        { action: 'dog.create', entity: 'Dog', entityId: created.id, centerId, after: { ...input } },
        tx,
      );
      return created;
    });
    this.realtime.emit(centerId, 'dog.updated', dog.id, dog.version);
    return this.detail(ctx, dog.id);
  }

  async update(ctx: AuthContext, id: string, input: DogWriteInput) {
    const dog = await this.findDog(ctx, id);
    this.access.require(ctx, dog.centerId, 'dog.write');
    const canHealth = this.access.has(ctx, dog.centerId, 'dog.read.health');
    if (input.version !== undefined && input.version !== dog.version)
      throw Errors.conflict(
        'VERSION_CONFLICT',
        'La ficha ha cambiado desde que la abrió. Recargue para ver los cambios.',
        { currentVersion: dog.version },
      );
    const data = this.dogData(input, canHealth);
    await this.prisma.$transaction(async (tx) => {
      const upd = await tx.dog.updateMany({
        where: { id, version: dog.version },
        data: { ...(data as Prisma.DogUpdateManyMutationInput), version: { increment: 1 } },
      });
      if (upd.count !== 1) throw Errors.conflict('VERSION_CONFLICT', 'La ficha ha cambiado. Recargue.');
      const before: Record<string, unknown> = {};
      for (const k of Object.keys(data)) before[k] = (dog as Record<string, unknown>)[k];
      await this.audit.log(
        ctx,
        { action: 'dog.update', entity: 'Dog', entityId: id, centerId: dog.centerId, before, after: data },
        tx,
      );
    });
    if (input.locationId !== undefined && input.locationId)
      await this.move(ctx, id, input.locationId, 'Edición de ficha');
    this.realtime.emit(dog.centerId, 'dog.updated', id, dog.version + 1);
    return this.detail(ctx, id);
  }

  private async assertLocation(centerId: string, locationId: string) {
    const loc = await this.prisma.location.findFirst({ where: { id: locationId, centerId, active: true } });
    if (!loc) throw Errors.notFound('Ubicación');
    return loc;
  }

  /** Cambio de box: cierra la ubicación vigente y abre otra (historial inmutable). */
  async move(ctx: AuthContext, dogId: string, locationId: string, reason?: string) {
    const dog = await this.findDog(ctx, dogId);
    this.access.require(ctx, dog.centerId, 'location.write');
    const loc = await this.assertLocation(dog.centerId, locationId);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.dogLocation.findFirst({ where: { dogId, validTo: null } });
      if (current?.locationId === locationId) return;
      const now = new Date();
      if (current) await tx.dogLocation.update({ where: { id: current.id }, data: { validTo: now } });
      await tx.dogLocation.create({
        data: { dogId, locationId, validFrom: now, changedById: ctx.user.id, reason: reason ?? null },
      });
      await tx.dog.update({ where: { id: dogId }, data: { version: { increment: 1 } } });
      await this.audit.log(
        ctx,
        {
          action: 'dog.move',
          entity: 'Dog',
          entityId: dogId,
          centerId: dog.centerId,
          before: { locationId: current?.locationId ?? null },
          after: { locationId, code: loc.code },
          reason: reason ?? null,
        },
        tx,
      );
    });
    this.realtime.emit(dog.centerId, 'location.changed', dogId);
    return { ok: true };
  }

  async dogWalks(ctx: AuthContext, dogId: string) {
    const dog = await this.findDog(ctx, dogId);
    this.access.require(ctx, dog.centerId, 'dog.read.basic');
    const all = this.access.has(ctx, dog.centerId, 'walk.read.all');
    const walks = await this.prisma.walkGroup.findMany({
      where: { dogs: { some: { dogId } }, ...(all ? {} : { walkerId: ctx.user.id }) },
      include: walkInclude,
      orderBy: { startedAt: 'desc' },
      take: 100,
    });
    const { settings } = await this.state.centerSettings(dog.centerId);
    return this.walkDtos(walks, settings);
  }

  async addRestriction(
    ctx: AuthContext,
    dogId: string,
    dto: {
      kind: string;
      requiredRole?: string;
      specificUserId?: string;
      startsAt?: string;
      endsAt?: string;
      note?: string;
    },
  ) {
    const dog = await this.findDog(ctx, dogId);
    this.access.requireAny(ctx, dog.centerId, 'dog.write', 'authorization.grant');
    const r = await this.prisma.dogRestriction.create({
      data: {
        dogId,
        kind: dto.kind as never,
        requiredRole: (dto.requiredRole as never) ?? null,
        specificUserId: dto.specificUserId ?? null,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        note: dto.note ?? null,
        createdById: ctx.user.id,
      },
    });
    await this.audit.log(ctx, {
      action: 'dog.restriction.add',
      entity: 'Dog',
      entityId: dogId,
      centerId: dog.centerId,
      after: dto,
    });
    this.realtime.emit(dog.centerId, 'dog.updated', dogId);
    return { id: r.id };
  }

  async revokeRestriction(ctx: AuthContext, restrictionId: string) {
    const r = await this.prisma.dogRestriction.findUnique({
      where: { id: restrictionId },
      include: { dog: true },
    });
    if (!r || !ctx.centers.has(r.dog.centerId)) throw Errors.notFound('Restricción');
    this.access.requireAny(ctx, r.dog.centerId, 'dog.write', 'authorization.grant');
    await this.prisma.dogRestriction.update({
      where: { id: restrictionId },
      data: { revokedAt: new Date() },
    });
    await this.audit.log(ctx, {
      action: 'dog.restriction.revoke',
      entity: 'Dog',
      entityId: r.dogId,
      centerId: r.dog.centerId,
      before: { kind: r.kind },
    });
    this.realtime.emit(r.dog.centerId, 'dog.updated', r.dogId);
    return { ok: true };
  }

  /* ---------------------------------------------------- autorizaciones */

  async grantAuthorization(
    ctx: AuthContext,
    dogId: string,
    dto: { userId: string; expiresAt?: string; scope?: string },
  ) {
    const dog = await this.findDog(ctx, dogId);
    this.access.require(ctx, dog.centerId, 'authorization.grant');
    const member = await this.prisma.membership.findFirst({
      where: { userId: dto.userId, centerId: dog.centerId, active: true },
    });
    if (!member) throw Errors.invalid('USER_NOT_IN_CENTER', 'La persona no pertenece a este centro.');
    const a = await this.prisma.dogAuthorization.create({
      data: {
        dogId,
        userId: dto.userId,
        grantedById: ctx.user.id,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        scope: dto.scope ?? 'WALK',
      },
    });
    await this.audit.log(ctx, {
      action: 'authorization.grant',
      entity: 'DogAuthorization',
      entityId: a.id,
      centerId: dog.centerId,
      after: { dogId, userId: dto.userId, expiresAt: dto.expiresAt ?? null },
    });
    this.realtime.emit(dog.centerId, 'dog.updated', dogId);
    return { id: a.id };
  }

  async revokeAuthorization(ctx: AuthContext, id: string, reason: string) {
    const a = await this.prisma.dogAuthorization.findUnique({ where: { id }, include: { dog: true } });
    if (!a || !ctx.centers.has(a.dog.centerId)) throw Errors.notFound('Autorización');
    this.access.require(ctx, a.dog.centerId, 'authorization.grant');
    if (a.revokedAt) return { ok: true };
    await this.prisma.dogAuthorization.update({
      where: { id },
      data: { revokedAt: new Date(), revokedById: ctx.user.id, revokeReason: reason },
    });
    await this.audit.log(ctx, {
      action: 'authorization.revoke',
      entity: 'DogAuthorization',
      entityId: id,
      centerId: a.dog.centerId,
      reason,
    });
    this.realtime.emit(a.dog.centerId, 'dog.updated', a.dogId);
    return { ok: true };
  }
}
