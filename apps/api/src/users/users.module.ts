import { Body, Controller, Get, Injectable, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { RegistrationRequestDto, Role, UserDetailDto, UserListItemDto } from '@kanimasave/shared';
import {
  IsArray,
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { randomBytes } from 'node:crypto';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { sha256 } from '../auth/session.guard.js';
import { normalizeUsername } from '../auth/auth.service.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WalksModule } from '../walks/walks.module.js';
import { WalksService } from '../walks/walks.service.js';
import { walkInclude } from '../walks/walks-include.js';
import { DogStateService } from '../dogs/dog-state.service.js';
import { DogsModule } from '../dogs/dogs.module.js';
import { permissionsForRoles } from '@kanimasave/shared';

const ROLES = ['ADMIN', 'COORDINATOR', 'WALKER_CMS', 'VOLUNTEER', 'ETHOLOGY', 'VET'] as const;

class InvitationDto {
  @IsUUID() centerId!: string;
  @IsIn(ROLES) role!: Role;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(3, 40) proposedUsername?: string;
}

class ReviewDto {
  @IsIn(['APPROVE', 'REJECT']) decision!: 'APPROVE' | 'REJECT';
  @IsOptional() @IsIn(ROLES) role?: Role;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

class RolesDto {
  @IsUUID() centerId!: string;
  @IsArray() @IsIn(ROLES, { each: true }) roles!: Role[];
}

class LicenseDto {
  @IsOptional() @IsString() @MaxLength(60) licenseRef?: string;
  @IsDateString() validFrom!: string;
  @IsDateString() expiresAt!: string;
}

class StatusDto {
  @IsIn(['ACTIVE', 'DISABLED']) status!: 'ACTIVE' | 'DISABLED';
}

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly walks: WalksService,
    private readonly dogState: DogStateService,
  ) {}

  async list(ctx: AuthContext, centerId: string): Promise<UserListItemDto[]> {
    this.access.requireAny(
      ctx,
      centerId,
      'user.manage',
      'walk.read.all',
      'authorization.grant',
      'license.manage',
    );
    const members = await this.prisma.membership.findMany({
      where: { centerId, active: true },
      include: { user: true },
    });
    const byUser = new Map<string, { user: (typeof members)[number]['user']; roles: Role[] }>();
    for (const m of members) {
      if (m.user.deletedAt) continue;
      const cur = byUser.get(m.userId) ?? { user: m.user, roles: [] };
      cur.roles.push(m.role as Role);
      byUser.set(m.userId, cur);
    }
    const ids = [...byUser.keys()];
    const now = new Date();
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [licenses, walkCounts, active, photos] = await Promise.all([
      this.prisma.gppLicense.findMany({
        where: { userId: { in: ids }, validFrom: { lte: now }, expiresAt: { gt: now } },
        select: { userId: true },
      }),
      this.prisma.walkGroup.groupBy({
        by: ['walkerId'],
        where: { centerId, walkerId: { in: ids }, startedAt: { gte: since }, status: { not: 'CANCELLED' } },
        _count: true,
      }),
      this.prisma.walkGroup.findMany({
        where: { centerId, status: 'ACTIVE', walkerId: { in: ids } },
        select: { walkerId: true },
      }),
      this.media.signedUrls([...byUser.values()].map((u) => u.user.photoAssetId)),
    ]);
    const lic = new Set(licenses.map((l) => l.userId));
    const counts = new Map(walkCounts.map((w) => [w.walkerId, w._count]));
    const onWalk = new Set(active.map((a) => a.walkerId));
    return [...byUser.values()]
      .map(({ user, roles }) => ({
        id: user.id,
        username: user.username,
        displayName: fullName(user),
        email: this.access.has(ctx, centerId, 'user.manage') ? user.email : null,
        status: user.status,
        roles,
        photoUrl: user.photoAssetId ? (photos.get(user.photoAssetId) ?? null) : null,
        hasValidGppLicense: lic.has(user.id),
        walksLast30d: counts.get(user.id) ?? 0,
        onWalk: onWalk.has(user.id),
      }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'));
  }

  async detail(ctx: AuthContext, userId: string): Promise<UserDetailDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { memberships: { where: { active: true } } },
    });
    if (!user) throw Errors.notFound('Persona');
    const shared = user.memberships.map((m) => m.centerId).filter((c) => ctx.centers.has(c));
    const self = userId === ctx.user.id;
    const manageCenter = shared.find(
      (c) => this.access.has(ctx, c, 'user.manage') || this.access.has(ctx, c, 'walk.read.all'),
    );
    if (!self && !manageCenter) throw Errors.notFound('Persona');
    const centerId = manageCenter ?? shared[0] ?? user.memberships[0]?.centerId;
    if (!centerId) throw Errors.notFound('Persona');
    const roles = user.memberships.filter((m) => m.centerId === centerId).map((m) => m.role as Role);
    const now = new Date();
    const [licenses, auths, recent, incidents, photo] = await Promise.all([
      this.prisma.gppLicense.findMany({
        where: { userId },
        include: { verifiedBy: true },
        orderBy: { expiresAt: 'desc' },
      }),
      this.prisma.dogAuthorization.findMany({
        where: { userId, dog: { centerId } },
        include: {
          dog: { include: { locations: { where: { validTo: null }, include: { location: true } } } },
        },
        orderBy: { grantedAt: 'desc' },
      }),
      this.prisma.walkGroup.findMany({
        where: { walkerId: userId, centerId },
        include: walkInclude,
        orderBy: { startedAt: 'desc' },
        take: 20,
      }),
      this.prisma.incident.findMany({
        where: { centerId, OR: [{ reportedById: userId }, { assignedToId: userId }] },
        include: { dog: true, reportedBy: true, assignedTo: true },
        orderBy: { occurredAt: 'desc' },
        take: 20,
      }),
      this.media.signedUrl(user.photoAssetId, 'full'),
    ]);
    const { settings } = await this.dogState.centerSettings(centerId);
    const since = new Date(Date.now() - 30 * 86_400_000);
    return {
      id: user.id,
      username: user.username,
      displayName: fullName(user),
      firstName: user.firstName,
      lastName: user.lastName,
      email: self || this.access.has(ctx, centerId, 'user.manage') ? user.email : null,
      status: user.status,
      roles,
      photoUrl: photo,
      createdAt: user.createdAt.toISOString(),
      hasValidGppLicense: licenses.some((l) => l.validFrom <= now && l.expiresAt > now),
      walksLast30d: recent.filter((w) => w.startedAt >= since).length,
      onWalk: recent.some((w) => w.status === 'ACTIVE'),
      gppLicenses: licenses.map((l) => ({
        id: l.id,
        licenseRef: l.licenseRef,
        validFrom: l.validFrom.toISOString(),
        expiresAt: l.expiresAt.toISOString(),
        verifiedBy: { id: l.verifiedBy.id, displayName: fullName(l.verifiedBy) },
      })),
      authorizations: auths.map((a) => ({
        id: a.id,
        dogId: a.dogId,
        dogName: a.dog.name,
        boxCode: a.dog.locations[0]?.location.code ?? null,
        grantedAt: a.grantedAt.toISOString(),
        expiresAt: a.expiresAt?.toISOString() ?? null,
        active: !a.revokedAt && (!a.expiresAt || a.expiresAt > now),
      })),
      recentWalks: await this.walks.toDtos(recent, settings),
      incidents: incidents.map((i) => ({
        id: i.id,
        type: i.type,
        severity: i.severity,
        description: i.description,
        status: i.status,
        dogId: i.dogId,
        dogName: i.dog?.name ?? null,
        walkGroupId: i.walkGroupId,
        reportedBy: { id: i.reportedBy.id, displayName: fullName(i.reportedBy) },
        assignedTo: i.assignedTo ? { id: i.assignedTo.id, displayName: fullName(i.assignedTo) } : null,
        occurredAt: i.occurredAt.toISOString(),
        resolvedAt: i.resolvedAt?.toISOString() ?? null,
        needsVet: i.needsVet,
        vetReviewedAt: i.vetReviewedAt?.toISOString() ?? null,
        vetReviewedBy: null,
        vetOutcome: null,
      })),
      permissions: [...permissionsForRoles(roles)],
    };
  }

  async invite(ctx: AuthContext, dto: InvitationDto) {
    this.access.require(ctx, dto.centerId, 'user.manage');
    if (dto.role === 'ADMIN' && !this.access.center(ctx, dto.centerId).roles.includes('ADMIN'))
      throw Errors.forbidden('Solo administración puede invitar administradores.');
    const token = randomBytes(24).toString('base64url');
    const inv = await this.prisma.userInvitation.create({
      data: {
        centerId: dto.centerId,
        role: dto.role,
        email: dto.email?.toLowerCase() ?? null,
        proposedUsername: dto.proposedUsername ? normalizeUsername(dto.proposedUsername) : null,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
        createdById: ctx.user.id,
      },
    });
    await this.audit.log(ctx, {
      action: 'user.invite',
      entity: 'UserInvitation',
      entityId: inv.id,
      centerId: dto.centerId,
      after: { role: dto.role, email: dto.email ?? null },
    });
    // Sin correo transaccional configurado (§13.3): se devuelve el token para entregarlo por canal seguro.
    return { id: inv.id, token, expiresAt: inv.expiresAt.toISOString() };
  }

  async registrationRequests(ctx: AuthContext, centerId: string): Promise<RegistrationRequestDto[]> {
    this.access.require(ctx, centerId, 'user.manage');
    const rows = await this.prisma.registrationRequest.findMany({
      where: { centerId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      firstName: r.firstName,
      lastName: r.lastName,
      email: r.email,
      requestedRole: r.requestedRole as Role,
      state: r.state,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /** Aprobación tras comprobar identidad; nunca se asigna rol operativo automáticamente. */
  async review(ctx: AuthContext, id: string, dto: ReviewDto) {
    const req = await this.prisma.registrationRequest.findUnique({ where: { id } });
    if (!req || !ctx.centers.has(req.centerId)) throw Errors.notFound('Solicitud');
    this.access.require(ctx, req.centerId, 'user.manage');
    if (req.state !== 'PENDING') throw Errors.conflict('ALREADY_REVIEWED', 'La solicitud ya fue revisada.');
    const role = dto.role ?? 'VOLUNTEER';
    if (role === 'ADMIN') throw Errors.forbidden('No se puede aprobar como administración.');
    return this.prisma.$transaction(async (tx) => {
      const upd = await tx.registrationRequest.updateMany({
        where: { id, state: 'PENDING' },
        data: {
          state: dto.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          reviewedById: ctx.user.id,
          reviewedAt: new Date(),
          reviewNote: dto.note ?? null,
        },
      });
      if (upd.count !== 1) throw Errors.conflict('ALREADY_REVIEWED', 'La solicitud ya fue revisada.');
      let userId: string | null = null;
      if (dto.decision === 'APPROVE') {
        if (await tx.user.findUnique({ where: { username: req.username } }))
          throw Errors.conflict('USERNAME_TAKEN', 'El usuario ya existe.');
        const u = await tx.user.create({
          data: {
            username: req.username,
            firstName: req.firstName,
            lastName: req.lastName,
            email: req.email,
            passwordHash: req.passwordHash,
          },
        });
        await tx.membership.create({ data: { userId: u.id, centerId: req.centerId, role } });
        userId = u.id;
      }
      await this.audit.log(
        ctx,
        {
          action: `user.registration.${dto.decision.toLowerCase()}`,
          entity: 'RegistrationRequest',
          entityId: id,
          centerId: req.centerId,
          after: { role, userId },
          reason: dto.note ?? null,
        },
        tx,
      );
      return { ok: true, userId };
    });
  }

  async setRoles(ctx: AuthContext, userId: string, dto: RolesDto) {
    this.access.require(ctx, dto.centerId, 'user.manage');
    const isAdmin = this.access.center(ctx, dto.centerId).roles.includes('ADMIN');
    const current = await this.prisma.membership.findMany({ where: { userId, centerId: dto.centerId } });
    if (!isAdmin && (dto.roles.includes('ADMIN') || current.some((m) => m.role === 'ADMIN' && m.active)))
      throw Errors.forbidden('Solo administración gestiona el rol de administración.');
    if (userId === ctx.user.id && !dto.roles.includes('ADMIN') && current.some((m) => m.role === 'ADMIN'))
      throw Errors.invalid('SELF_DEMOTION', 'No puede retirarse su propio rol de administración.');
    await this.prisma.$transaction(async (tx) => {
      await tx.membership.updateMany({ where: { userId, centerId: dto.centerId }, data: { active: false } });
      for (const role of new Set(dto.roles)) {
        await tx.membership.upsert({
          where: { userId_centerId_role: { userId, centerId: dto.centerId, role } },
          update: { active: true },
          create: { userId, centerId: dto.centerId, role },
        });
      }
      await this.audit.log(
        ctx,
        {
          action: 'user.roles',
          entity: 'User',
          entityId: userId,
          centerId: dto.centerId,
          before: current.filter((m) => m.active).map((m) => m.role),
          after: dto.roles,
        },
        tx,
      );
    });
    return { ok: true };
  }

  async setStatus(ctx: AuthContext, userId: string, status: 'ACTIVE' | 'DISABLED') {
    const ms = await this.prisma.membership.findMany({ where: { userId } });
    const c = ms.find((m) => this.access.has(ctx, m.centerId, 'user.manage'));
    if (!c) throw Errors.notFound('Persona');
    if (userId === ctx.user.id) throw Errors.invalid('SELF_DISABLE', 'No puede desactivar su propia cuenta.');
    await this.prisma.user.update({ where: { id: userId }, data: { status } });
    if (status === 'DISABLED')
      await this.prisma.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    await this.audit.log(ctx, {
      action: 'user.status',
      entity: 'User',
      entityId: userId,
      centerId: c.centerId,
      after: { status },
    });
    return { ok: true };
  }

  async licenses(ctx: AuthContext, userId: string) {
    const ms = await this.prisma.membership.findMany({ where: { userId } });
    if (
      userId !== ctx.user.id &&
      !ms.some(
        (m) =>
          this.access.has(ctx, m.centerId, 'license.manage') ||
          this.access.has(ctx, m.centerId, 'authorization.grant'),
      )
    )
      throw Errors.notFound('Persona');
    return this.prisma.gppLicense.findMany({ where: { userId }, orderBy: { expiresAt: 'desc' } });
  }

  /** Alta de licencia GPP verificada (sin subir documentos personales salvo aprobación legal). */
  async addLicense(ctx: AuthContext, userId: string, dto: LicenseDto) {
    const ms = await this.prisma.membership.findMany({ where: { userId, active: true } });
    const c = ms.find((m) => this.access.has(ctx, m.centerId, 'license.manage'));
    if (!c) throw Errors.forbidden('Requiere license.manage en un centro de la persona.');
    if (new Date(dto.expiresAt) <= new Date(dto.validFrom))
      throw Errors.invalid('INVALID_RANGE', 'La caducidad debe ser posterior al inicio.');
    const l = await this.prisma.gppLicense.create({
      data: {
        userId,
        licenseRef: dto.licenseRef ?? null,
        validFrom: new Date(dto.validFrom),
        expiresAt: new Date(dto.expiresAt),
        verifiedById: ctx.user.id,
      },
    });
    await this.audit.log(ctx, {
      action: 'license.add',
      entity: 'GppLicense',
      entityId: l.id,
      centerId: c.centerId,
      after: { userId, validFrom: dto.validFrom, expiresAt: dto.expiresAt },
    });
    return l;
  }
}

@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('centers/:centerId/users')
  list(@Ctx() ctx: AuthContext, @Param('centerId', ParseUUIDPipe) centerId: string) {
    return this.users.list(ctx, centerId);
  }

  @Get('users/:id')
  detail(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.detail(ctx, id);
  }

  @Post('users/invitations')
  invite(@Ctx() ctx: AuthContext, @Body() dto: InvitationDto) {
    return this.users.invite(ctx, dto);
  }

  @Get('centers/:centerId/registration-requests')
  requests(@Ctx() ctx: AuthContext, @Param('centerId', ParseUUIDPipe) centerId: string) {
    return this.users.registrationRequests(ctx, centerId);
  }

  @Patch('users/registration-requests/:id')
  review(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDto) {
    return this.users.review(ctx, id, dto);
  }

  @Patch('users/:id/roles')
  roles(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RolesDto) {
    return this.users.setRoles(ctx, id, dto);
  }

  @Patch('users/:id/status')
  status(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusDto) {
    return this.users.setStatus(ctx, id, dto.status);
  }

  @Get('users/:id/gpp-licenses')
  licenses(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.licenses(ctx, id);
  }

  @Post('users/:id/gpp-licenses')
  addLicense(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LicenseDto) {
    return this.users.addLicense(ctx, id, dto);
  }
}

@Module({ imports: [WalksModule, DogsModule], providers: [UsersService], controllers: [UsersController] })
export class UsersModule {}
