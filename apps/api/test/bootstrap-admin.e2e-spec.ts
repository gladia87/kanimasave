import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// helpers (→ main → AppModule) debe cargarse antes que el servicio: importarlo primero entra en el
// ciclo auth.service ↔ auth.module por el lado equivocado y AuthModule vería AuthService sin definir.
import { ORIGIN, bootApp, seedFixture, type Fixture } from './helpers.js';
import { BootstrapAdminService } from '../src/auth/bootstrap-admin.service.js';
import { config } from '../src/config.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

let app: INestApplication;
let prisma: PrismaService;
let service: BootstrapAdminService;
let f: Fixture;

const USERNAME = 'Programador@Prueba.com';
const NORMALIZED = 'programador@prueba.com';

beforeAll(async () => {
  ({ app, prisma } = await bootApp());
  service = app.get(BootstrapAdminService);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  f = await seedFixture(app, prisma);
  config.bootstrapAdmin = { username: USERNAME, password: 'p' };
});
afterEach(() => {
  config.bootstrapAdmin = { username: null, password: null };
});

const login = (username: string, password: string) =>
  request(app.getHttpServer()).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ username, password });

const adminCenters = async () =>
  (
    await prisma.membership.findMany({
      where: { user: { username: NORMALIZED }, role: 'ADMIN', active: true },
      select: { centerId: true },
    })
  )
    .map((m) => m.centerId)
    .sort();

describe('Administrador de despliegue (BOOTSTRAP_ADMIN_*)', () => {
  it('sin variables no hace nada', async () => {
    config.bootstrapAdmin = { username: null, password: null };
    await service.ensure();
    expect(await prisma.user.count({ where: { username: NORMALIZED } })).toBe(0);
  });

  it('crea el usuario con ADMIN en todos los centros y permite entrar aunque la contraseña sea corta', async () => {
    await service.ensure();
    expect(await adminCenters()).toEqual([f.centerA, f.centerB].sort());
    expect((await login(NORMALIZED, 'p')).status).toBe(200);
    expect((await login(NORMALIZED, 'otra')).status).toBe(401);
  });

  it('es idempotente y repara contraseña, bloqueo, baja y centros nuevos', async () => {
    await service.ensure();
    const audits = () => prisma.auditLog.count({ where: { action: { startsWith: 'auth.bootstrap-admin' } } });
    const before = await audits();
    await service.ensure();
    expect(await audits()).toBe(before); // sin cambios, no escribe

    const user = await prisma.user.findUniqueOrThrow({ where: { username: NORMALIZED } });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: 'x',
        status: 'DISABLED',
        lockedUntil: new Date(Date.now() + 60_000),
        failedLogins: 3,
      },
    });
    await prisma.membership.updateMany({
      where: { userId: user.id, centerId: f.centerA },
      data: { active: false },
    });
    const centerC = (await prisma.center.create({ data: { name: 'Centro C', slug: 'c', settings: {} } })).id;

    await service.ensure();
    expect(await adminCenters()).toEqual([f.centerA, f.centerB, centerC].sort());
    expect((await login(NORMALIZED, 'p')).status).toBe(200);
    expect(await audits()).toBe(before + 1);
  });
});
