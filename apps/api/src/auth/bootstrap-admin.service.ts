import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { verify } from '@node-rs/argon2';
import { AuditService } from '../audit/audit.service.js';
import { config } from '../config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword, normalizeUsername } from './auth.service.js';

/**
 * Administrador de despliegue: si `BOOTSTRAP_ADMIN_USERNAME` y `BOOTSTRAP_ADMIN_PASSWORD` están
 * definidas (Dokploy, nunca en Git), al arrancar la API y tras «Reiniciar datos de prueba» se
 * garantiza que ese usuario existe, está activo, tiene esa contraseña y el rol ADMIN en todos los
 * centros activos. Idempotente: si ya está todo bien no escribe nada.
 *
 * La contraseña se fija tal cual, sin la política de contraseñas de la app (es una decisión de
 * quien despliega); si es débil solo se avisa en el log.
 */
@Injectable()
export class BootstrapAdminService implements OnApplicationBootstrap {
  private readonly log = new Logger('BootstrapAdmin');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.ensure();
    } catch (e) {
      // No impide arrancar la API: el resto de usuarios sigue pudiendo entrar.
      this.log.error(`No se pudo asegurar el administrador de despliegue: ${(e as Error).message}`);
    }
  }

  async ensure(): Promise<void> {
    const { username: rawUsername, password } = config.bootstrapAdmin;
    if (!rawUsername || !password) return;
    const username = normalizeUsername(rawUsername);
    if (password.length < 10)
      this.log.warn(`La contraseña de «${username}» no cumple la política (mín. 10 caracteres).`);

    let user = await this.prisma.user.findUnique({ where: { username } });
    let action: 'created' | 'updated' | null = null;
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          username,
          firstName: 'Administración',
          lastName: 'Despliegue',
          passwordHash: await hashPassword(password),
        },
      });
      action = 'created';
    } else {
      const passwordOk = await verify(user.passwordHash, password).catch(() => false);
      const usable =
        user.status === 'ACTIVE' && !user.deletedAt && !user.lockedUntil && user.failedLogins === 0;
      if (!passwordOk || !usable) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: {
            ...(passwordOk ? {} : { passwordHash: await hashPassword(password) }),
            status: 'ACTIVE',
            deletedAt: null,
            lockedUntil: null,
            failedLogins: 0,
          },
        });
        action = 'updated';
      }
    }

    const centers = await this.prisma.center.findMany({ where: { active: true }, select: { id: true } });
    const memberships = await this.prisma.membership.findMany({
      where: { userId: user.id, role: 'ADMIN' },
      select: { centerId: true, active: true },
    });
    const have = new Map(memberships.map((m) => [m.centerId, m.active]));
    const missing = centers.filter((c) => !have.has(c.id)).map((c) => c.id);
    const inactive = centers.filter((c) => have.get(c.id) === false).map((c) => c.id);
    if (missing.length)
      await this.prisma.membership.createMany({
        data: missing.map((centerId) => ({ userId: user.id, centerId, role: 'ADMIN' as const })),
        skipDuplicates: true,
      });
    if (inactive.length)
      await this.prisma.membership.updateMany({
        where: { userId: user.id, role: 'ADMIN', centerId: { in: inactive } },
        data: { active: true },
      });
    if (missing.length || inactive.length) action ??= 'updated';

    if (!action) return;
    await this.audit.log(null, {
      action: `auth.bootstrap-admin.${action}`,
      entity: 'User',
      entityId: user.id,
      after: { username, adminCenters: centers.length },
    });
    this.log.warn(
      `Administrador de despliegue «${username}» ${action === 'created' ? 'creado' : 'actualizado'} (ADMIN en ${centers.length} centros).`,
    );
  }
}
