import { Global, Injectable, Module } from '@nestjs/common';
import type { Permission } from '@kanimasave/shared';
import type { AuthContext, CenterAccess } from '../common/context.js';
import { Errors } from '../common/errors.js';

/**
 * Autorización en servidor (§5.1): membresía de centro + permiso de capacidad.
 * Un centro sin membresía responde 404 para no revelar recursos ajenos (IDOR).
 */
@Injectable()
export class AccessService {
  center(ctx: AuthContext, centerId: string): CenterAccess {
    const c = ctx.centers.get(centerId);
    if (!c) throw Errors.notFound('Centro');
    return c;
  }

  require(ctx: AuthContext, centerId: string, ...perms: Permission[]): CenterAccess {
    const c = this.center(ctx, centerId);
    for (const p of perms) if (!c.permissions.has(p)) throw Errors.forbidden(`Requiere permiso ${p}.`);
    return c;
  }

  /** Requiere al menos uno de los permisos. */
  requireAny(ctx: AuthContext, centerId: string, ...perms: Permission[]): CenterAccess {
    const c = this.center(ctx, centerId);
    if (!perms.some((p) => c.permissions.has(p)))
      throw Errors.forbidden(`Requiere uno de: ${perms.join(', ')}.`);
    return c;
  }

  has(ctx: AuthContext, centerId: string, perm: Permission): boolean {
    return ctx.centers.get(centerId)?.permissions.has(perm) ?? false;
  }

  permissions(ctx: AuthContext, centerId: string): Set<Permission> {
    return ctx.centers.get(centerId)?.permissions ?? new Set();
  }
}

@Global()
@Module({ providers: [AccessService], exports: [AccessService] })
export class AccessModule {}
