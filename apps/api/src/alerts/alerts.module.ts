import {
  Body,
  Controller,
  Get,
  Global,
  Injectable,
  Logger,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  daysSinceLastWalk,
  hhmmToMinutes,
  localDate,
  localDayRangeUtc,
  localTime,
  MEAL_AUTO_RESOLVE_NOTE,
  mealAlertKey,
  mergeCenterSettings,
  minutesBetween,
  VET_INCIDENT_TYPES,
  type CenterSettings,
  type DogHistoryDto,
  type MealShift,
  type IncidentDto,
  type VetNoticeDto,
} from '@kanimasave/shared';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AlertsService } from './alerts.service.js';
import { MediaService } from '../media/media.service.js';
import type { Center, Severity } from '../generated/prisma/client.js';

const SEVERITIES = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

class AlertPatchDto {
  @IsOptional() @IsIn(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']) state?: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  @IsOptional() @IsUUID() assignedToId?: string | null;
  /** Nota de resolución (solo se guarda al pasar a RESOLVED). */
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

/** Resolución en bloque: misma nota para todas las alertas o incidencias seleccionadas. */
class BulkResolveDto {
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(200) @ArrayUnique() @IsUUID('all', { each: true }) ids!: string[];
  @IsString() @Length(1, 2000) note!: string;
}

class ManualAlertDto {
  @IsIn(SEVERITIES) severity!: Severity;
  @IsString() @Length(3, 120) title!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsUUID() dogId?: string;
  @IsOptional() @IsString() @MaxLength(40) sceneKey?: string;
}

class VetNoticeCreateDto {
  @IsUUID() dogId!: string;
  @IsOptional() @IsBoolean() dueAfterWalk?: boolean;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

class VetNoticePatchDto {
  @IsIn(['ACKNOWLEDGED', 'COMPLETED', 'CANCELLED']) status!: 'ACKNOWLEDGED' | 'COMPLETED' | 'CANCELLED';
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

class IncidentCreateDto {
  @IsString() @Length(2, 40) type!: string;
  @IsIn(SEVERITIES) severity!: Severity;
  @IsString() @Length(3, 2000) description!: string;
  @IsOptional() @IsUUID() dogId?: string;
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @IsUUID() clientOperationId?: string;
  /** Requiere veterinario; si no se indica, se deduce del tipo (lesión, mordedura, pelea). */
  @IsOptional() @IsBoolean() needsVet?: boolean;
}

class IncidentPatchDto {
  @IsOptional() @IsIn(['OPEN', 'IN_PROGRESS', 'RESOLVED']) status?: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  @IsOptional() @IsUUID() assignedToId?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) resolution?: string;
}

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;

@Injectable()
export class OperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
    private readonly realtime: RealtimeService,
    private readonly media: MediaService,
  ) {}

  private async boxSceneKey(dogId: string): Promise<string | null> {
    const loc = await this.prisma.dogLocation.findFirst({
      where: { dogId, validTo: null },
      include: { location: true },
    });
    return loc?.location.sceneKey ?? null;
  }

  /* ---------------------------------------------------- veterinaria */

  async vetNotices(ctx: AuthContext, centerId: string, status?: string): Promise<VetNoticeDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const withNotes = this.access.has(ctx, centerId, 'dog.read.health');
    const rows = await this.prisma.vetNotice.findMany({
      where: {
        centerId,
        ...(status ? { status: status as never } : { status: { in: ['PENDING', 'ACKNOWLEDGED'] } }),
      },
      include: { dog: { include: { locations: { where: { validTo: null }, include: { location: true } } } } },
      orderBy: { requestedAt: 'desc' },
      take: 200,
    });
    const users = await this.prisma.user.findMany({
      where: {
        id: { in: rows.flatMap((r) => [r.requestedById, r.fulfilledById]).filter((x): x is string => !!x) },
      },
    });
    const um = new Map(users.map((u) => [u.id, { id: u.id, displayName: fullName(u) }]));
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
      // Texto veterinario solo para dog.read.health; nunca en la respuesta HTTP de voluntariado.
      note: withNotes ? r.note : null,
    }));
  }

  async createVetNotice(ctx: AuthContext, centerId: string, dto: VetNoticeCreateDto) {
    this.access.require(ctx, centerId, 'vet.notice.create');
    const dog = await this.prisma.dog.findFirst({ where: { id: dto.dogId, centerId, deletedAt: null } });
    if (!dog) throw Errors.notFound('Perro');
    const n = await this.prisma.vetNotice.create({
      data: {
        centerId,
        dogId: dog.id,
        requestedById: ctx.user.id,
        dueAfterWalk: dto.dueAfterWalk ?? true,
        note: dto.note ?? null,
      },
    });
    await this.alerts.raise({
      centerId,
      kind: 'VET_PENDING',
      severity: 'MEDIUM',
      title: `Revisión pendiente · ${dog.name}`,
      entityType: 'VetNotice',
      entityId: n.id,
      dogId: dog.id,
      sceneKey: await this.boxSceneKey(dog.id),
      dedupeKey: `vet:${n.id}`,
    });
    await this.audit.log(ctx, {
      action: 'vet.notice.create',
      entity: 'VetNotice',
      entityId: n.id,
      centerId,
      after: { dogId: dog.id, dueAfterWalk: n.dueAfterWalk },
    });
    this.realtime.emit(centerId, 'vet.updated', n.id);
    this.realtime.emit(centerId, 'dog.updated', dog.id);
    return { id: n.id };
  }

  async patchVetNotice(ctx: AuthContext, id: string, dto: VetNoticePatchDto) {
    const n = await this.prisma.vetNotice.findUnique({ where: { id } });
    if (!n || !ctx.centers.has(n.centerId)) throw Errors.notFound('Aviso');
    this.access.require(ctx, n.centerId, 'vet.notice.fulfill');
    const done = dto.status === 'COMPLETED' || dto.status === 'CANCELLED';
    await this.prisma.vetNotice.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.note ? { note: dto.note } : {}),
        ...(done ? { fulfilledById: ctx.user.id, fulfilledAt: new Date() } : {}),
      },
    });
    if (done) await this.alerts.resolveByKey(n.centerId, `vet:${id}`, ctx);
    await this.audit.log(ctx, {
      action: 'vet.notice.update',
      entity: 'VetNotice',
      entityId: id,
      centerId: n.centerId,
      before: { status: n.status },
      after: { status: dto.status },
    });
    this.realtime.emit(n.centerId, 'vet.updated', id);
    this.realtime.emit(n.centerId, 'dog.updated', n.dogId);
    return { ok: true };
  }

  /* --------------------------------------------------- incidencias */

  private incidentDto(i: {
    id: string;
    type: string;
    severity: Severity;
    description: string;
    status: string;
    dogId: string | null;
    walkGroupId: string | null;
    occurredAt: Date;
    resolvedAt: Date | null;
    needsVet: boolean;
    vetReviewedAt: Date | null;
    dog: { name: string } | null;
    reportedBy: { id: string; firstName: string; lastName: string };
    assignedTo: { id: string; firstName: string; lastName: string } | null;
  }): IncidentDto {
    return {
      id: i.id,
      type: i.type,
      severity: i.severity,
      description: i.description,
      status: i.status as IncidentDto['status'],
      dogId: i.dogId,
      dogName: i.dog?.name ?? null,
      walkGroupId: i.walkGroupId,
      reportedBy: { id: i.reportedBy.id, displayName: fullName(i.reportedBy) },
      assignedTo: i.assignedTo ? { id: i.assignedTo.id, displayName: fullName(i.assignedTo) } : null,
      occurredAt: i.occurredAt.toISOString(),
      resolvedAt: i.resolvedAt?.toISOString() ?? null,
      needsVet: i.needsVet,
      vetReviewedAt: i.vetReviewedAt?.toISOString() ?? null,
      // El detalle de la revisión se consulta en la agenda veterinaria (con `dog.read.health`).
      vetReviewedBy: null,
      vetOutcome: null,
    };
  }

  async incidents(ctx: AuthContext, centerId: string, status?: string): Promise<IncidentDto[]> {
    const c = this.access.center(ctx, centerId);
    const seeAll = c.permissions.has('incident.resolve') || c.permissions.has('walk.read.all');
    const rows = await this.prisma.incident.findMany({
      where: {
        centerId,
        ...(status ? { status: status as never } : {}),
        ...(seeAll ? {} : { OR: [{ reportedById: ctx.user.id }, { assignedToId: ctx.user.id }] }),
      },
      include: { dog: { select: { name: true } }, reportedBy: true, assignedTo: true },
      orderBy: { occurredAt: 'desc' },
      take: 200,
    });
    const counts = await this.media.evidenceCounts(rows.map((r) => r.id));
    return rows.map((r) => ({ ...this.incidentDto(r), evidenceCount: counts.get(r.id) ?? 0 }));
  }

  incidentEvidence(ctx: AuthContext, id: string) {
    return this.media.incidentEvidence(ctx, id);
  }

  async createIncident(ctx: AuthContext, centerId: string, dto: IncidentCreateDto, walkGroupId?: string) {
    this.access.require(ctx, centerId, 'incident.create');
    let dogName: string | null = null;
    if (dto.dogId) {
      const dog = await this.prisma.dog.findFirst({ where: { id: dto.dogId, centerId, deletedAt: null } });
      if (!dog) throw Errors.notFound('Perro');
      dogName = dog.name;
    }
    if (dto.clientOperationId) {
      const prior = await this.prisma.syncOperation.findUnique({ where: { id: dto.clientOperationId } });
      if (prior) return prior.result as { id: string };
    }
    const inc = await this.prisma.$transaction(async (tx) => {
      const i = await tx.incident.create({
        data: {
          centerId,
          walkGroupId: walkGroupId ?? null,
          dogId: dto.dogId ?? null,
          type: dto.type,
          severity: dto.severity,
          description: dto.description,
          needsVet: dto.needsVet ?? (!!dto.dogId && VET_INCIDENT_TYPES.includes(dto.type)),
          reportedById: ctx.user.id,
          occurredAt: dto.occurredAt
            ? new Date(Math.min(Date.parse(dto.occurredAt), Date.now()))
            : new Date(),
        },
      });
      if (dto.clientOperationId) {
        await tx.syncOperation.create({
          data: {
            id: dto.clientOperationId,
            centerId,
            actorId: ctx.user.id,
            deviceId: ctx.deviceId,
            opType: 'INCIDENT_CREATE',
            entityId: i.id,
            requestHash: 'incident',
            status: 'APPLIED',
            result: { id: i.id },
          },
        });
      }
      await this.audit.log(
        ctx,
        {
          action: 'incident.create',
          entity: 'Incident',
          entityId: i.id,
          centerId,
          after: { type: dto.type, severity: dto.severity, dogId: dto.dogId ?? null, walkGroupId },
        },
        tx,
      );
      return i;
    });
    await this.alerts.raise({
      centerId,
      kind: 'INCIDENT',
      severity: dto.severity,
      title: `${dogName ? `${dogName} · ` : ''}${dto.type}`,
      description: dto.description.slice(0, 300),
      entityType: 'Incident',
      entityId: inc.id,
      dogId: dto.dogId ?? null,
      sceneKey: dto.dogId ? await this.boxSceneKey(dto.dogId) : null,
      dedupeKey: `incident:${inc.id}`,
    });
    if (dto.dogId) this.realtime.emit(centerId, 'dog.updated', dto.dogId);
    return { id: inc.id };
  }

  async createWalkIncident(ctx: AuthContext, walkId: string, dto: IncidentCreateDto) {
    const w = await this.prisma.walkGroup.findUnique({ where: { id: walkId }, include: { dogs: true } });
    if (!w || !ctx.centers.has(w.centerId)) throw Errors.notFound('Paseo');
    if (dto.dogId && !w.dogs.some((d) => d.dogId === dto.dogId))
      throw Errors.invalid('DOG_NOT_IN_WALK', 'El perro no pertenece a esta salida.');
    return this.createIncident(ctx, w.centerId, dto, walkId);
  }

  async patchIncident(ctx: AuthContext, id: string, dto: IncidentPatchDto) {
    const i = await this.prisma.incident.findUnique({ where: { id } });
    if (!i || !ctx.centers.has(i.centerId)) throw Errors.notFound('Incidencia');
    const canResolve = this.access.has(ctx, i.centerId, 'incident.resolve');
    const own = i.reportedById === ctx.user.id || i.assignedToId === ctx.user.id;
    if (!canResolve && !own) throw Errors.forbidden();
    if (dto.assignedToId !== undefined && !canResolve)
      throw Errors.forbidden('Solo coordinación asigna incidencias.');
    const resolved = dto.status === 'RESOLVED';
    await this.prisma.incident.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId } : {}),
        ...(dto.resolution ? { resolution: dto.resolution } : {}),
        ...(resolved ? { resolvedAt: new Date() } : {}),
      },
    });
    if (resolved)
      await this.alerts.resolveByKey(i.centerId, `incident:${id}`, ctx, undefined, dto.resolution);
    if (dto.assignedToId !== undefined) {
      await this.prisma.alert.updateMany({
        where: { centerId: i.centerId, dedupeKey: `incident:${id}`, state: { not: 'RESOLVED' } },
        data: { assignedToId: dto.assignedToId },
      });
      await this.prisma.trackingTask.updateMany({
        where: {
          centerId: i.centerId,
          stage: { not: 'DONE' },
          alert: { dedupeKey: `incident:${id}`, state: { not: 'RESOLVED' } },
        },
        data: { assignedToId: dto.assignedToId },
      });
    }
    await this.audit.log(ctx, {
      action: 'incident.update',
      entity: 'Incident',
      entityId: id,
      centerId: i.centerId,
      before: { status: i.status, assignedToId: i.assignedToId },
      after: dto,
    });
    return { ok: true };
  }

  /**
   * Resuelve en bloque las incidencias abiertas indicadas (coordinación/administración). Cada una
   * pasa por `patchIncident`: misma auditoría, alerta asociada y seguimiento que una a una.
   */
  async resolveIncidents(ctx: AuthContext, centerId: string, dto: BulkResolveDto) {
    this.access.require(ctx, centerId, 'incident.resolve');
    const rows = await this.prisma.incident.findMany({
      where: { id: { in: dto.ids }, centerId, status: { not: 'RESOLVED' } },
      select: { id: true },
    });
    const resolution = dto.note.trim();
    for (const r of rows) await this.patchIncident(ctx, r.id, { status: 'RESOLVED', resolution });
    return { resolved: rows.length };
  }

  /* ------------------------------------------------ historial perro */

  /**
   * Incidencias, alertas y avisos veterinarios del perro a lo largo del tiempo (abiertos y
   * cerrados). Aplica la misma visibilidad que los listados del centro y cuenta lo oculto.
   */
  async dogHistory(ctx: AuthContext, dogId: string): Promise<DogHistoryDto> {
    const dog = await this.prisma.dog.findFirst({ where: { id: dogId, deletedAt: null } });
    if (!dog || !ctx.centers.has(dog.centerId)) throw Errors.notFound('Perro');
    const centerId = dog.centerId;
    this.access.require(ctx, centerId, 'dog.read.basic');
    const perms = this.access.permissions(ctx, centerId);
    const seeAllIncidents = perms.has('incident.resolve') || perms.has('walk.read.all');
    const canManageAlerts = perms.has('alert.manage');
    const withNotes = perms.has('dog.read.health');
    const LIMIT = 200;

    const [incidents, alerts, notices] = await Promise.all([
      this.prisma.incident.findMany({
        where: { centerId, dogId },
        include: { dog: { select: { name: true } }, reportedBy: true, assignedTo: true },
        orderBy: { occurredAt: 'desc' },
        take: LIMIT,
      }),
      this.prisma.alert.findMany({
        // INCIDENT y VET_PENDING son el reflejo de una incidencia o un aviso: ya figuran como tales.
        where: { centerId, dogId, kind: { notIn: ['INCIDENT', 'VET_PENDING'] } },
        orderBy: { createdAt: 'desc' },
        take: LIMIT,
      }),
      this.prisma.vetNotice.findMany({
        where: { centerId, dogId },
        include: {
          dog: { include: { locations: { where: { validTo: null }, include: { location: true } } } },
        },
        orderBy: { requestedAt: 'desc' },
        take: LIMIT,
      }),
    ]);

    const visibleIncidents = seeAllIncidents
      ? incidents
      : incidents.filter((i) => i.reportedById === ctx.user.id || i.assignedToId === ctx.user.id);
    const PUBLIC_KINDS: string[] = ['DAYS_WITHOUT_WALK', 'WALK_TOO_LONG', 'VET_PENDING', 'MEAL_MISSED'];
    const visibleAlerts = canManageAlerts
      ? alerts
      : alerts.filter((a) => a.assignedToId === ctx.user.id || PUBLIC_KINDS.includes(a.kind));

    const users = await this.prisma.user.findMany({
      where: {
        id: {
          in: notices.flatMap((r) => [r.requestedById, r.fulfilledById]).filter((x): x is string => !!x),
        },
      },
    });
    const um = new Map(users.map((u) => [u.id, { id: u.id, displayName: fullName(u) }]));
    const vetNotices: VetNoticeDto[] = notices.map((r) => ({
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
    if (withNotes && notices.some((n) => n.note))
      await this.audit.log(ctx, { action: 'dog.read.health', entity: 'Dog', entityId: dogId, centerId });

    return {
      incidents: visibleIncidents.map((i) => this.incidentDto(i)),
      alerts: await this.alerts.toDto(visibleAlerts),
      vetNotices,
      hiddenCount: incidents.length - visibleIncidents.length + (alerts.length - visibleAlerts.length),
    };
  }

  /* -------------------------------------------------------- alertas */

  async listAlerts(ctx: AuthContext, centerId: string, state?: string) {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const canManage = this.access.has(ctx, centerId, 'alert.manage');
    const where = {
      centerId,
      ...(state === 'ALL' ? {} : state ? { state: state as never } : { state: { not: 'RESOLVED' as const } }),
      ...(canManage
        ? {}
        : {
            OR: [
              { assignedToId: ctx.user.id },
              { kind: { in: ['DAYS_WITHOUT_WALK', 'WALK_TOO_LONG', 'VET_PENDING', 'MEAL_MISSED'] as never } },
            ],
          }),
    };
    const rows = await this.prisma.alert.findMany({ where, orderBy: [{ createdAt: 'desc' }], take: 300 });
    const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
    rows.sort(
      (a, b) => order[a.severity] - order[b.severity] || b.createdAt.getTime() - a.createdAt.getTime(),
    );
    return this.alerts.toDto(rows);
  }

  async patchAlert(ctx: AuthContext, id: string, dto: AlertPatchDto) {
    const a = await this.prisma.alert.findUnique({ where: { id } });
    if (!a || !ctx.centers.has(a.centerId)) throw Errors.notFound('Alerta');
    const canManage = this.access.has(ctx, a.centerId, 'alert.manage');
    if (!canManage && a.assignedToId !== ctx.user.id) throw Errors.forbidden();
    if (dto.assignedToId !== undefined && !canManage)
      throw Errors.forbidden('Solo coordinación asigna alertas.');
    const resolved = dto.state === 'RESOLVED' && a.state !== 'RESOLVED';
    const upd = await this.prisma.alert.update({
      where: { id },
      data: {
        ...(dto.state ? { state: dto.state } : {}),
        ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId } : {}),
        ...(resolved
          ? { resolvedAt: new Date(), resolvedById: ctx.user.id, resolutionNote: dto.note?.trim() || null }
          : {}),
      },
    });
    // La tarea de seguimiento acompaña a la alerta: mismo responsable y cierre al resolverse.
    if (dto.assignedToId !== undefined)
      await this.prisma.trackingTask.updateMany({
        where: { alertId: id, stage: { not: 'DONE' } },
        data: { assignedToId: dto.assignedToId },
      });
    if (resolved) await this.alerts.closeTracking(a.centerId, [id], ctx.user.id);
    await this.audit.log(ctx, {
      action: 'alert.update',
      entity: 'Alert',
      entityId: id,
      centerId: a.centerId,
      before: { state: a.state, assignedToId: a.assignedToId },
      after: dto,
    });
    this.realtime.emit(a.centerId, resolved ? 'alert.resolved' : 'alert.created', id);
    return (await this.alerts.toDto([upd]))[0];
  }

  /**
   * Resuelve en bloque las alertas abiertas indicadas. Cada una pasa por `patchAlert`: queda
   * quién la resolvió, la nota, la auditoría y el cierre de su tarea de seguimiento.
   */
  async resolveAlerts(ctx: AuthContext, centerId: string, dto: BulkResolveDto) {
    this.access.require(ctx, centerId, 'alert.manage');
    const rows = await this.prisma.alert.findMany({
      where: { id: { in: dto.ids }, centerId, state: { not: 'RESOLVED' } },
      select: { id: true },
    });
    const note = dto.note.trim();
    for (const r of rows) await this.patchAlert(ctx, r.id, { state: 'RESOLVED', note });
    return { resolved: rows.length };
  }

  async manualAlert(ctx: AuthContext, centerId: string, dto: ManualAlertDto) {
    this.access.require(ctx, centerId, 'alert.manage');
    const a = await this.alerts.raise({
      centerId,
      kind: 'MANUAL',
      severity: dto.severity,
      title: dto.title,
      description: dto.description ?? null,
      entityType: dto.dogId ? 'Dog' : 'Center',
      entityId: dto.dogId ?? centerId,
      dogId: dto.dogId ?? null,
      sceneKey: dto.sceneKey ?? (dto.dogId ? await this.boxSceneKey(dto.dogId) : null),
    });
    await this.audit.log(ctx, {
      action: 'alert.manual',
      entity: 'Alert',
      entityId: a?.id ?? null,
      centerId,
      after: dto,
    });
    return a ? (await this.alerts.toDto([a]))[0] : null;
  }
}

const MEAL_SHIFTS: MealShift[] = ['MORNING', 'MIDDAY', 'EVENING'];
const SHIFT_NAME: Record<MealShift, string> = { MORNING: 'mañana', MIDDAY: 'mediodía', EVENING: 'tarde' };

/**
 * Reglas automáticas (§9): paseo abierto demasiado tiempo, días sin paseo y comida de un turno sin
 * registrar pasado el margen configurado en el comedor. No infiere salud.
 */
@Injectable()
export class AlertsScheduler {
  private readonly logger = new Logger('AlertsScheduler');
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.run();
    } catch (e) {
      this.logger.error(`Fallo en reglas de alertas: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  async run(now = new Date()): Promise<void> {
    const centers = await this.prisma.center.findMany({ where: { active: true } });
    for (const c of centers) {
      const s = mergeCenterSettings(c.settings);
      await this.mealAlerts(c, s, now);
      const active = await this.prisma.walkGroup.findMany({
        where: { centerId: c.id, status: 'ACTIVE' },
        include: { walker: true, dogs: { include: { dog: { select: { name: true } } } } },
      });
      for (const w of active) {
        const mins = minutesBetween(w.startedAt, now);
        if (mins < s.longWalkMinutes) continue;
        const abandoned = mins >= s.abandonedWalkMinutes;
        await this.alerts.raise({
          centerId: c.id,
          kind: 'WALK_TOO_LONG',
          severity: abandoned ? 'HIGH' : 'MEDIUM',
          title: `${abandoned ? 'Paseo sin cerrar' : 'Paseo largo'} · ${w.dogs.map((d) => d.dog.name).join(', ')}`,
          description:
            `${fullName(w.walker)} · ${mins} min. ${abandoned ? 'Revisar y corregir si quedó abierto por error.' : ''}`.trim(),
          entityType: 'WalkGroup',
          entityId: w.id,
          dogId: w.dogs[0]?.dogId ?? null,
          dedupeKey: `walk-long:${w.id}`,
        });
      }
      const dogs = await this.prisma.dog.findMany({
        where: { centerId: c.id, status: 'PRESENT', deletedAt: null, activeWalk: null },
        select: {
          id: true,
          name: true,
          createdAt: true,
          locations: { where: { validTo: null }, include: { location: true } },
        },
      });
      if (!dogs.length) continue;
      const last = await this.prisma.$queryRaw<{ dogId: string; last: Date }[]>`
        SELECT wd."dogId" AS "dogId", max(wg."endedAt") AS "last" FROM "WalkDog" wd
        JOIN "WalkGroup" wg ON wg."id" = wd."walkGroupId"
        WHERE wg."centerId" = ${c.id}::uuid AND wg."status" = 'COMPLETED' GROUP BY wd."dogId"`;
      const lm = new Map(last.map((r) => [r.dogId, new Date(r.last)]));
      for (const d of dogs) {
        const days = daysSinceLastWalk(lm.get(d.id) ?? d.createdAt, now, c.timezone);
        if (days === null || days < s.alertDaysWithoutWalk) continue;
        const loc = d.locations[0]?.location;
        await this.alerts.raise({
          centerId: c.id,
          kind: 'DAYS_WITHOUT_WALK',
          severity: days >= s.alertDaysWithoutWalk + 2 ? 'HIGH' : 'MEDIUM',
          title: `${loc ? `${loc.code} · ` : ''}${d.name} · ${days} días sin paseo`,
          entityType: 'Dog',
          entityId: d.id,
          dogId: d.id,
          sceneKey: loc?.sceneKey ?? null,
          dedupeKey: `days:${d.id}`,
        });
      }
    }
  }

  /**
   * Turnos de hoy cuya hora + margen ya ha pasado: alerta por cada perro que come en ese turno y no
   * tiene ración registrada (o consta que no ha comido). Pasado el margen de incidencia, la alerta
   * escala a gravedad alta. Se resuelve sola al registrar la ración; si alguien la resuelve a mano,
   * no se vuelve a abrir ese día.
   */
  async mealAlerts(c: Center, s: CenterSettings, now: Date): Promise<void> {
    const alertAfter = s.mealAlertMinutes;
    if (alertAfter === null) return;
    const tz = c.timezone;
    const today = localDate(now, tz);
    const nowMin = hhmmToMinutes(localTime(now, tz)) ?? 0;
    const due = MEAL_SHIFTS.flatMap((shift) => {
      const at = hhmmToMinutes(s.mealShiftTimes[shift]);
      return at !== null && nowMin - at >= alertAfter ? [{ shift, at, late: nowMin - at }] : [];
    });
    if (!due.length) return;
    const [dogs, records, closed] = await Promise.all([
      this.prisma.dog.findMany({
        where: {
          centerId: c.id,
          status: 'PRESENT',
          deletedAt: null,
          mealShifts: { hasSome: due.map((d) => d.shift) },
        },
        select: {
          id: true,
          name: true,
          createdAt: true,
          mealShifts: true,
          locations: { where: { validTo: null }, include: { location: true } },
        },
      }),
      this.prisma.feedingRecord.findMany({
        where: {
          centerId: c.id,
          day: new Date(`${today}T00:00:00Z`),
          shift: { in: due.map((d) => d.shift) },
        },
        select: { dogId: true, shift: true, intake: true },
      }),
      // Alertas de comida de hoy resueltas a mano: no se reabren.
      this.prisma.alert.findMany({
        where: {
          centerId: c.id,
          kind: 'MEAL_MISSED',
          state: 'RESOLVED',
          dedupeKey: { endsWith: `:${today}` },
          NOT: { resolutionNote: MEAL_AUTO_RESOLVE_NOTE },
        },
        select: { dedupeKey: true },
      }),
    ]);
    const rec = new Map(records.map((r) => [`${r.dogId}:${r.shift}`, r]));
    const dismissed = new Set(closed.map((a) => a.dedupeKey));
    const dayStart = localDayRangeUtc(today, tz).start.getTime();
    for (const { shift, at, late } of due) {
      const shiftAt = new Date(dayStart + at * 60_000);
      const escalated = s.mealIncidentMinutes !== null && late >= s.mealIncidentMinutes;
      for (const d of dogs) {
        // Llegó al centro después de la hora del turno: no se le reclama esa comida.
        if (!d.mealShifts.includes(shift) || d.createdAt > shiftAt) continue;
        const r = rec.get(`${d.id}:${shift}`);
        if (r && r.intake !== 'NONE') continue;
        const key = mealAlertKey(d.id, shift, today);
        if (dismissed.has(key)) continue;
        const loc = d.locations[0]?.location;
        const what = r ? 'no ha comido' : 'comida sin registrar';
        await this.alerts.raise({
          centerId: c.id,
          kind: 'MEAL_MISSED',
          severity: escalated ? 'HIGH' : 'MEDIUM',
          title: `${escalated ? 'Incidencia · ' : ''}${loc ? `${loc.code} · ` : ''}${d.name} · ${what} (turno de ${SHIFT_NAME[shift]})`,
          description: `Turno de ${SHIFT_NAME[shift]} a las ${s.mealShiftTimes[shift]}. Margen de alerta: ${alertAfter} min${
            s.mealIncidentMinutes !== null ? `; incidencia: ${s.mealIncidentMinutes} min` : ''
          }.`,
          entityType: 'Dog',
          entityId: d.id,
          dogId: d.id,
          sceneKey: loc?.sceneKey ?? null,
          dedupeKey: key,
        });
      }
    }
  }
}

@Controller()
export class OperationsController {
  constructor(private readonly ops: OperationsService) {}

  @Get('centers/:centerId/alerts')
  alerts(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('state') state?: string,
  ) {
    return this.ops.listAlerts(ctx, centerId, state);
  }

  @Post('centers/:centerId/alerts')
  manual(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: ManualAlertDto,
  ) {
    return this.ops.manualAlert(ctx, centerId, dto);
  }

  @Post('centers/:centerId/alerts/resolve')
  resolveAlerts(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: BulkResolveDto,
  ) {
    return this.ops.resolveAlerts(ctx, centerId, dto);
  }

  @Post('centers/:centerId/incidents/resolve')
  resolveIncidents(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: BulkResolveDto,
  ) {
    return this.ops.resolveIncidents(ctx, centerId, dto);
  }

  @Patch('alerts/:id')
  patchAlert(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AlertPatchDto) {
    return this.ops.patchAlert(ctx, id, dto);
  }

  @Get('dogs/:id/history')
  dogHistory(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.ops.dogHistory(ctx, id);
  }

  @Get('centers/:centerId/vet-notices')
  vet(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('status') status?: string,
  ) {
    return this.ops.vetNotices(ctx, centerId, status);
  }

  @Post('centers/:centerId/vet-notices')
  createVet(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: VetNoticeCreateDto,
  ) {
    return this.ops.createVetNotice(ctx, centerId, dto);
  }

  @Patch('vet-notices/:id')
  patchVet(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VetNoticePatchDto) {
    return this.ops.patchVetNotice(ctx, id, dto);
  }

  @Get('centers/:centerId/incidents')
  incidents(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('status') status?: string,
  ) {
    return this.ops.incidents(ctx, centerId, status);
  }

  @Post('centers/:centerId/incidents')
  createIncident(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: IncidentCreateDto,
  ) {
    return this.ops.createIncident(ctx, centerId, dto);
  }

  @Post('walks/:id/incidents')
  walkIncident(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IncidentCreateDto,
  ) {
    return this.ops.createWalkIncident(ctx, id, dto);
  }

  /** Evidencias (fotos) de una incidencia: URLs firmadas de corta duración. */
  @Get('incidents/:id/evidence')
  incidentEvidence(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.ops.incidentEvidence(ctx, id);
  }

  @Patch('incidents/:id')
  patchIncident(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IncidentPatchDto,
  ) {
    return this.ops.patchIncident(ctx, id, dto);
  }
}

@Global()
@Module({
  providers: [AlertsService, OperationsService, AlertsScheduler],
  controllers: [OperationsController],
  exports: [AlertsService, OperationsService, AlertsScheduler],
})
export class AlertsModule {}
