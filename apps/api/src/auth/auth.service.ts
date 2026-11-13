import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import type { MeDto, Permission, Role } from '@kanimasave/shared';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import type { AuthContext } from '../common/context.js';
import { DomainError, Errors } from '../common/errors.js';
import { AuditService } from '../audit/audit.service.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sha256 } from './session.guard.js';

/** Parámetros Argon2id (OWASP: m=19 MiB, t=2, p=1). Revisar en el endurecimiento. */
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 };
// Hash ficticio para igualar tiempos cuando el usuario no existe (evita enumeración).
let dummyHash: string | null = null;

export const hashPassword = (pw: string) => hash(pw, ARGON);

export function normalizeUsername(u: string): string {
  return u.trim().toLowerCase().normalize('NFKC');
}

export function assertPasswordPolicy(pw: string, username: string): void {
  if (pw.length < 10)
    throw Errors.invalid('WEAK_PASSWORD', 'La contraseña debe tener al menos 10 caracteres.');
  if (pw.toLowerCase().includes(username.toLowerCase()))
    throw Errors.invalid('WEAK_PASSWORD', 'La contraseña no puede contener el nombre de usuario.');
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) throw Errors.invalid('WEAK_PASSWORD', 'Use letras y números.');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
  ) {}

  /** Login por usuario (o correo) + contraseña. Bloqueo temporal tras fallos consecutivos. */
  async login(
    identifier: string,
    password: string,
    meta: { ip: string | null; userAgent: string | null; deviceId: string | null; requestId: string },
  ) {
    const id = normalizeUsername(identifier);
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ username: id }, { email: id }], deletedAt: null },
    });
    const fail = async (reason: string) => {
      await this.audit.log(null, {
        action: 'auth.login',
        entity: 'User',
        entityId: user?.id ?? null,
        result: 'DENIED',
        reason,
        after: { identifier: id, ip: meta.ip },
      });
      return new DomainError('INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos.', 401);
    };
    if (!user) {
      dummyHash ??= await hashPassword('dummy-password-0');
      await verify(dummyHash, password).catch(() => false);
      throw await fail('unknown-user');
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await this.audit.log(null, {
        action: 'auth.login',
        entity: 'User',
        entityId: user.id,
        result: 'DENIED',
        reason: 'locked',
      });
      throw new DomainError(
        'ACCOUNT_LOCKED',
        'Cuenta bloqueada temporalmente por intentos fallidos. Inténtelo más tarde.',
        423,
      );
    }
    const ok = await verify(user.passwordHash, password).catch(() => false);
    if (!ok) {
      const failures = user.failedLogins + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLogins: failures >= config.login.maxFailures ? 0 : failures,
          lockedUntil:
            failures >= config.login.maxFailures
              ? new Date(Date.now() + config.login.lockMinutes * 60_000)
              : null,
        },
      });
      throw await fail('bad-password');
    }
    if (user.status !== 'ACTIVE') throw await fail('disabled');
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    return this.issueSession(user.id, meta);
  }

  /**
   * SOLO DESARROLLO (reinicio de datos demo): abre sesión para un usuario recién recreado por el
   * seed, sin contraseña. El controlador que lo llama no existe en producción.
   */
  async devSessionFor(
    username: string,
    meta: { ip: string | null; userAgent: string | null; deviceId: string | null; requestId: string },
  ) {
    // Mismo usuario si el seed lo recrea; si no (p. ej. una cuenta creada a mano), «admin».
    const find = (u: string) =>
      this.prisma.user.findFirst({ where: { username: u, deletedAt: null, status: 'ACTIVE' } });
    const target = (await find(username)) ?? (await find('admin'));
    if (!target) throw new DomainError('INVALID_CREDENTIALS', 'Usuario no encontrado tras el reinicio.', 401);
    return this.issueSession(target.id, meta);
  }

  private async issueSession(
    userId: string,
    meta: { ip: string | null; userAgent: string | null; deviceId: string | null; requestId: string },
  ) {
    const user = { id: userId };
    const token = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(24).toString('base64url');
    const session = await this.prisma.session.create({
      data: {
        tokenHash: sha256(token),
        csrfToken,
        userId: user.id,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
        deviceId: meta.deviceId,
        expiresAt: new Date(Date.now() + config.session.ttlHours * 3_600_000),
      },
    });
    await this.audit.log(null, {
      action: 'auth.login',
      entity: 'User',
      entityId: user.id,
      after: { sessionId: session.id, deviceId: meta.deviceId },
    });
    return { token, expiresAt: session.expiresAt };
  }

  async logout(ctx: AuthContext): Promise<void> {
    await this.prisma.session.update({ where: { id: ctx.sessionId }, data: { revokedAt: new Date() } });
    await this.audit.log(ctx, { action: 'auth.logout', entity: 'Session', entityId: ctx.sessionId });
  }

  async me(ctx: AuthContext): Promise<MeDto> {
    return {
      user: {
        id: ctx.user.id,
        username: ctx.user.username,
        firstName: ctx.user.firstName,
        lastName: ctx.user.lastName,
        email: ctx.user.email,
        photoUrl: await this.media.signedUrl(ctx.user.photoAssetId),
      },
      memberships: [...ctx.centers.values()].map((c) => ({
        centerId: c.centerId,
        centerName: c.centerName,
        centerSlug: c.centerSlug,
        roles: c.roles,
        permissions: [...c.permissions] as Permission[],
      })),
      csrfToken: ctx.csrfToken,
    };
  }

  /** Solicitud de autorregistro: queda PENDING y sin permisos operativos (§5.2). */
  async requestRegistration(dto: {
    centerSlug: string;
    username: string;
    password: string;
    firstName: string;
    lastName: string;
    email?: string;
  }) {
    const username = normalizeUsername(dto.username);
    if (!/^[a-z0-9._-]{3,40}$/.test(username))
      throw Errors.invalid('INVALID_USERNAME', 'Usuario: 3-40 caracteres (letras, números, punto, guion).');
    assertPasswordPolicy(dto.password, username);
    const center = await this.prisma.center.findFirst({ where: { slug: dto.centerSlug, active: true } });
    if (!center) throw Errors.notFound('Centro');
    const taken =
      (await this.prisma.user.findUnique({ where: { username } })) ||
      (await this.prisma.registrationRequest.findFirst({ where: { username, state: 'PENDING' } }));
    if (taken) throw Errors.conflict('USERNAME_TAKEN', 'El nombre de usuario no está disponible.');
    const email = dto.email ? dto.email.trim().toLowerCase() : null;
    if (email && (await this.prisma.user.findUnique({ where: { email } })))
      throw Errors.conflict('EMAIL_TAKEN', 'Ese correo ya está registrado.');
    const req = await this.prisma.registrationRequest.create({
      data: {
        username,
        firstName: dto.firstName.trim(),
        lastName: dto.lastName.trim(),
        email,
        passwordHash: await hashPassword(dto.password),
        centerId: center.id,
        requestedRole: 'VOLUNTEER',
      },
    });
    await this.audit.log(null, {
      action: 'auth.register.request',
      entity: 'RegistrationRequest',
      entityId: req.id,
      centerId: center.id,
      after: { username },
    });
    return { id: req.id, state: req.state };
  }

  /** Alta por invitación de un solo uso. */
  async acceptInvitation(dto: {
    token: string;
    username: string;
    password: string;
    firstName: string;
    lastName: string;
    email?: string;
  }) {
    const inv = await this.prisma.userInvitation.findUnique({ where: { tokenHash: sha256(dto.token) } });
    if (!inv || inv.usedAt || inv.expiresAt.getTime() < Date.now())
      throw Errors.invalid('INVITATION_INVALID', 'La invitación no es válida o ha caducado.');
    const username = normalizeUsername(dto.username);
    if (!/^[a-z0-9._-]{3,40}$/.test(username))
      throw Errors.invalid('INVALID_USERNAME', 'Usuario: 3-40 caracteres (letras, números, punto, guion).');
    assertPasswordPolicy(dto.password, username);
    if (await this.prisma.user.findUnique({ where: { username } }))
      throw Errors.conflict('USERNAME_TAKEN', 'El nombre de usuario no está disponible.');
    const passwordHash = await hashPassword(dto.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const used = await tx.userInvitation.updateMany({
        where: { id: inv.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (used.count !== 1) throw Errors.invalid('INVITATION_INVALID', 'La invitación ya se ha utilizado.');
      const u = await tx.user.create({
        data: {
          username,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          email: (dto.email ?? inv.email)?.trim().toLowerCase() || null,
          passwordHash,
        },
      });
      await tx.membership.create({ data: { userId: u.id, centerId: inv.centerId, role: inv.role as Role } });
      await this.audit.log(
        null,
        {
          action: 'auth.invitation.accept',
          entity: 'User',
          entityId: u.id,
          centerId: inv.centerId,
          after: { username, role: inv.role },
        },
        tx,
      );
      return u;
    });
    return { userId: user.id };
  }

  async changePassword(ctx: AuthContext, current: string, next: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id } });
    if (!(await verify(user.passwordHash, current).catch(() => false)))
      throw new DomainError('INVALID_CREDENTIALS', 'La contraseña actual no es correcta.', 401);
    assertPasswordPolicy(next, user.username);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(next) },
    });
    // Revoca el resto de sesiones.
    await this.prisma.session.updateMany({
      where: { userId: user.id, id: { not: ctx.sessionId }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log(ctx, { action: 'auth.password.change', entity: 'User', entityId: user.id });
  }
}
