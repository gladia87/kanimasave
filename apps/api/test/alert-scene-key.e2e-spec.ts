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

type SceneAlert = { id: string; sceneKey: string | null };

describe('Box de las alertas de un perro', () => {
  it('sigue al perro cuando cambia de box (el plano marca el box donde está ahora)', async () => {
    const coord = await loginAs(app, 'coord.a');
    const b02 = await prisma.location.create({
      data: { centerId: f.centerA, code: 'B02', name: 'Box 2', type: 'BOX', sceneKey: 'k1-02' },
    });
    const yard = await prisma.location.create({
      data: { centerId: f.centerA, code: 'PATIO', name: 'Patio', type: 'YARD', sceneKey: 'yard' },
    });

    const created = await coord.post(`/centers/${f.centerA}/alerts`, {
      severity: 'HIGH',
      title: 'Cojea',
      dogId: f.dogPlain2,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.sceneKey).toBe('k1-01');
    // Alerta manual con una ubicación que no es un box: se respeta tal cual.
    const pinned = await coord.post(`/centers/${f.centerA}/alerts`, {
      severity: 'HIGH',
      title: 'Revisar en el patio',
      dogId: f.dogPlain2,
      sceneKey: 'yard',
    });

    const moved = await coord.post(`/dogs/${f.dogPlain2}/movements`, { locationId: b02.id });
    expect(moved.status).toBe(201);

    const scene = (await coord.get(`/centers/${f.centerA}/scene`)).body.data;
    const byId = new Map<string, SceneAlert>(scene.alerts.map((a: SceneAlert) => [a.id, a]));
    expect(byId.get(created.body.data.id)?.sceneKey).toBe('k1-02');
    expect(byId.get(pinned.body.data.id)?.sceneKey).toBe('yard');
    expect(yard.sceneKey).toBe('yard');
    // En la base de datos se conserva el box original (histórico).
    const stored = await prisma.alert.findUniqueOrThrow({ where: { id: created.body.data.id } });
    expect(stored.sceneKey).toBe('k1-01');
  });
});
