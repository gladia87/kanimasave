import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DogHistoryDto } from '@kanimasave/shared';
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

describe('Historial del perro: incidencias y avisos a lo largo del tiempo', () => {
  it('incluye incidencias resueltas, alertas y avisos veterinarios, con visibilidad por rol', async () => {
    const coord = await loginAs(app, 'coord.a');
    const inc = await coord.post(`/centers/${f.centerA}/incidents`, {
      type: 'Conducta',
      severity: 'MEDIUM',
      description: 'Tira de la correa (ficticio).',
      dogId: f.dogPlain,
    });
    expect(inc.status).toBe(201);
    // Se resuelve: debe seguir en el historial.
    await coord.patch(`/incidents/${inc.body.data.id}`, { status: 'RESOLVED', resolution: 'Revisado' });
    await coord.post(`/centers/${f.centerA}/alerts`, {
      severity: 'LOW',
      title: 'Revisar arnés',
      dogId: f.dogPlain,
    });
    const vet = await loginAs(app, 'vet.a');
    await vet.post(`/centers/${f.centerA}/vet-notices`, { dogId: f.dogPlain, note: 'Oído (ficticio)' });

    const h = await coord.get(`/dogs/${f.dogPlain}/history`);
    expect(h.status).toBe(200);
    const data = h.body.data as DogHistoryDto;
    expect(data.incidents).toHaveLength(1);
    expect(data.incidents[0]!.status).toBe('RESOLVED');
    // Las alertas automáticas de la incidencia y del aviso no se duplican en `alerts`.
    expect(data.alerts.map((a) => a.kind)).toEqual(['MANUAL']);
    // El fixture ya trae un aviso veterinario para este perro: 2 en total, el más reciente primero.
    expect(data.vetNotices).toHaveLength(2);
    expect(data.hiddenCount).toBe(0);

    // Veterinaria ve la nota del aviso; el voluntariado no ve incidencias ajenas ni alertas manuales.
    const hv = (await vet.get(`/dogs/${f.dogPlain}/history`)).body.data as DogHistoryDto;
    expect(hv.vetNotices.map((v) => v.note)).toEqual(['Oído (ficticio)', 'NOTA-VET-PRIVADA']);
    const vol = await loginAs(app, 'vol.a');
    const hvol = (await vol.get(`/dogs/${f.dogPlain}/history`)).body.data as DogHistoryDto;
    expect(hvol.incidents).toHaveLength(0);
    expect(hvol.alerts).toHaveLength(0);
    expect(hvol.hiddenCount).toBe(2);
    expect(hvol.vetNotices.every((v) => v.note === null)).toBe(true);

    // Otro centro no accede.
    const other = await loginAs(app, 'coord.b');
    expect((await other.get(`/dogs/${f.dogPlain}/history`)).status).toBe(404);
  });
});
