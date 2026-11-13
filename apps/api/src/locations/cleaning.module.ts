import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  cleaningSchedule,
  mergeCenterSettings,
  type CleaningDetailDto,
  type CleaningSummaryDto,
} from '@kanimasave/shared';
import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';

class CleaningDto {
  /** Momento de la limpieza (por defecto, ahora). No puede ser futuro. */
  @IsOptional() @IsDateString() cleanedAt?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

/** Margen de reloj aceptado para `cleanedAt` en el futuro (tablets algo adelantadas). */
const FUTURE_SKEW_MS = 5 * 60_000;
const HISTORY_LIMIT = 50;

@Injectable()
export class CleaningService {
  constructor(private readonly prisma: PrismaService) {}

  /** Estado de limpieza de cada ubicación del centro (una consulta agregada). */
  async summaries(
    centerId: string,
    locs: { id: string; cleaningIntervalDays: number | null }[],
  ): Promise<Map<string, CleaningSummaryDto>> {
    const out = new Map<string, CleaningSummaryDto>();
    if (locs.length === 0) return out;
    const [center, last] = await Promise.all([
      this.prisma.center.findUniqueOrThrow({ where: { id: centerId } }),
      this.prisma.locationCleaning.groupBy({
        by: ['locationId'],
        where: { centerId, locationId: { in: locs.map((l) => l.id) } },
        _max: { cleanedAt: true },
      }),
    ]);
    const lastBy = new Map(last.map((l) => [l.locationId, l._max.cleanedAt]));
    const def = mergeCenterSettings(center.settings).cleaningIntervalDays;
    const now = new Date();
    for (const l of locs)
      out.set(l.id, this.summary(lastBy.get(l.id) ?? null, l.cleaningIntervalDays, def, now, center.timezone));
    return out;
  }

  summary(
    lastCleanedAt: Date | null,
    intervalDays: number | null,
    centerDefault: number,
    now: Date,
    timezone: string,
  ): CleaningSummaryDto {
    const effective = intervalDays ?? centerDefault;
    return {
      intervalDays,
      effectiveIntervalDays: effective,
      lastCleanedAt: lastCleanedAt?.toISOString() ?? null,
      ...cleaningSchedule(lastCleanedAt, effective, now, timezone),
    };
  }
}

/** Limpieza de boxes y dependencias del recinto (oficina, aseos…): histórico y próxima fecha. */
@Controller()
export class CleaningController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly service: CleaningService,
  ) {}

  /** Ubicación de un centro accesible; 404 si es de otro centro (no revela su existencia). */
  private async location(ctx: AuthContext, id: string) {
    const loc = await this.prisma.location.findUnique({ where: { id } });
    if (!loc || !ctx.centers.has(loc.centerId)) throw Errors.notFound('Ubicación');
    return loc;
  }

  private async detail(id: string): Promise<CleaningDetailDto> {
    const loc = await this.prisma.location.findUniqueOrThrow({ where: { id }, include: { center: true } });
    const rows = await this.prisma.locationCleaning.findMany({
      where: { locationId: id },
      orderBy: { cleanedAt: 'desc' },
      take: HISTORY_LIMIT,
    });
    const userIds = [...new Set(rows.map((r) => r.cleanedById).filter((u): u is string => !!u))];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    const um = new Map(users.map((u) => [u.id, { id: u.id, displayName: `${u.firstName} ${u.lastName}` }]));
    const def = mergeCenterSettings(loc.center.settings).cleaningIntervalDays;
    return {
      locationId: loc.id,
      code: loc.code,
      name: loc.name,
      type: loc.type,
      summary: this.service.summary(
        rows[0]?.cleanedAt ?? null,
        loc.cleaningIntervalDays,
        def,
        new Date(),
        loc.center.timezone,
      ),
      records: rows.map((r) => ({
        id: r.id,
        cleanedAt: r.cleanedAt.toISOString(),
        cleanedBy: r.cleanedById ? (um.get(r.cleanedById) ?? null) : null,
        note: r.note,
      })),
    };
  }

  @Get('locations/:id/cleanings')
  async list(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CleaningDetailDto> {
    const loc = await this.location(ctx, id);
    this.access.require(ctx, loc.centerId, 'dog.read.basic');
    return this.detail(id);
  }

  @Post('locations/:id/cleanings')
  async create(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CleaningDto,
  ): Promise<CleaningDetailDto> {
    const loc = await this.location(ctx, id);
    this.access.require(ctx, loc.centerId, 'location.write');
    const cleanedAt = dto.cleanedAt ? new Date(dto.cleanedAt) : new Date();
    if (cleanedAt.getTime() > Date.now() + FUTURE_SKEW_MS)
      throw Errors.invalid('CLEANING_IN_FUTURE', 'La limpieza no puede registrarse en el futuro.');
    const note = dto.note?.trim() || null;
    const rec = await this.prisma.locationCleaning.create({
      data: { centerId: loc.centerId, locationId: id, cleanedAt, cleanedById: ctx.user.id, note },
    });
    await this.audit.log(ctx, {
      action: 'cleaning.create',
      entity: 'LocationCleaning',
      entityId: rec.id,
      centerId: loc.centerId,
      after: { locationId: id, code: loc.code, cleanedAt: cleanedAt.toISOString(), note },
    });
    this.realtime.emit(loc.centerId, 'location.changed', id);
    return this.detail(id);
  }

  /** Corrige un registro hecho por error. */
  @Delete('cleanings/:id')
  async remove(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CleaningDetailDto> {
    const rec = await this.prisma.locationCleaning.findUnique({ where: { id } });
    if (!rec || !ctx.centers.has(rec.centerId)) throw Errors.notFound('Limpieza');
    this.access.require(ctx, rec.centerId, 'location.write');
    await this.prisma.locationCleaning.delete({ where: { id } });
    await this.audit.log(ctx, {
      action: 'cleaning.delete',
      entity: 'LocationCleaning',
      entityId: id,
      centerId: rec.centerId,
      before: rec,
    });
    this.realtime.emit(rec.centerId, 'location.changed', rec.locationId);
    return this.detail(rec.locationId);
  }
}

@Module({
  providers: [CleaningService],
  controllers: [CleaningController],
  exports: [CleaningService],
})
export class CleaningModule {}
