import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  mergeCenterSettings,
  type CenterDto,
  type LocationDto,
  type LoginRosterDto,
} from '@kanimasave/shared';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Ctx, Public, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { MediaService } from '../media/media.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CleaningModule, CleaningService } from '../locations/cleaning.module.js';
import type { Prisma } from '../generated/prisma/client.js';

class WalkAgeBandDto {
  @IsInt() @Min(1) @Max(60) minDays!: number;
  @IsIn(['green', 'yellow', 'orange', 'lilac', 'blue', 'gray']) color!:
    'green' | 'yellow' | 'orange' | 'lilac' | 'blue' | 'gray';
  @IsString() @MaxLength(30) label!: string;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

class MealShiftTimesDto {
  @Matches(HHMM) MORNING!: string;
  @Matches(HHMM) MIDDAY!: string;
  @Matches(HHMM) EVENING!: string;
}

class SettingsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => WalkAgeBandDto)
  walkAgeBands?: WalkAgeBandDto[];
  @IsOptional() @IsInt() @Min(5) @Max(240) targetWalkMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(240) shortWalkMinutes?: number;
  @IsOptional() @IsInt() @Min(5) @Max(480) longWalkMinutes?: number;
  @IsOptional() @IsInt() @Min(30) @Max(1440) abandonedWalkMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(30) alertDaysWithoutWalk?: number;
  @IsOptional() @IsInt() @Min(1) @Max(72) offlineSnapshotMaxHours?: number;
  @IsOptional() @ValidateNested() @Type(() => MealShiftTimesDto) mealShiftTimes?: MealShiftTimesDto;
  /** `null` desactiva las alertas de comida. */
  @IsOptional() @IsInt() @Min(5) @Max(1440) mealAlertMinutes?: number | null;
  /** `null` = sin escalado a incidencia. */
  @IsOptional() @IsInt() @Min(5) @Max(1440) mealIncidentMinutes?: number | null;
  /** Login de tablets con selector de avatares en lugar de escribir el usuario. */
  @IsOptional() @IsBoolean() loginUserPicker?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(365) cleaningIntervalDays?: number;
}

class LocationDtoIn {
  @IsString() @Length(1, 20) @Matches(/^[A-Za-z0-9._-]+$/) code!: string;
  @IsString() @Length(1, 80) name!: string;
  @IsIn(['BOX', 'VET', 'DINING', 'YARD', 'OTHER']) type!: 'BOX' | 'VET' | 'DINING' | 'YARD' | 'OTHER';
  @IsOptional() @IsString() @MaxLength(40) sceneKey?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(20) capacity?: number | null;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(365) cleaningIntervalDays?: number | null;
}

class LocationPatchDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @IsString() @MaxLength(40) sceneKey?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(20) capacity?: number | null;
  @IsOptional() @IsBoolean() active?: boolean;
  /** Días entre limpiezas; `null` = el del centro. */
  @IsOptional() @IsInt() @Min(1) @Max(365) cleaningIntervalDays?: number | null;
}

class DeviceDto {
  @IsString() @Length(2, 60) label!: string;
  @IsOptional() @IsBoolean() kiosk?: boolean;
}

@Controller()
export class CentersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly media: MediaService,
    private readonly cleaning: CleaningService,
  ) {}

  private toDto(c: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    settings: unknown;
  }): CenterDto {
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      timezone: c.timezone,
      settings: mergeCenterSettings(c.settings),
    };
  }

  @Get('centers')
  async list(@Ctx() ctx: AuthContext): Promise<CenterDto[]> {
    const centers = await this.prisma.center.findMany({
      where: { id: { in: [...ctx.centers.keys()] }, active: true },
      orderBy: { name: 'asc' },
    });
    return centers.map((c) => this.toDto(c));
  }

  /** Lista pública mínima (nombre/slug) para el formulario de autorregistro. */
  @Public()
  @Get('public/centers')
  async publicList() {
    return await this.prisma.center.findMany({
      where: { active: true },
      select: { name: true, slug: true },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Selector de usuarios del login de una tablet REGISTRADA y activa (sin sesión). Solo devuelve
   * personas si el centro lo ha activado en Configuración; nunca expone correos ni roles.
   */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('public/devices/:id/login-roster')
  async loginRoster(@Param('id', ParseUUIDPipe) id: string): Promise<LoginRosterDto> {
    const d = await this.prisma.device.findUnique({ where: { id }, include: { center: true } });
    if (!d || d.status !== 'ACTIVE' || !d.center.active) throw Errors.notFound('Dispositivo');
    if (!mergeCenterSettings(d.center.settings).loginUserPicker) return { enabled: false, users: [] };
    const members = await this.prisma.membership.findMany({
      where: { centerId: d.centerId, active: true, user: { deletedAt: null, status: 'ACTIVE' } },
      select: {
        user: { select: { id: true, username: true, firstName: true, lastName: true, photoAssetId: true } },
      },
    });
    const users = [...new Map(members.map((m) => [m.user.id, m.user])).values()];
    const photos = await this.media.signedUrls(users.map((u) => u.photoAssetId));
    return {
      enabled: true,
      users: users
        .map((u) => ({
          username: u.username,
          displayName: `${u.firstName} ${u.lastName}`,
          photoUrl: u.photoAssetId ? (photos.get(u.photoAssetId) ?? null) : null,
        }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'es')),
    };
  }

  @Get('centers/:centerId')
  async get(@Ctx() ctx: AuthContext, @Param('centerId', ParseUUIDPipe) centerId: string) {
    this.access.center(ctx, centerId);
    return this.toDto(await this.prisma.center.findUniqueOrThrow({ where: { id: centerId } }));
  }

  @Patch('centers/:centerId/settings')
  async settings(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: SettingsDto,
  ) {
    this.access.require(ctx, centerId, 'center.settings');
    const c = await this.prisma.center.findUniqueOrThrow({ where: { id: centerId } });
    const before = mergeCenterSettings(c.settings);
    const next = mergeCenterSettings({ ...before, ...dto });
    if (next.shortWalkMinutes >= next.longWalkMinutes)
      throw Errors.invalid('INVALID_SETTINGS', 'La duración corta debe ser menor que la larga.');
    const t = next.mealShiftTimes;
    if (!(t.MORNING < t.MIDDAY && t.MIDDAY < t.EVENING))
      throw Errors.invalid(
        'INVALID_MEAL_TIMES',
        'Los turnos de comida deben ir en orden: mañana, mediodía y tarde.',
      );
    if (
      next.mealAlertMinutes !== null &&
      next.mealIncidentMinutes !== null &&
      next.mealIncidentMinutes <= next.mealAlertMinutes
    )
      throw Errors.invalid(
        'INVALID_MEAL_THRESHOLDS',
        'El margen de incidencia debe ser mayor que el de alerta.',
      );
    const upd = await this.prisma.center.update({
      where: { id: centerId },
      data: { settings: next as unknown as Prisma.InputJsonValue },
    });
    await this.audit.log(ctx, {
      action: 'center.settings',
      entity: 'Center',
      entityId: centerId,
      centerId,
      before,
      after: next,
    });
    this.realtime.emit(centerId, 'dog.updated', centerId);
    return this.toDto(upd);
  }

  @Get('centers/:centerId/locations')
  async locations(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
  ): Promise<LocationDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const locs = await this.prisma.location.findMany({
      where: { centerId },
      include: {
        dogLocations: {
          where: { validTo: null, dog: { deletedAt: null, status: { in: ['PRESENT', 'UNAVAILABLE'] } } },
          select: { dogId: true },
        },
      },
      orderBy: { code: 'asc' },
    });
    const collator = new Intl.Collator('es', { numeric: true });
    const cleaning = await this.cleaning.summaries(centerId, locs);
    return locs
      .map((l) => ({
        id: l.id,
        code: l.code,
        name: l.name,
        type: l.type,
        sceneKey: l.sceneKey,
        active: l.active,
        dogIds: l.dogLocations.map((d) => d.dogId),
        cleaningIntervalDays: l.cleaningIntervalDays,
        cleaning: cleaning.get(l.id) ?? null,
      }))
      .sort((a, b) => collator.compare(a.code, b.code));
  }

  @Post('centers/:centerId/locations')
  async createLocation(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: LocationDtoIn,
  ) {
    this.access.require(ctx, centerId, 'location.write');
    const loc = await this.prisma.location.create({
      data: { ...dto, code: dto.code.toUpperCase(), centerId },
    });
    await this.audit.log(ctx, {
      action: 'location.create',
      entity: 'Location',
      entityId: loc.id,
      centerId,
      after: dto,
    });
    this.realtime.emit(centerId, 'location.changed', loc.id);
    return loc;
  }

  @Patch('locations/:id')
  async patchLocation(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LocationPatchDto,
  ) {
    const loc = await this.prisma.location.findUnique({ where: { id } });
    if (!loc || !ctx.centers.has(loc.centerId)) throw Errors.notFound('Ubicación');
    this.access.require(ctx, loc.centerId, 'location.write');
    const upd = await this.prisma.location.update({
      where: { id },
      data: { ...dto, version: { increment: 1 } },
    });
    await this.audit.log(ctx, {
      action: 'location.update',
      entity: 'Location',
      entityId: id,
      centerId: loc.centerId,
      before: loc,
      after: dto,
    });
    this.realtime.emit(loc.centerId, 'location.changed', id);
    return upd;
  }

  @Get('centers/:centerId/devices')
  async devices(@Ctx() ctx: AuthContext, @Param('centerId', ParseUUIDPipe) centerId: string) {
    this.access.require(ctx, centerId, 'center.settings');
    return this.prisma.device.findMany({ where: { centerId }, orderBy: { createdAt: 'desc' } });
  }

  /** Enrolamiento de tablet: lo realiza coordinación con sesión iniciada en el propio dispositivo. */
  @Post('centers/:centerId/devices')
  async createDevice(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: DeviceDto,
  ) {
    this.access.require(ctx, centerId, 'center.settings');
    const d = await this.prisma.device.create({
      data: { centerId, label: dto.label, kiosk: dto.kiosk ?? true, lastSeenAt: new Date() },
    });
    await this.audit.log(ctx, {
      action: 'device.enroll',
      entity: 'Device',
      entityId: d.id,
      centerId,
      after: dto,
    });
    return d;
  }

  @Get('devices/:id/status')
  async deviceStatus(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const d = await this.prisma.device.findUnique({ where: { id } });
    if (!d || !ctx.centers.has(d.centerId)) throw Errors.notFound('Dispositivo');
    await this.prisma.device.update({ where: { id }, data: { lastSeenAt: new Date() } });
    return { id: d.id, centerId: d.centerId, label: d.label, status: d.status, kiosk: d.kiosk };
  }

  @Post('devices/:id/revoke')
  async revokeDevice(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const d = await this.prisma.device.findUnique({ where: { id } });
    if (!d || !ctx.centers.has(d.centerId)) throw Errors.notFound('Dispositivo');
    this.access.require(ctx, d.centerId, 'center.settings');
    await this.prisma.device.update({ where: { id }, data: { status: 'REVOKED', revokedAt: new Date() } });
    await this.prisma.session.updateMany({
      where: { deviceId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log(ctx, {
      action: 'device.revoke',
      entity: 'Device',
      entityId: id,
      centerId: d.centerId,
    });
    return { ok: true };
  }
}

@Module({ imports: [CleaningModule], controllers: [CentersController] })
export class CentersModule {}
