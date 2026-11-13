import { Body, Controller, Get, Injectable, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { TrackingStage, TrackingTaskDto } from '@kanimasave/shared';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { AccessService } from '../access/access.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { AuditService } from '../audit/audit.service.js';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';
import type { Prisma } from '../generated/prisma/client.js';

const STAGES = ['TODO', 'IN_PROGRESS', 'WAITING', 'DONE'] as const;
/** Tareas resueltas que se siguen mostrando en el tablero (las más recientes). */
const DONE_LIMIT = 40;

class TrackingPatchDto {
  @IsOptional() @IsIn(STAGES) stage?: TrackingStage;
  @IsOptional() @IsNumber() position?: number;
  @IsOptional() @IsUUID() assignedToId?: string | null;
  /** Nota que acompaña al movimiento (p. ej. nota de cierre al pasar a «Resuelta»). */
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

class TrackingNoteCreateDto {
  @IsString() @Length(1, 2000) body!: string;
}

const taskInclude = {
  alert: {
    select: {
      title: true,
      description: true,
      severity: true,
      kind: true,
      state: true,
      dogId: true,
      sceneKey: true,
    },
  },
  notes: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.TrackingTaskInclude;
type TaskRow = Prisma.TrackingTaskGetPayload<{ include: typeof taskInclude }>;

/**
 * Tablero «Seguimientos» (kanban): cada alerta asignada puede convertirse en una tarea que
 * recorre Por hacer → En curso → En espera → Resuelta. Llevarla a «Resuelta» resuelve la alerta
 * y viceversa (ver `AlertsService.closeTracking`).
 */
@Injectable()
export class TrackingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
    private readonly realtime: RealtimeService,
  ) {}

  private async toDto(rows: TaskRow[]): Promise<TrackingTaskDto[]> {
    const userIds = new Set<string>();
    const dogIds = new Set<string>();
    for (const r of rows) {
      if (r.assignedToId) userIds.add(r.assignedToId);
      userIds.add(r.createdById);
      for (const n of r.notes) if (n.authorId) userIds.add(n.authorId);
      if (r.alert.dogId) dogIds.add(r.alert.dogId);
    }
    const [users, dogs] = await Promise.all([
      userIds.size
        ? this.prisma.user.findMany({
            where: { id: { in: [...userIds] } },
            select: { id: true, firstName: true, lastName: true },
          })
        : [],
      dogIds.size
        ? this.prisma.dog.findMany({ where: { id: { in: [...dogIds] } }, select: { id: true, name: true } })
        : [],
    ]);
    const um = new Map(users.map((u) => [u.id, { id: u.id, displayName: `${u.firstName} ${u.lastName}` }]));
    const dm = new Map(dogs.map((d) => [d.id, d.name]));
    const user = (id: string | null) => (id ? (um.get(id) ?? null) : null);
    return rows.map((r) => ({
      id: r.id,
      alertId: r.alertId,
      stage: r.stage,
      position: r.position,
      title: r.alert.title,
      description: r.alert.description,
      severity: r.alert.severity,
      kind: r.alert.kind,
      alertState: r.alert.state,
      dogId: r.alert.dogId,
      dogName: r.alert.dogId ? (dm.get(r.alert.dogId) ?? null) : null,
      sceneKey: r.alert.sceneKey,
      assignedTo: user(r.assignedToId),
      createdBy: user(r.createdById),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
      notes: r.notes.map((n) => ({
        id: n.id,
        author: user(n.authorId),
        body: n.body,
        toStage: n.toStage,
        createdAt: n.createdAt.toISOString(),
      })),
    }));
  }

  private async one(id: string): Promise<TrackingTaskDto> {
    const row = await this.prisma.trackingTask.findUniqueOrThrow({ where: { id }, include: taskInclude });
    return (await this.toDto([row]))[0];
  }

  /** Gestión (alert.manage) o la persona responsable de la tarea. */
  private async editable(ctx: AuthContext, id: string) {
    const t = await this.prisma.trackingTask.findUnique({ where: { id } });
    if (!t || !ctx.centers.has(t.centerId)) throw Errors.notFound('Seguimiento');
    const canManage = this.access.has(ctx, t.centerId, 'alert.manage');
    if (!canManage && t.assignedToId !== ctx.user.id && t.createdById !== ctx.user.id)
      throw Errors.forbidden();
    return { t, canManage };
  }

  async list(ctx: AuthContext, centerId: string): Promise<TrackingTaskDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const canManage = this.access.has(ctx, centerId, 'alert.manage');
    const scope: Prisma.TrackingTaskWhereInput = canManage
      ? { centerId }
      : { centerId, OR: [{ assignedToId: ctx.user.id }, { createdById: ctx.user.id }] };
    const [active, done] = await Promise.all([
      this.prisma.trackingTask.findMany({
        where: { ...scope, stage: { not: 'DONE' } },
        include: taskInclude,
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.trackingTask.findMany({
        where: { ...scope, stage: 'DONE' },
        include: taskInclude,
        orderBy: [{ completedAt: 'desc' }],
        take: DONE_LIMIT,
      }),
    ]);
    return this.toDto([...active, ...done]);
  }

  /** «Hacer seguimiento»: crea la tarea de una alerta ya asignada (idempotente). */
  async createFromAlert(ctx: AuthContext, alertId: string): Promise<TrackingTaskDto> {
    const a = await this.prisma.alert.findUnique({ where: { id: alertId }, include: { trackingTask: true } });
    if (!a || !ctx.centers.has(a.centerId)) throw Errors.notFound('Alerta');
    const canManage = this.access.has(ctx, a.centerId, 'alert.manage');
    if (!canManage && a.assignedToId !== ctx.user.id) throw Errors.forbidden();
    if (a.trackingTask) return this.one(a.trackingTask.id);
    if (a.state === 'RESOLVED')
      throw Errors.conflict('ALERT_ALREADY_RESOLVED', 'La alerta ya está resuelta.');
    if (!a.assignedToId)
      throw Errors.invalid('ALERT_UNASSIGNED', 'Asigne la alerta a una persona antes de hacer seguimiento.');
    const first = await this.prisma.trackingTask.aggregate({
      where: { centerId: a.centerId, stage: 'TODO' },
      _min: { position: true },
    });
    const task = await this.prisma.$transaction(async (tx) => {
      const t = await tx.trackingTask.create({
        data: {
          centerId: a.centerId,
          alertId: a.id,
          assignedToId: a.assignedToId,
          createdById: ctx.user.id,
          position: (first._min.position ?? 1) - 1,
          notes: { create: { authorId: ctx.user.id, toStage: 'TODO' } },
        },
      });
      if (a.state === 'OPEN') await tx.alert.update({ where: { id: a.id }, data: { state: 'ACKNOWLEDGED' } });
      await this.audit.log(
        ctx,
        {
          action: 'tracking.create',
          entity: 'TrackingTask',
          entityId: t.id,
          centerId: a.centerId,
          after: { alertId: a.id },
        },
        tx,
      );
      return t;
    });
    this.realtime.emit(a.centerId, 'tracking.updated', task.id);
    this.realtime.emit(a.centerId, 'alert.created', a.id);
    return this.one(task.id);
  }

  async patch(ctx: AuthContext, id: string, dto: TrackingPatchDto): Promise<TrackingTaskDto> {
    const { t, canManage } = await this.editable(ctx, id);
    if (t.stage === 'DONE')
      throw Errors.conflict('TRACKING_CLOSED', 'El seguimiento está cerrado: la alerta ya se resolvió.');
    if (dto.assignedToId !== undefined && !canManage)
      throw Errors.forbidden('Solo coordinación reasigna seguimientos.');
    if (dto.assignedToId) {
      const member = await this.prisma.membership.findFirst({
        where: { userId: dto.assignedToId, centerId: t.centerId, active: true },
      });
      if (!member) throw Errors.notFound('Persona');
    }
    const moved = dto.stage !== undefined && dto.stage !== t.stage;
    const done = moved && dto.stage === 'DONE';
    await this.prisma.$transaction(async (tx) => {
      await tx.trackingTask.update({
        where: { id },
        data: {
          ...(dto.stage ? { stage: dto.stage } : {}),
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId } : {}),
          ...(done ? { completedAt: new Date() } : {}),
        },
      });
      // Marcas de tiempo explícitas: el movimiento siempre precede a su nota en el historial.
      const at = Date.now();
      if (moved)
        await tx.trackingNote.create({
          data: { taskId: id, authorId: ctx.user.id, toStage: dto.stage, createdAt: new Date(at) },
        });
      const body = dto.note?.trim();
      if (body)
        await tx.trackingNote.create({
          data: { taskId: id, authorId: ctx.user.id, body, createdAt: new Date(at + 1) },
        });
      if (dto.assignedToId !== undefined)
        await tx.alert.update({ where: { id: t.alertId }, data: { assignedToId: dto.assignedToId } });
      if (done) {
        await tx.alert.updateMany({
          where: { id: t.alertId, state: { not: 'RESOLVED' } },
          data: { state: 'RESOLVED', resolvedAt: new Date(), resolvedById: ctx.user.id },
        });
      } else if (moved) {
        await tx.alert.updateMany({
          where: { id: t.alertId, state: 'OPEN' },
          data: { state: 'ACKNOWLEDGED' },
        });
      }
      if (moved || dto.assignedToId !== undefined)
        await this.audit.log(
          ctx,
          {
            action: 'tracking.update',
            entity: 'TrackingTask',
            entityId: id,
            centerId: t.centerId,
            before: { stage: t.stage, assignedToId: t.assignedToId },
            after: { stage: dto.stage, assignedToId: dto.assignedToId },
          },
          tx,
        );
    });
    this.realtime.emit(t.centerId, 'tracking.updated', id);
    if (done) this.realtime.emit(t.centerId, 'alert.resolved', t.alertId);
    else if (moved || dto.assignedToId !== undefined)
      this.realtime.emit(t.centerId, 'alert.created', t.alertId);
    return this.one(id);
  }

  async addNote(ctx: AuthContext, id: string, dto: TrackingNoteCreateDto): Promise<TrackingTaskDto> {
    const { t } = await this.editable(ctx, id);
    await this.prisma.trackingNote.create({
      data: { taskId: id, authorId: ctx.user.id, body: dto.body.trim() },
    });
    // Toca `updatedAt` para que la tarjeta refleje la última actividad.
    await this.prisma.trackingTask.update({ where: { id }, data: { position: t.position } });
    this.realtime.emit(t.centerId, 'tracking.updated', id);
    return this.one(id);
  }
}

@Controller()
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Get('centers/:centerId/tracking')
  list(@Ctx() ctx: AuthContext, @Param('centerId', ParseUUIDPipe) centerId: string) {
    return this.tracking.list(ctx, centerId);
  }

  @Post('alerts/:id/tracking')
  create(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.tracking.createFromAlert(ctx, id);
  }

  @Patch('tracking/:id')
  patch(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TrackingPatchDto) {
    return this.tracking.patch(ctx, id, dto);
  }

  @Post('tracking/:id/notes')
  note(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TrackingNoteCreateDto) {
    return this.tracking.addNote(ctx, id, dto);
  }
}

@Module({ providers: [TrackingService], controllers: [TrackingController] })
export class TrackingModule {}
