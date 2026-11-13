import { Injectable } from '@nestjs/common';
import type { AlertDto } from '@kanimasave/shared';
import type { AuthContext } from '../common/context.js';
import { RealtimeService } from '../realtime/realtime.module.js';
import { isUniqueViolation, PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { Alert, AlertKind, Severity } from '../generated/prisma/client.js';

export interface RaiseAlert {
  centerId: string;
  kind: AlertKind;
  severity: Severity;
  title: string;
  description?: string | null;
  entityType: string;
  entityId: string;
  dogId?: string | null;
  sceneKey?: string | null;
  dedupeKey?: string | null;
}

const RANK: Record<Severity, number> = { INFO: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

/** Alertas automáticas y manuales con deduplicación por clave activa (§3.1, §9). */
@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  async raise(a: RaiseAlert, tx?: Tx): Promise<Alert | null> {
    const db = tx ?? this.prisma;
    if (a.dedupeKey) {
      const existing = await db.alert.findFirst({
        where: { centerId: a.centerId, dedupeKey: a.dedupeKey, state: { not: 'RESOLVED' } },
      });
      if (existing) {
        if (RANK[a.severity] > RANK[existing.severity] || existing.title !== a.title) {
          const upd = await db.alert.update({
            where: { id: existing.id },
            data: {
              severity: RANK[a.severity] > RANK[existing.severity] ? a.severity : existing.severity,
              title: a.title,
              description: a.description ?? existing.description,
            },
          });
          if (!tx) this.realtime.emit(a.centerId, 'alert.created', upd.id);
          return upd;
        }
        return existing;
      }
    }
    try {
      const created = await db.alert.create({
        data: {
          centerId: a.centerId,
          kind: a.kind,
          severity: a.severity,
          title: a.title,
          description: a.description ?? null,
          entityType: a.entityType,
          entityId: a.entityId,
          dogId: a.dogId ?? null,
          sceneKey: a.sceneKey ?? null,
          dedupeKey: a.dedupeKey ?? null,
        },
      });
      if (!tx) this.realtime.emit(a.centerId, 'alert.created', created.id);
      return created;
    } catch (e) {
      if (isUniqueViolation(e)) return null; // carrera de deduplicación: otra alerta equivalente ya abierta
      throw e;
    }
  }

  /** Resuelve las alertas abiertas con esa clave (p. ej. al cerrar el paseo). */
  async resolveByKey(
    centerId: string,
    dedupeKey: string,
    ctx: AuthContext | null,
    tx?: Tx,
    /** Nota de resolución (p. ej. la resolución de la incidencia que origina la alerta). */
    note?: string | null,
  ): Promise<number> {
    const db = tx ?? this.prisma;
    const open = await db.alert.findMany({
      where: { centerId, dedupeKey, state: { not: 'RESOLVED' } },
      select: { id: true },
    });
    if (!open.length) return 0;
    const ids = open.map((a) => a.id);
    const res = await db.alert.updateMany({
      where: { id: { in: ids }, state: { not: 'RESOLVED' } },
      data: {
        state: 'RESOLVED',
        resolvedAt: new Date(),
        resolvedById: ctx?.user.id ?? null,
        ...(note?.trim() ? { resolutionNote: note.trim() } : {}),
      },
    });
    await this.closeTracking(centerId, ids, ctx?.user.id ?? null, tx);
    if (res.count && !tx) this.realtime.emit(centerId, 'alert.resolved', dedupeKey);
    return res.count;
  }

  /**
   * Al resolverse una alerta, su tarea de seguimiento pasa a «Resuelta» (con entrada en el
   * historial). Idempotente: ignora tareas ya cerradas.
   */
  async closeTracking(
    centerId: string,
    alertIds: string[],
    actorId: string | null,
    tx?: Tx,
  ): Promise<number> {
    if (!alertIds.length) return 0;
    const db = tx ?? this.prisma;
    const tasks = await db.trackingTask.findMany({
      where: { centerId, alertId: { in: alertIds }, stage: { not: 'DONE' } },
      select: { id: true },
    });
    if (!tasks.length) return 0;
    const now = new Date();
    const last = await db.trackingTask.aggregate({
      where: { centerId, stage: 'DONE' },
      _min: { position: true },
    });
    let pos = (last._min.position ?? 0) - tasks.length;
    for (const t of tasks) {
      await db.trackingTask.update({
        where: { id: t.id },
        data: { stage: 'DONE', completedAt: now, position: pos++ },
      });
    }
    await db.trackingNote.createMany({
      data: tasks.map((t) => ({ taskId: t.id, authorId: actorId, toStage: 'DONE' as const })),
    });
    if (!tx) this.realtime.emit(centerId, 'tracking.updated', tasks[0].id);
    return tasks.length;
  }

  async toDto(alerts: Alert[]): Promise<AlertDto[]> {
    const ids = [
      ...new Set(alerts.flatMap((a) => [a.assignedToId, a.resolvedById]).filter((x): x is string => !!x)),
    ];
    const users = ids.length
      ? await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    const tasks = alerts.length
      ? await this.prisma.trackingTask.findMany({
          where: { alertId: { in: alerts.map((a) => a.id) } },
          select: { id: true, alertId: true, stage: true },
        })
      : [];
    const taskByAlert = new Map(tasks.map((t) => [t.alertId, { id: t.id, stage: t.stage }]));
    return alerts.map((a) => {
      const u = a.assignedToId ? byId.get(a.assignedToId) : undefined;
      const r = a.resolvedById ? byId.get(a.resolvedById) : undefined;
      return {
        id: a.id,
        kind: a.kind,
        severity: a.severity,
        title: a.title,
        description: a.description,
        entityType: a.entityType,
        entityId: a.entityId,
        dogId: a.dogId,
        sceneKey: a.sceneKey,
        state: a.state,
        createdAt: a.createdAt.toISOString(),
        assignedTo: u ? { id: u.id, displayName: `${u.firstName} ${u.lastName}` } : null,
        resolvedAt: a.resolvedAt?.toISOString() ?? null,
        resolvedBy: r ? { id: r.id, displayName: `${r.firstName} ${r.lastName}` } : null,
        resolutionNote: a.resolutionNote,
        tracking: taskByAlert.get(a.id) ?? null,
      };
    });
  }
}
