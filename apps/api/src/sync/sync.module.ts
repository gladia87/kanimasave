import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Logger,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { FieldCatalogDto, Role, SyncOperationResultDto } from '@kanimasave/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Ctx, type AuthContext } from '../common/context.js';
import { DomainError, Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { OperationsService } from '../alerts/alerts.module.js';
import { DogStateService } from '../dogs/dog-state.service.js';
import { DogsModule } from '../dogs/dogs.module.js';
import { isUniqueViolation, PrismaService } from '../prisma/prisma.service.js';
import { WalksModule } from '../walks/walks.module.js';
import { walkInclude } from '../walks/walks-include.js';
import { WalksService } from '../walks/walks.service.js';
import { requestHash } from './idempotency.js';

class SyncOpDto {
  @IsUUID() id!: string;
  @IsIn(['WALK_START', 'WALK_COMPLETE', 'INCIDENT_CREATE']) opType!:
    'WALK_START' | 'WALK_COMPLETE' | 'INCIDENT_CREATE';
  @IsUUID() centerId!: string;
  @IsUUID() deviceId!: string;
  @IsDateString() clientCreatedAt!: string;
  @IsOptional() @IsUUID() dependsOn?: string | null;
  @IsObject() payload!: Record<string, unknown>;
}

class SyncBatchDto {
  @IsUUID() centerId!: string;
  @IsUUID() deviceId!: string;
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SyncOpDto)
  operations!: SyncOpDto[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Sincronización offline (§6.1): aplica operaciones en orden causal, transaccionales e idempotentes.
 * Nunca sobrescribe: si un perro salió desde otro dispositivo, la operación queda en CONFLICT y se
 * genera una alerta de revisión supervisada con el rastro de ambas acciones.
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger('Sync');

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly walks: WalksService,
    private readonly ops: OperationsService,
    private readonly alerts: AlertsService,
    private readonly dogState: DogStateService,
  ) {}

  async batch(
    ctx: AuthContext,
    dto: SyncBatchDto,
  ): Promise<{ results: SyncOperationResultDto[]; serverTime: string }> {
    // Puerta del lote: cualquiera que pueda registrar algo desde campo. Cada operación valida
    // después su propio permiso (paseos: walk.write/walk.correct; incidencias: incident.create),
    // así veterinaria o etología pueden enviar incidencias sin tener permiso de paseo.
    this.access.requireAny(ctx, dto.centerId, 'walk.write', 'incident.create');
    const device = await this.prisma.device.findUnique({ where: { id: dto.deviceId } });
    if (!device || device.centerId !== dto.centerId || device.status !== 'ACTIVE')
      throw new DomainError('DEVICE_NOT_AUTHORIZED', 'Dispositivo no autorizado o revocado.', 403);
    await this.prisma.device.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } });
    const results: SyncOperationResultDto[] = [];
    const failed = new Set<string>();
    for (const op of dto.operations) {
      if (op.centerId !== dto.centerId) {
        results.push({
          id: op.id,
          status: 'REJECTED',
          entityId: null,
          version: null,
          error: { code: 'CENTER_MISMATCH', message: 'Centro distinto del lote.' },
        });
        continue;
      }
      if (op.dependsOn && failed.has(op.dependsOn)) {
        results.push(
          await this.record(ctx, op, 'CONFLICT', {
            code: 'DEPENDENCY_FAILED',
            message: 'La operación previa de la que depende no se aplicó.',
          }),
        );
        failed.add(op.id);
        continue;
      }
      const prior = await this.prisma.syncOperation.findUnique({ where: { id: op.id } });
      if (prior && prior.status !== 'APPLIED') {
        const r = prior.result as { error?: { code: string; message: string } };
        results.push({
          id: op.id,
          status: prior.status,
          entityId: prior.entityId,
          version: null,
          error: r.error ?? null,
        });
        if (prior.status !== 'DUPLICATE') failed.add(op.id);
        continue;
      }
      try {
        results.push(await this.apply(ctx, op));
      } catch (e) {
        const code = e instanceof DomainError ? e.code : 'INTERNAL_ERROR';
        const message = e instanceof DomainError ? e.message : 'Error al aplicar la operación.';
        if (!(e instanceof DomainError)) this.logger.error(`op ${op.id}: ${(e as Error).message}`);
        failed.add(op.id);
        if (code === 'IDEMPOTENCY_KEY_REUSED') {
          results.push({
            id: op.id,
            status: 'REJECTED',
            entityId: null,
            version: null,
            error: { code, message },
          });
          continue;
        }
        const conflict = [
          'DOG_ALREADY_ON_WALK',
          'WALK_ALREADY_CLOSED',
          'NOT_FOUND',
          'WALK_ID_CONFLICT',
          'VERSION_CONFLICT',
        ].includes(code);
        const result = await this.record(ctx, op, conflict ? 'CONFLICT' : 'REJECTED', {
          code,
          message,
          details: e instanceof DomainError ? e.details : undefined,
        });
        results.push(result);
        if (e instanceof DomainError && (conflict || code === 'WALK_NOT_ALLOWED')) {
          await this.alerts.raise({
            centerId: dto.centerId,
            kind: 'SYNC_CONFLICT',
            severity: 'HIGH',
            title: conflict
              ? 'Conflicto de sincronización · revisar paseo'
              : 'Paseo offline rechazado por permisos',
            description: `${ctx.user.firstName} ${ctx.user.lastName} · ${op.opType} · ${message}`,
            entityType: 'SyncOperation',
            entityId: op.id,
            dedupeKey: `sync:${op.id}`,
          });
        }
      }
    }
    return { results, serverTime: new Date().toISOString() };
  }

  private async apply(ctx: AuthContext, op: SyncOpDto): Promise<SyncOperationResultDto> {
    const clientTime = new Date(op.clientCreatedAt);
    const p = op.payload;
    switch (op.opType) {
      case 'WALK_START': {
        const dogIds = Array.isArray(p['dogIds'])
          ? (p['dogIds'] as unknown[]).filter((x): x is string => typeof x === 'string' && UUID.test(x))
          : [];
        const walkId = typeof p['walkId'] === 'string' && UUID.test(p['walkId']) ? p['walkId'] : undefined;
        const r = await this.walks.start(
          ctx,
          op.centerId,
          {
            clientOperationId: op.id,
            walkId,
            dogIds,
            confirmWarnings: p['confirmWarnings'] === true,
            startedAtClient: op.clientCreatedAt,
            clientTimezone:
              typeof p['clientTimezone'] === 'string' ? p['clientTimezone'].slice(0, 60) : undefined,
          },
          { source: 'PWA_OFFLINE', idempotencyKey: op.id, clientTime, deviceId: op.deviceId },
        );
        return {
          id: op.id,
          status: r.duplicate ? 'DUPLICATE' : 'APPLIED',
          entityId: r.walk.id,
          version: r.walk.version,
          error: null,
        };
      }
      case 'WALK_COMPLETE': {
        const walkId = typeof p['walkId'] === 'string' && UUID.test(p['walkId']) ? p['walkId'] : null;
        if (!walkId) throw Errors.invalid('INVALID_PAYLOAD', 'walkId requerido.');
        const results = Array.isArray(p['dogResults'])
          ? (p['dogResults'] as { dogId: string; relieved: 'YES' | 'NO' | 'UNKNOWN'; notes?: string }[])
          : [];
        const clean = results
          .filter((r) => typeof r?.dogId === 'string' && UUID.test(r.dogId))
          .map((r) => ({
            dogId: r.dogId,
            relieved: (['YES', 'NO', 'UNKNOWN'].includes(r.relieved) ? r.relieved : 'UNKNOWN') as
              'YES' | 'NO' | 'UNKNOWN',
            notes: typeof r.notes === 'string' ? r.notes.slice(0, 1000) : undefined,
          }));
        const r = (await this.walks.complete(
          ctx,
          walkId,
          { clientOperationId: op.id, endedAtClient: op.clientCreatedAt, dogResults: clean },
          {
            source: 'PWA_OFFLINE',
            idempotencyKey: op.id,
            clientTime,
            deviceId: op.deviceId,
          },
        )) as { walk: { id: string; version: number }; duplicate?: boolean };
        return {
          id: op.id,
          status: r.duplicate ? 'DUPLICATE' : 'APPLIED',
          entityId: r.walk.id,
          version: r.walk.version,
          error: null,
        };
      }
      case 'INCIDENT_CREATE': {
        const walkId = typeof p['walkId'] === 'string' && UUID.test(p['walkId']) ? p['walkId'] : null;
        const dto = {
          type: String(p['type'] ?? 'Incidencia').slice(0, 40),
          severity: (['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(String(p['severity']))
            ? p['severity']
            : 'MEDIUM') as 'MEDIUM',
          description: String(p['description'] ?? '').slice(0, 2000) || 'Sin descripción',
          dogId: typeof p['dogId'] === 'string' && UUID.test(p['dogId']) ? p['dogId'] : undefined,
          occurredAt: op.clientCreatedAt,
          clientOperationId: op.id,
        };
        const prior = await this.prisma.syncOperation.findUnique({ where: { id: op.id } });
        const r = walkId
          ? await this.ops.createWalkIncident(ctx, walkId, dto)
          : await this.ops.createIncident(ctx, op.centerId, dto);
        return {
          id: op.id,
          status: prior ? 'DUPLICATE' : 'APPLIED',
          entityId: r.id,
          version: 1,
          error: null,
        };
      }
    }
  }

  private async record(
    ctx: AuthContext,
    op: SyncOpDto,
    status: 'CONFLICT' | 'REJECTED',
    error: { code: string; message: string; details?: unknown },
  ): Promise<SyncOperationResultDto> {
    try {
      await this.prisma.syncOperation.create({
        data: {
          id: op.id,
          centerId: op.centerId,
          deviceId: op.deviceId,
          actorId: ctx.user.id,
          opType: op.opType,
          entityId: typeof op.payload['walkId'] === 'string' ? (op.payload['walkId'] as string) : null,
          clientCreatedAt: new Date(op.clientCreatedAt),
          requestHash: requestHash(op.payload),
          status,
          result: JSON.parse(JSON.stringify({ error, payload: op.payload })),
        },
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
    return {
      id: op.id,
      status,
      entityId: null,
      version: null,
      error: { code: error.code, message: error.message },
    };
  }

  /** Catálogo mínimo para la PWA. NUNCA incluye campos restringidos para voluntariado. */
  async catalog(ctx: AuthContext, centerId: string): Promise<FieldCatalogDto> {
    const c = this.access.require(ctx, centerId, 'dog.read.basic');
    const s = await this.dogState.load(centerId);
    const handling = c.permissions.has('dog.read.handling');
    const now = new Date();
    const [locations, active, licenses, auths] = await Promise.all([
      this.prisma.location.findMany({
        where: { centerId, active: true },
        include: { dogLocations: { where: { validTo: null }, select: { dogId: true } } },
      }),
      this.prisma.walkGroup.findMany({
        where: {
          centerId,
          status: 'ACTIVE',
          ...(c.permissions.has('walk.read.all') ? {} : { walkerId: ctx.user.id }),
        },
        include: walkInclude,
      }),
      this.prisma.gppLicense.findMany({ where: { userId: ctx.user.id, expiresAt: { gt: now } } }),
      this.prisma.dogAuthorization.findMany({
        where: { userId: ctx.user.id, revokedAt: null, dog: { centerId } },
      }),
    ]);
    return {
      center: {
        id: s.center.id,
        name: s.center.name,
        slug: s.center.slug,
        timezone: s.center.timezone,
        settings: s.settings,
      },
      dogs: s.dogs.map((d) => ({
        ...this.dogState.toListItem(d, s),
        restrictions: d.restrictions.map((r) => ({
          kind: r.kind,
          requiredRole: r.requiredRole as Role | null,
          specificUserId: r.specificUserId,
        })),
        handlingSummary: handling
          ? [d.muzzleSize && `Bozal ${d.muzzleSize}`, d.equipment].filter(Boolean).join(' · ') || null
          : null,
      })),
      locations: locations.map((l) => ({
        id: l.id,
        code: l.code,
        name: l.name,
        type: l.type,
        sceneKey: l.sceneKey,
        active: l.active,
        dogIds: l.dogLocations.map((x) => x.dogId),
      })),
      activeWalks: await this.walks.toDtos(active, s.settings),
      snapshot: {
        centerId,
        userId: ctx.user.id,
        issuedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + s.settings.offlineSnapshotMaxHours * 3_600_000).toISOString(),
        roles: c.roles,
        gppLicenses: licenses.map((l) => ({
          validFrom: l.validFrom.toISOString(),
          expiresAt: l.expiresAt.toISOString(),
        })),
        authorizations: auths.map((a) => ({
          dogId: a.dogId,
          grantedAt: a.grantedAt.toISOString(),
          expiresAt: a.expiresAt?.toISOString() ?? null,
        })),
      },
      cursor: now.toISOString(),
    };
  }
}

@Controller()
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post('sync/batch')
  @HttpCode(200)
  batch(@Ctx() ctx: AuthContext, @Body() dto: SyncBatchDto) {
    return this.sync.batch(ctx, dto);
  }

  /** Delta del centro. En el MVP (≈100 perros/centro) devuelve el catálogo completo acotado. */
  @Get('sync/changes')
  changes(@Ctx() ctx: AuthContext, @Query('centerId', ParseUUIDPipe) centerId: string) {
    return this.sync.catalog(ctx, centerId);
  }

  @Get('centers/:centerId/field-catalog')
  catalog(@Ctx() ctx: AuthContext, @Param('centerId', ParseUUIDPipe) centerId: string) {
    return this.sync.catalog(ctx, centerId);
  }
}

@Module({ imports: [WalksModule, DogsModule], providers: [SyncService], controllers: [SyncController] })
export class SyncModule {}
