import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { permissionsForRoles, type Role } from '@kanimasave/shared';
import { createHash, timingSafeEqual } from 'node:crypto';
import { config, sessionCookieName } from '../config.js';
import { IS_PUBLIC, type AuthContext, type KanimaSaveRequest, type CenterAccess } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Guard global: sesión por cookie HttpOnly + CSRF (cabecera `X-CSRF-Token`) en escrituras.
 * Expira por TTL absoluto y por inactividad.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<KanimaSaveRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    const token = (req.cookies as Record<string, string> | undefined)?.[
      sessionCookieName(req.header('x-client-app'))
    ];
    const auth = token ? await this.resolve(token, req) : null;
    if (auth) req.auth = auth;
    if (isPublic) return true;
    if (!auth) throw Errors.unauthenticated();
    if (MUTATING.has(req.method)) {
      const header = req.header('x-csrf-token') ?? '';
      if (!header || !safeEqual(header, auth.csrfToken)) throw Errors.csrf();
    }
    return true;
  }

  async resolve(
    token: string,
    req: { ip?: string; header(name: string): string | undefined; requestId?: string },
  ): Promise<AuthContext | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: {
        user: {
          include: {
            memberships: { where: { active: true, center: { active: true } }, include: { center: true } },
          },
        },
      },
    });
    const now = Date.now();
    if (!session || session.revokedAt || session.expiresAt.getTime() < now) return null;
    if (now - session.lastSeenAt.getTime() > config.session.idleMinutes * 60_000) return null;
    if (session.user.status !== 'ACTIVE' || session.user.deletedAt) return null;
    if (now - session.lastSeenAt.getTime() > 60_000) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    }
    const centers = new Map<string, CenterAccess>();
    for (const m of session.user.memberships) {
      const cur = centers.get(m.centerId) ?? {
        centerId: m.centerId,
        centerName: m.center.name,
        centerSlug: m.center.slug,
        timezone: m.center.timezone,
        roles: [] as Role[],
        permissions: new Set(),
      };
      cur.roles.push(m.role as Role);
      cur.permissions = permissionsForRoles(cur.roles);
      centers.set(m.centerId, cur);
    }
    const deviceHeader = req.header('x-device-id');
    return {
      requestId: req.requestId ?? 'n/a',
      sessionId: session.id,
      csrfToken: session.csrfToken,
      user: {
        id: session.user.id,
        username: session.user.username,
        firstName: session.user.firstName,
        lastName: session.user.lastName,
        email: session.user.email,
        photoAssetId: session.user.photoAssetId,
      },
      centers,
      deviceId: deviceHeader && /^[0-9a-f-]{36}$/i.test(deviceHeader) ? deviceHeader : session.deviceId,
      ip: req.ip ?? null,
    };
  }
}
