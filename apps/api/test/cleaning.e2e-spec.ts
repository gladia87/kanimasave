import type { INestApplication } from '@nestjs/common';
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

const DAY = 864e5;

describe('Limpieza de boxes y dependencias', () => {
  it('registra limpiezas, calcula la próxima fecha y marca el box vencido en la escena', async () => {
    const coord = await loginAs(app, 'coord.a');
    const locs = (await coord.get(`/centers/${f.centerA}/locations`)).body.data;
    const box = locs.find((l: { code: string }) => l.code === 'B01');
    // Sin registros: toca limpiar ya (pero no hay fecha vencida → sin icono en la escena).
    expect(box.cleaning).toMatchObject({ status: 'NEVER', nextDue: null, effectiveIntervalDays: 7 });

    // Limpieza hace 9 días con intervalo 7 → vencida.
    const old = await coord.post(`/locations/${box.id}/cleanings`, {
      cleanedAt: new Date(Date.now() - 9 * DAY).toISOString(),
      note: 'Desinfección',
    });
    expect(old.status).toBe(201);
    expect(old.body.data.summary.status).toBe('OVERDUE');
    expect(old.body.data.summary.daysLeft).toBe(-2);
    expect(old.body.data.records[0]).toMatchObject({
      note: 'Desinfección',
      cleanedBy: { id: f.users.coordA },
    });
    let scene = (await coord.get(`/centers/${f.centerA}/scene`)).body.data;
    expect(scene.locations.find((l: { id: string }) => l.id === box.id).needsCleaning).toBe(true);

    // Limpieza ahora → al día, próxima dentro de 7 días; histórico ordenado (más reciente primero).
    const now = await coord.post(`/locations/${box.id}/cleanings`, {});
    expect(now.body.data.summary).toMatchObject({ status: 'OK', daysLeft: 7 });
    expect(now.body.data.records).toHaveLength(2);
    scene = (await coord.get(`/centers/${f.centerA}/scene`)).body.data;
    expect(scene.locations.find((l: { id: string }) => l.id === box.id).needsCleaning).toBe(false);

    // Intervalo propio del box.
    await coord.patch(`/locations/${box.id}`, { cleaningIntervalDays: 2 });
    const detail = (await coord.get(`/locations/${box.id}/cleanings`)).body.data;
    expect(detail.summary).toMatchObject({ intervalDays: 2, effectiveIntervalDays: 2, daysLeft: 2 });

    // Corregir un registro erróneo vuelve a dejarlo vencido.
    const del = await coord.delete(`/cleanings/${now.body.data.records[0].id}`);
    expect(del.body.data.summary.status).toBe('OVERDUE');
    expect(del.body.data.records).toHaveLength(1);

    // Nunca en el futuro.
    const future = await coord.post(`/locations/${box.id}/cleanings`, {
      cleanedAt: new Date(Date.now() + DAY).toISOString(),
    });
    expect(future.status).toBe(422);
  });

  it('las dependencias (oficina, aseos…) también se limpian; permisos y aislamiento entre centros', async () => {
    const coord = await loginAs(app, 'coord.a');
    const office = await coord.post(`/centers/${f.centerA}/locations`, {
      code: 'ofi',
      name: 'Oficina',
      type: 'OTHER',
      cleaningIntervalDays: 3,
    });
    expect(office.status).toBe(201);
    const id = office.body.data.id;
    const cleaned = await coord.post(`/locations/${id}/cleanings`, {});
    expect(cleaned.body.data).toMatchObject({ code: 'OFI', name: 'Oficina', type: 'OTHER' });
    expect(cleaned.body.data.summary).toMatchObject({ status: 'OK', daysLeft: 3 });

    // Voluntariado consulta pero no registra.
    const vol = await loginAs(app, 'vol.a');
    expect((await vol.get(`/locations/${id}/cleanings`)).status).toBe(200);
    expect((await vol.post(`/locations/${id}/cleanings`, {})).status).toBe(403);

    // Otro centro no ve nada.
    const other = await loginAs(app, 'coord.b');
    expect((await other.get(`/locations/${id}/cleanings`)).status).toBe(404);
    expect((await other.post(`/locations/${id}/cleanings`, {})).status).toBe(404);
    expect((await other.delete(`/cleanings/${cleaned.body.data.records[0].id}`)).status).toBe(404);
  });
});
