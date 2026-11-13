import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { bootApp, loginAs, seedFixture, type Fixture } from './helpers.js';

let app: INestApplication;
let prisma: PrismaService;
let f: Fixture;

beforeAll(async () => {
  ({ app, prisma } = await bootApp());
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  f = await seedFixture(app, prisma);
});

const roster = (deviceId: string) =>
  request(app.getHttpServer()).get(`/api/v1/public/devices/${deviceId}/login-roster`);

describe('Selector de usuarios en el login de tablets', () => {
  it('desactivado por defecto: la tablet no recibe ninguna persona', async () => {
    const res = await roster(f.deviceA);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ enabled: false, users: [] });
  });

  it('activado en Configuración: solo personal activo del centro de la tablet, sin correos ni roles', async () => {
    const coord = await loginAs(app, 'coord.a');
    const upd = await coord.patch(`/centers/${f.centerA}/settings`, { loginUserPicker: true });
    expect(upd.status).toBe(200);
    expect(upd.body.data.settings.loginUserPicker).toBe(true);
    await prisma.user.update({ where: { id: f.users.etologia }, data: { status: 'DISABLED' } });

    const res = await roster(f.deviceA);
    expect(res.status).toBe(200);
    const { enabled, users } = res.body.data as {
      enabled: boolean;
      users: Record<string, unknown>[];
    };
    expect(enabled).toBe(true);
    const names = users.map((u) => u['username']);
    expect(names).toContain('coord.a');
    expect(names).toContain('vol.a');
    expect(names).not.toContain('coord.b'); // otro centro
    expect(names).not.toContain('eto.a'); // usuario desactivado
    for (const u of users) expect(Object.keys(u).sort()).toEqual(['displayName', 'photoUrl', 'username']);
  });

  it('tablet revocada o inexistente → 404', async () => {
    const coord = await loginAs(app, 'coord.a');
    await coord.patch(`/centers/${f.centerA}/settings`, { loginUserPicker: true });
    await coord.post(`/devices/${f.deviceA}/revoke`);
    expect((await roster(f.deviceA)).status).toBe(404);
    expect((await roster('00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('cambiar el ajuste exige permiso de configuración del centro', async () => {
    const vol = await loginAs(app, 'vol.a');
    const res = await vol.patch(`/centers/${f.centerA}/settings`, { loginUserPicker: true });
    expect(res.status).toBe(403);
  });
});
