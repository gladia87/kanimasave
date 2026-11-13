import { Controller, Get, Global, Injectable, Module, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import type { AuthContext } from '../common/context.js';
import { Ctx } from '../common/context.js';
import { AccessService } from '../access/access.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

const SECRET_KEYS = /password|token|secret|hash|pin|csrf/i;

/** Elimina secretos y textos clínicos de los snapshots de auditoría. */
function sanitize(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (k, v) => {
      if (SECRET_KEYS.test(k)) return '[redactado]';
      if (k === 'healthNote' || k === 'vetNote') return '[texto clínico omitido]';
      return v;
    }),
  ) as Prisma.InputJsonValue;
}

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | null;
  centerId?: string | null;
  before?: unknown;
  after?: unknown;
  result?: 'OK' | 'DENIED' | 'ERROR';
  reason?: string | null;
}

/** Auditoría inmutable (trigger SQL impide UPDATE/DELETE). */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(ctx: AuthContext | null, e: AuditEntry, tx?: Tx): Promise<void> {
    const db = tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        actorId: ctx?.user.id ?? null,
        centerId: e.centerId ?? null,
        action: e.action,
        entity: e.entity,
        entityId: e.entityId ?? null,
        before: sanitize(e.before),
        after: sanitize(e.after),
        result: e.result ?? 'OK',
        reason: e.reason ?? null,
        deviceId: ctx?.deviceId ?? null,
        requestId: ctx?.requestId ?? null,
        ip: ctx?.ip ?? null,
      },
    });
  }
}

@Controller('centers/:centerId/audit')
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  @Get()
  async list(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('entity') entity?: string,
    @Query('entityId') entityId?: string,
    @Query('cursor') cursor?: string,
  ) {
    this.access.require(ctx, centerId, 'audit.read');
    const rows = await this.prisma.auditLog.findMany({
      where: {
        centerId,
        ...(entity ? { entity } : {}),
        ...(entityId ? { entityId } : {}),
        ...(cursor ? { timestamp: { lt: new Date(cursor) } } : {}),
      },
      orderBy: { timestamp: 'desc' },
      take: 51,
    });
    const actors = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const name = new Map(actors.map((a) => [a.id, `${a.firstName} ${a.lastName}`]));
    const items = rows.slice(0, 50).map((r) => ({
      ...r,
      timestamp: r.timestamp.toISOString(),
      actorName: r.actorId ? (name.get(r.actorId) ?? null) : 'Sistema',
    }));
    return { items, nextCursor: rows.length > 50 ? rows[49]!.timestamp.toISOString() : null };
  }
}

@Global()
@Module({ providers: [AuditService], controllers: [AuditController], exports: [AuditService] })
export class AuditModule {}
