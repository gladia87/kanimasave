import { Injectable } from '@nestjs/common';
import {
  checkWalkDuration,
  evaluateWalkStart,
  localDayRangeUtc,
  localDate,
  minutesBetween,
  sortDailyBoard,
  type CenterSettings,
  type CompleteWalkRequest,
  type CorrectWalkRequest,
  type DailyBoardDto,
  type PolicyDecision,
  type Role,
  type StartWalkRequest,
  type StartWalkResponse,
  type WalkGroupDto,
} from '@kanimasave/shared';
import { randomUUID } from 'node:crypto';
import type { AuthContext } from '../common/context.js';
import { DomainError, Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { AuditService } from '../audit/audit.service.js';
import { DogStateService } from '../dogs/dog-state.service.js';
import { MediaService } from '../media/media.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';
import { isUniqueViolation, PrismaService } from '../prisma/prisma.service.js';
import { findIdempotent, requestHash } from '../sync/idempotency.js';
import type { ActionSource, Prisma } from '../generated/prisma/client.js';

import { walkInclude, type WalkRow } from './walks-include.js';
export { walkInclude, type WalkRow };

export interface CommandOptions {
  source: ActionSource;
  idempotencyKey?: string;
  /** Hora del dispositivo (operaciones offline). */
  clientTime?: Date;
  deviceId?: string | null;
}

const MAX_OFFLINE_AGE_MS = 48 * 3_600_000;

@Injectable()
export class WalksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
    private readonly realtime: RealtimeService,
    private readonly media: MediaService,
    private readonly dogState: DogStateService,
  ) {}

  /* ------------------------------------------------------------ mapeo */

  async toDtos(walks: WalkRow[], settings: CenterSettings): Promise<WalkGroupDto[]> {
    const photos = await this.media.signedUrls([
      ...walks.map((w) => w.walker.photoAssetId),
      ...walks.flatMap((w) => w.dogs.map((d) => d.dog.photoAssetId)),
    ]);
    const now = new Date();
    return walks.map((w) => {
      const minutes = minutesBetween(w.startedAt, w.endedAt ?? now);
      return {
        id: w.id,
        centerId: w.centerId,
        walker: {
          id: w.walker.id,
          displayName: `${w.walker.firstName} ${w.walker.lastName}`,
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

  private async loadDto(walkId: string, settings: CenterSettings): Promise<WalkGroupDto> {
    const w = await this.prisma.walkGroup.findUniqueOrThrow({ where: { id: walkId }, include: walkInclude });
    return (await this.toDtos([w], settings))[0]!;
  }

  /* ---------------------------------------------------------- inicio */

  async evaluate(
    ctx: AuthContext,
    centerId: string,
    dogIds: string[],
    at: Date,
    opts: { offlineSnapshotExpired?: boolean } = {},
  ): Promise<PolicyDecision[]> {
    const center = this.access.center(ctx, centerId);
    const [dogs, licenses, auths] = await Promise.all([
      this.prisma.dog.findMany({
        where: { id: { in: dogIds }, centerId, deletedAt: null },
        include: { restrictions: { where: { revokedAt: null } } },
      }),
      this.prisma.gppLicense.findMany({ where: { userId: ctx.user.id } }),
      this.prisma.dogAuthorization.findMany({
        where: { userId: ctx.user.id, dogId: { in: dogIds }, revokedAt: null },
      }),
    ]);
    if (dogs.length !== new Set(dogIds).size) throw Errors.notFound('Perro');
    const actor = {
      userId: ctx.user.id,
      roles: center.roles as Role[],
      gppLicenses: licenses,
      authorizations: auths,
    };
    return dogs.map((d) =>
      evaluateWalkStart(
        {
          id: d.id,
          isGpp: d.isGpp,
          status: d.status,
          restrictions: d.restrictions.map((r) => ({ ...r, requiredRole: r.requiredRole as Role | null })),
        },
        actor,
        at,
        { groupSize: dogIds.length, offlineSnapshotExpired: opts.offlineSnapshotExpired },
      ),
    );
  }

  async start(
    ctx: AuthContext,
    centerId: string,
    dto: StartWalkRequest & { walkId?: string },
    opts: CommandOptions,
  ): Promise<StartWalkResponse & { duplicate?: boolean }> {
    this.access.require(ctx, centerId, 'walk.write');
    const dogIds = [...new Set(dto.dogIds)];
    if (dogIds.length === 0 || dogIds.length > 4)
      throw Errors.invalid('INVALID_GROUP', 'Una salida lleva de 1 a 4 perros.');
    const key = opts.idempotencyKey ?? dto.clientOperationId;
    const hash = requestHash({
      op: 'WALK_START',
      centerId,
      dogIds: [...dogIds].sort(),
      walkId: dto.walkId ?? null,
      confirm: !!dto.confirmWarnings,
    });
    const prior = await findIdempotent<StartWalkResponse>(this.prisma, key, hash);
    if (prior) return this.replay(prior);

    const now = new Date();
    const startedAt = this.resolveTime(opts, now, null);
    const decisions = await this.evaluate(ctx, centerId, dogIds, startedAt);
    if (decisions.some((d) => !d.allowed)) {
      await this.audit.log(ctx, {
        action: 'walk.start',
        entity: 'WalkGroup',
        centerId,
        result: 'DENIED',
        reason: decisions
          .flatMap((d) => d.reasons.filter((r) => r.level === 'block').map((r) => r.code))
          .join(','),
        after: { dogIds, decisions },
      });
      throw new DomainError('WALK_NOT_ALLOWED', this.denyMessage(decisions), 403, { decisions });
    }
    if (decisions.some((d) => d.requiresConfirmation) && !dto.confirmWarnings) {
      throw new DomainError(
        'WALK_CONFIRMATION_REQUIRED',
        'Hay avisos que requieren confirmación explícita.',
        422,
        { decisions },
      );
    }
    const busy = await this.prisma.activeDogWalk.findMany({ where: { dogId: { in: dogIds } } });
    if (busy.length) {
      throw Errors.conflict('DOG_ALREADY_ON_WALK', 'Uno o más perros ya están en un paseo activo.', {
        dogIds: busy.map((b) => b.dogId),
        walkGroupIds: [...new Set(busy.map((b) => b.walkGroupId))],
      });
    }
    const { settings } = await this.dogState.centerSettings(centerId);
    const walkId = dto.walkId ?? randomUUID();
    let response: StartWalkResponse;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.walkGroup.create({
          data: {
            id: walkId,
            centerId,
            walkerId: ctx.user.id,
            status: 'ACTIVE',
            startedAt,
            startedAtClient: dto.startedAtClient ? new Date(dto.startedAtClient) : null,
            clientTimezone: dto.clientTimezone ?? null,
            startSource: opts.source,
            deviceId: opts.deviceId ?? ctx.deviceId,
            warningsConfirmed: !!dto.confirmWarnings && decisions.some((d) => d.requiresConfirmation),
          },
        });
        await tx.walkDog.createMany({ data: dogIds.map((dogId) => ({ walkGroupId: walkId, dogId })) });
        // Invariante en BD: PK(dogId) impide dos salidas activas del mismo perro, incluso en carrera.
        await tx.activeDogWalk.createMany({
          data: dogIds.map((dogId) => ({ dogId, walkGroupId: walkId, startedAt })),
        });
        const w = await tx.walkGroup.findUniqueOrThrow({ where: { id: walkId }, include: walkInclude });
        response = { walk: (await this.toDtos([w], settings))[0]!, decisions };
        await tx.syncOperation.create({
          data: {
            id: key,
            centerId,
            deviceId: opts.deviceId ?? ctx.deviceId,
            actorId: ctx.user.id,
            opType: 'WALK_START',
            entityId: walkId,
            clientCreatedAt: opts.clientTime ?? null,
            requestHash: hash,
            status: 'APPLIED',
            result: JSON.parse(JSON.stringify(response)),
          },
        });
        await this.audit.log(
          ctx,
          {
            action: 'walk.start',
            entity: 'WalkGroup',
            entityId: walkId,
            centerId,
            after: { dogIds, startedAt, source: opts.source, warningsConfirmed: !!dto.confirmWarnings },
          },
          tx,
        );
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        const again = await findIdempotent<StartWalkResponse>(this.prisma, key, hash);
        if (again) return this.replay(again);
        const busyNow = await this.prisma.activeDogWalk.findMany({ where: { dogId: { in: dogIds } } });
        if (busyNow.length)
          throw Errors.conflict('DOG_ALREADY_ON_WALK', 'Uno o más perros ya están en un paseo activo.', {
            dogIds: busyNow.map((b) => b.dogId),
            walkGroupIds: [...new Set(busyNow.map((b) => b.walkGroupId))],
          });
        throw Errors.conflict('WALK_ID_CONFLICT', 'El identificador de salida ya existe.');
      }
      throw e;
    }
    this.realtime.emit(centerId, 'walk.started', walkId, 1);
    for (const id of dogIds) this.realtime.emit(centerId, 'dog.updated', id);
    return response!;
  }

  private replay<T>(prior: { result: T }): T & { duplicate: true } {
    return { ...(prior.result as object), duplicate: true } as T & { duplicate: true };
  }

  private denyMessage(decisions: PolicyDecision[]): string {
    const first = decisions.flatMap((d) => d.reasons).find((r) => r.level === 'block');
    return first?.message ?? 'Paseo no permitido.';
  }

  /** Hora efectiva: servidor en online; hora de dispositivo acotada en operaciones offline. */
  private resolveTime(opts: CommandOptions, now: Date, notBefore: Date | null): Date {
    if (opts.source !== 'PWA_OFFLINE' || !opts.clientTime) return now;
    let t = opts.clientTime.getTime();
    t = Math.min(t, now.getTime());
    t = Math.max(t, now.getTime() - MAX_OFFLINE_AGE_MS);
    if (notBefore) t = Math.max(t, notBefore.getTime());
    return new Date(t);
  }

  /* ---------------------------------------------------------- cierre */

  async complete(ctx: AuthContext, walkId: string, dto: CompleteWalkRequest, opts: CommandOptions) {
    const key = opts.idempotencyKey ?? dto.clientOperationId;
    const hash = requestHash({ op: 'WALK_COMPLETE', walkId, dogResults: dto.dogResults });
    const prior = await findIdempotent<object>(this.prisma, key, hash);
    if (prior) return this.replay(prior);

    const walk = await this.prisma.walkGroup.findUnique({ where: { id: walkId }, include: { dogs: true } });
    if (!walk || !ctx.centers.has(walk.centerId)) throw Errors.notFound('Paseo');
    if (walk.walkerId === ctx.user.id) this.access.require(ctx, walk.centerId, 'walk.write');
    else this.access.require(ctx, walk.centerId, 'walk.correct');
    if (walk.status !== 'ACTIVE')
      throw Errors.conflict('WALK_ALREADY_CLOSED', 'Este paseo ya está cerrado.', { status: walk.status });
    const walkDogIds = new Set(walk.dogs.map((d) => d.dogId));
    for (const r of dto.dogResults) {
      if (!walkDogIds.has(r.dogId))
        throw Errors.invalid('DOG_NOT_IN_WALK', 'Un perro no pertenece a esta salida.');
    }
    const now = new Date();
    const endedAt = this.resolveTime(opts, now, walk.startedAt);
    const { settings } = await this.dogState.centerSettings(walk.centerId);
    let result!: {
      walk: WalkGroupDto;
      pendingVetNotices: {
        id: string;
        dogId: string;
        dogName: string;
        requestedAt: string;
        note: string | null;
      }[];
    };
    await this.prisma
      .$transaction(async (tx) => {
        const upd = await tx.walkGroup.updateMany({
          where: { id: walkId, status: 'ACTIVE', version: walk.version },
          data: {
            status: 'COMPLETED',
            endedAt,
            endedAtClient: dto.endedAtClient ? new Date(dto.endedAtClient) : null,
            endSource: opts.source,
            version: { increment: 1 },
          },
        });
        if (upd.count !== 1) throw Errors.conflict('WALK_ALREADY_CLOSED', 'Este paseo ya está cerrado.');
        for (const r of dto.dogResults) {
          await tx.walkDog.update({
            where: { walkGroupId_dogId: { walkGroupId: walkId, dogId: r.dogId } },
            data: { relieved: r.relieved, notes: r.notes?.slice(0, 1000) ?? null },
          });
        }
        await tx.activeDogWalk.deleteMany({ where: { walkGroupId: walkId } });
        await this.alerts.resolveByKey(walk.centerId, `walk-long:${walkId}`, ctx, tx);
        for (const id of walkDogIds) await this.alerts.resolveByKey(walk.centerId, `days:${id}`, ctx, tx);
        const w = await tx.walkGroup.findUniqueOrThrow({ where: { id: walkId }, include: walkInclude });
        const canSeeHealth = this.access.has(ctx, walk.centerId, 'dog.read.health');
        const vet = await tx.vetNotice.findMany({
          where: { dogId: { in: [...walkDogIds] }, status: { in: ['PENDING', 'ACKNOWLEDGED'] } },
          include: { dog: { select: { name: true } } },
        });
        result = {
          walk: (await this.toDtos([w], settings))[0]!,
          // Regla 7: se muestra el aviso, pero cerrar el paseo NO completa la consulta.
          pendingVetNotices: vet.map((v) => ({
            id: v.id,
            dogId: v.dogId,
            dogName: v.dog.name,
            requestedAt: v.requestedAt.toISOString(),
            note: canSeeHealth ? v.note : null,
          })),
        };
        await tx.syncOperation.create({
          data: {
            id: key,
            centerId: walk.centerId,
            deviceId: opts.deviceId ?? ctx.deviceId,
            actorId: ctx.user.id,
            opType: 'WALK_COMPLETE',
            entityId: walkId,
            clientCreatedAt: opts.clientTime ?? null,
            requestHash: hash,
            status: 'APPLIED',
            result: JSON.parse(JSON.stringify(result)),
          },
        });
        await this.audit.log(
          ctx,
          {
            action: 'walk.complete',
            entity: 'WalkGroup',
            entityId: walkId,
            centerId: walk.centerId,
            before: { status: 'ACTIVE' },
            after: {
              status: 'COMPLETED',
              endedAt,
              source: opts.source,
              minutes: result.walk.durationMinutes,
            },
          },
          tx,
        );
      })
      .catch(async (e: unknown) => {
        // Reintento concurrente con la misma clave: devuelve el resultado ya aplicado.
        const again = await findIdempotent<object>(this.prisma, key, hash);
        if (again) {
          result = this.replay(again) as never;
          return;
        }
        throw e;
      });
    this.realtime.emit(walk.centerId, 'walk.completed', walkId, walk.version + 1);
    for (const id of walkDogIds) this.realtime.emit(walk.centerId, 'dog.updated', id);
    return result;
  }

  /* -------------------------------------------------------- corrección */

  async correct(ctx: AuthContext, walkId: string, dto: CorrectWalkRequest) {
    const walk = await this.prisma.walkGroup.findUnique({ where: { id: walkId } });
    if (!walk || !ctx.centers.has(walk.centerId)) throw Errors.notFound('Paseo');
    this.access.require(ctx, walk.centerId, 'walk.correct');
    if (!dto.reason || dto.reason.trim().length < 5)
      throw Errors.invalid('REASON_REQUIRED', 'Indique el motivo de la corrección.');
    const startedAt = dto.startedAt ? new Date(dto.startedAt) : walk.startedAt;
    // Una corrección siempre deja el paseo cerrado: COMPLETED o CANCELLED.
    const status: 'COMPLETED' | 'CANCELLED' =
      (dto.status ?? walk.status) === 'CANCELLED' ? 'CANCELLED' : 'COMPLETED';
    const endedAt = dto.endedAt
      ? new Date(dto.endedAt)
      : (walk.endedAt ?? (status === 'COMPLETED' ? new Date() : null));
    if (endedAt && endedAt < startedAt)
      throw Errors.invalid('INVALID_RANGE', 'La hora de fin es anterior al inicio.');
    if (endedAt && endedAt.getTime() > Date.now() + 60_000)
      throw Errors.invalid('INVALID_RANGE', 'La hora de fin está en el futuro.');
    await this.prisma.$transaction(async (tx) => {
      const upd = await tx.walkGroup.updateMany({
        where: { id: walkId, version: walk.version },
        data: {
          status,
          startedAt,
          endedAt: status === 'CANCELLED' && !endedAt ? new Date() : endedAt,
          endSource: walk.endSource ?? 'WEB',
          correctionReason: dto.reason.trim(),
          correctedById: ctx.user.id,
          correctedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (upd.count !== 1)
        throw Errors.conflict('VERSION_CONFLICT', 'El paseo ha cambiado; recargue e inténtelo de nuevo.');
      await tx.activeDogWalk.deleteMany({ where: { walkGroupId: walkId } });
      await this.alerts.resolveByKey(walk.centerId, `walk-long:${walkId}`, ctx, tx);
      await this.audit.log(
        ctx,
        {
          action: 'walk.correct',
          entity: 'WalkGroup',
          entityId: walkId,
          centerId: walk.centerId,
          before: { status: walk.status, startedAt: walk.startedAt, endedAt: walk.endedAt },
          after: { status, startedAt, endedAt },
          reason: dto.reason.trim(),
        },
        tx,
      );
    });
    this.realtime.emit(walk.centerId, 'walk.corrected', walkId, walk.version + 1);
    const { settings } = await this.dogState.centerSettings(walk.centerId);
    return this.loadDto(walkId, settings);
  }

  /* ---------------------------------------------------------- lectura */

  async list(
    ctx: AuthContext,
    centerId: string,
    q: { status?: string; dogId?: string; walkerId?: string; from?: string; to?: string; limit?: number },
  ) {
    this.access.center(ctx, centerId);
    const all = this.access.has(ctx, centerId, 'walk.read.all');
    const where: Prisma.WalkGroupWhereInput = {
      centerId,
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.dogId ? { dogs: { some: { dogId: q.dogId } } } : {}),
      ...(q.walkerId ? { walkerId: q.walkerId } : {}),
      ...(q.from || q.to
        ? {
            startedAt: {
              ...(q.from ? { gte: new Date(q.from) } : {}),
              ...(q.to ? { lt: new Date(q.to) } : {}),
            },
          }
        : {}),
      // Sin permiso global: solo paseos propios (no histórico de otras personas, §1.1 regla 5).
      ...(all ? {} : { walkerId: ctx.user.id }),
    };
    const walks = await this.prisma.walkGroup.findMany({
      where,
      include: walkInclude,
      orderBy: { startedAt: 'desc' },
      take: Math.min(q.limit ?? 100, 500),
    });
    const { settings } = await this.dogState.centerSettings(centerId);
    return this.toDtos(walks, settings);
  }

  async get(ctx: AuthContext, walkId: string): Promise<WalkGroupDto> {
    const w = await this.prisma.walkGroup.findUnique({ where: { id: walkId }, include: walkInclude });
    if (!w || !ctx.centers.has(w.centerId)) throw Errors.notFound('Paseo');
    if (w.walkerId !== ctx.user.id && !this.access.has(ctx, w.centerId, 'walk.read.all'))
      throw Errors.notFound('Paseo');
    const { settings } = await this.dogState.centerSettings(w.centerId);
    return (await this.toDtos([w], settings))[0]!;
  }

  /** Lista diaria priorizada (§1.1 reglas 1-3). */
  async dailyBoard(ctx: AuthContext, centerId: string, date?: string): Promise<DailyBoardDto> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const state = await this.dogState.load(centerId);
    const today = localDate(new Date(), state.center.timezone);
    const day = date ?? today;
    if (day !== today) {
      const { end } = localDayRangeUtc(day, state.center.timezone);
      state.now = new Date(Math.min(Date.now(), end.getTime() - 1));
    }
    const items = sortDailyBoard(
      state.dogs.map((d) => {
        const item = this.dogState.toListItem(d, state);
        return {
          ...item,
          daysSinceLastWalk: item.walkAge.days,
          onWalk: !!item.activeWalkId,
          unavailable: item.status !== 'PRESENT',
        };
      }),
    ).map(({ daysSinceLastWalk: _d, onWalk: _o, unavailable: _u, ...rest }, i) => ({
      ...rest,
      priorityRank: i + 1,
    }));
    const present = items.filter((i) => i.status === 'PRESENT');
    return {
      date: day,
      timezone: state.center.timezone,
      settings: {
        walkAgeBands: state.settings.walkAgeBands,
        targetWalkMinutes: state.settings.targetWalkMinutes,
      },
      items,
      totals: {
        total: present.length,
        walkedToday: present.filter((i) => i.walkAge.days === 0).length,
        onWalk: present.filter((i) => !!i.activeWalkId).length,
        pending: present.filter((i) => i.walkAge.days !== 0 && !i.activeWalkId).length,
        earlyWalk: present.filter((i) => i.needsEarlyWalk && i.walkAge.days !== 0 && !i.activeWalkId).length,
      },
    };
  }
}
