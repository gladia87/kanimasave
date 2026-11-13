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

const manual = (title: string) => ({ severity: 'HIGH', title, dogId: undefined as string | undefined });

describe('Seguimientos (kanban de alertas)', () => {
  it('«Hacer seguimiento» exige alerta asignada, crea la tarea y la mueve hasta resolver la alerta', async () => {
    const coord = await loginAs(app, 'coord.a');
    const alert = (await coord.post(`/centers/${f.centerA}/alerts`, manual('Valla rota en patio'))).body.data;
    expect(alert.tracking).toBeNull();

    const unassigned = await coord.post(`/alerts/${alert.id}/tracking`);
    expect(unassigned.status).toBe(422);
    expect(unassigned.body.code ?? unassigned.body.error?.code).toBe('ALERT_UNASSIGNED');

    await coord.patch(`/alerts/${alert.id}`, { assignedToId: f.users.volA });
    const created = await coord.post(`/alerts/${alert.id}/tracking`);
    expect(created.status).toBe(201);
    const task = created.body.data;
    expect(task.stage).toBe('TODO');
    expect(task.assignedTo.id).toBe(f.users.volA);

    // Idempotente y visible en la alerta.
    const again = await coord.post(`/alerts/${alert.id}/tracking`);
    expect(again.body.data.id).toBe(task.id);
    const alerts = (await coord.get(`/centers/${f.centerA}/alerts`)).body.data;
    const a = alerts.find((x: { id: string }) => x.id === alert.id);
    expect(a.state).toBe('ACKNOWLEDGED');
    expect(a.tracking).toEqual({ id: task.id, stage: 'TODO' });

    // La persona responsable avanza la tarea y deja una nota.
    const vol = await loginAs(app, 'vol.a');
    const board = (await vol.get(`/centers/${f.centerA}/tracking`)).body.data;
    expect(board.map((t: { id: string }) => t.id)).toEqual([task.id]);
    const moved = await vol.patch(`/tracking/${task.id}`, { stage: 'IN_PROGRESS', position: 0 });
    expect(moved.body.data.stage).toBe('IN_PROGRESS');
    const noted = await vol.post(`/tracking/${task.id}/notes`, { body: 'Pedido material a mantenimiento' });
    expect(
      noted.body.data.notes.map((n: { body: string | null; toStage: string | null }) => n.body ?? n.toStage),
    ).toEqual(['TODO', 'IN_PROGRESS', 'Pedido material a mantenimiento']);
    // Solo coordinación reasigna.
    expect((await vol.patch(`/tracking/${task.id}`, { assignedToId: f.users.coordA })).status).toBe(403);

    // «Resuelta» resuelve la alerta y cierra la tarea.
    const done = await vol.patch(`/tracking/${task.id}`, {
      stage: 'DONE',
      note: '  Valla reparada por mantenimiento  ',
    });
    expect(done.body.data.stage).toBe('DONE');
    // La nota de cierre queda justo después del paso a «Resuelta».
    expect(
      done.body.data.notes
        .slice(-2)
        .map((n: { body: string | null; toStage: string | null }) => n.body ?? n.toStage),
    ).toEqual(['DONE', 'Valla reparada por mantenimiento']);
    expect(done.body.data.alertState).toBe('RESOLVED');
    expect((await prisma.alert.findUniqueOrThrow({ where: { id: alert.id } })).state).toBe('RESOLVED');
    expect((await vol.patch(`/tracking/${task.id}`, { stage: 'TODO' })).status).toBe(409);
  });

  it('resolver la alerta («Alerta Resuelta») lleva su tarea a la columna Resuelta', async () => {
    const coord = await loginAs(app, 'coord.a');
    const alert = (await coord.post(`/centers/${f.centerA}/alerts`, manual('Bebedero averiado'))).body.data;
    await coord.patch(`/alerts/${alert.id}`, { assignedToId: f.users.coordA });
    const task = (await coord.post(`/alerts/${alert.id}/tracking`)).body.data;
    await coord.patch(`/alerts/${alert.id}`, { assignedToId: f.users.volA });
    await coord.patch(`/alerts/${alert.id}`, { state: 'RESOLVED' });
    const t = (await coord.get(`/centers/${f.centerA}/tracking`)).body.data.find(
      (x: { id: string }) => x.id === task.id,
    );
    expect(t.stage).toBe('DONE');
    expect(t.assignedTo.id).toBe(f.users.volA);
    expect(t.completedAt).not.toBeNull();
  });

  it('el voluntariado no ve seguimientos ajenos ni de otros centros', async () => {
    const coord = await loginAs(app, 'coord.a');
    const alert = (await coord.post(`/centers/${f.centerA}/alerts`, manual('Puerta del box'))).body.data;
    await coord.patch(`/alerts/${alert.id}`, { assignedToId: f.users.coordA });
    const task = (await coord.post(`/alerts/${alert.id}/tracking`)).body.data;
    const vol = await loginAs(app, 'vol.a');
    expect((await vol.get(`/centers/${f.centerA}/tracking`)).body.data).toEqual([]);
    expect((await vol.patch(`/tracking/${task.id}`, { stage: 'WAITING' })).status).toBe(403);
    const coordB = await loginAs(app, 'coord.b');
    expect((await coordB.patch(`/tracking/${task.id}`, { stage: 'WAITING' })).status).toBe(404);
  });
});
