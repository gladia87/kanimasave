import type { INestApplication } from '@nestjs/common';
import { hhmmToMinutes, localTime } from '@kanimasave/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AlertsScheduler } from '../src/alerts/alerts.module.js';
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

interface Row {
  dogId: string;
  record: {
    id: string;
    grams: number;
    specialDiet: boolean;
    intake: string | null;
    servedBy: { id: string };
  } | null;
}

describe('Comedor: plan, raciones e inventario de comida', () => {
  it('sirve según el plan, descuenta el pienso, registra el consumo y deshacer repone el stock', async () => {
    const coord = await loginAs(app, 'coord.a');
    const item = await coord.post(`/centers/${f.centerA}/inventory`, {
      area: 'DINING',
      name: 'Pienso adulto',
      unit: 'kg',
      quantity: 10,
      minQuantity: 2,
    });
    expect(item.status).toBe(201);
    const foodId = item.body.data.id as string;
    const plan = await coord.patch(`/dogs/${f.dogPlain}/feeding-plan`, {
      foodItemId: foodId,
      rationGrams: 250,
      mealShifts: ['MORNING', 'EVENING'],
      dietNote: 'Pienso renal',
    });
    expect(plan.status).toBe(200);

    // Solo aparecen los perros que comen en ese turno.
    const midday = await coord.get(`/centers/${f.centerA}/feeding?shift=MIDDAY`);
    expect(midday.body.data.dogs.some((d: Row) => d.dogId === f.dogPlain)).toBe(false);

    const r1 = await coord.post(`/centers/${f.centerA}/feeding`, { dogId: f.dogPlain, shift: 'MORNING' });
    expect(r1.status).toBe(201);
    const r2 = await coord.post(`/centers/${f.centerA}/feeding`, { dogId: f.dogPlain, shift: 'MORNING' });
    expect(r2.status).toBe(409);
    expect(r2.body.error.code).toBe('FEEDING_ALREADY_SERVED');

    const inv = await coord.get(`/centers/${f.centerA}/inventory?area=DINING`);
    const food = inv.body.data.find((i: { id: string }) => i.id === foodId);
    expect(food.quantity).toBeCloseTo(9.75);
    expect(food.dailyUse).toBeCloseTo(0.5);
    expect(food.daysLeft).toBe(19);

    const b = await coord.get(`/centers/${f.centerA}/feeding?shift=MORNING`);
    const row = b.body.data.dogs.find((d: Row) => d.dogId === f.dogPlain) as Row;
    expect(row.record!.grams).toBe(250);
    expect(row.record!.specialDiet).toBe(true);
    expect(row.record!.servedBy.id).toBe(coord.userId);

    const intake = await coord.patch(`/feeding/${row.record!.id}/intake`, { intake: 'PARTIAL' });
    expect(intake.status).toBe(200);
    const b2 = await coord.get(`/centers/${f.centerA}/feeding?shift=MORNING`);
    expect(b2.body.data.dogs.find((d: Row) => d.dogId === f.dogPlain).record.intake).toBe('PARTIAL');

    expect((await coord.delete(`/feeding/${row.record!.id}`)).status).toBe(200);
    const inv2 = await coord.get(`/centers/${f.centerA}/inventory?area=DINING`);
    expect(inv2.body.data.find((i: { id: string }) => i.id === foodId).quantity).toBeCloseTo(10);
  });

  it('voluntariado consulta pero no registra; otro centro no ve nada', async () => {
    const vol = await loginAs(app, 'vol.a');
    expect((await vol.get(`/centers/${f.centerA}/feeding`)).status).toBe(200);
    const r = await vol.post(`/centers/${f.centerA}/feeding`, { dogId: f.dogPlain, shift: 'MORNING' });
    expect(r.status).toBe(403);
    expect((await vol.patch(`/dogs/${f.dogPlain}/feeding-plan`, { rationGrams: 100 })).status).toBe(403);
    const other = await loginAs(app, 'coord.b');
    expect((await other.get(`/centers/${f.centerA}/feeding`)).status).toBe(404);
    const cross = await other.post(`/centers/${f.centerB}/feeding`, { dogId: f.dogPlain, shift: 'MORNING' });
    expect(cross.status).toBe(404);
  });

  it('rechaza turnos no válidos y fechas futuras', async () => {
    const coord = await loginAs(app, 'coord.a');
    expect((await coord.get(`/centers/${f.centerA}/feeding?shift=NOCHE`)).status).toBe(422);
    const r = await coord.post(`/centers/${f.centerA}/feeding`, {
      dogId: f.dogPlain,
      shift: 'MORNING',
      date: '2999-01-01',
    });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('FEEDING_FUTURE');
  });
});

describe('Comedor: horario de turnos y alertas de comida no registrada', () => {
  interface A {
    id: string;
    kind: string;
    severity: string;
    state: string;
    dogId: string | null;
  }
  const mealAlerts = async (c: Awaited<ReturnType<typeof loginAs>>, dogId: string) =>
    ((await c.get(`/centers/${f.centerA}/alerts?state=ALL`)).body.data as A[]).filter(
      (a) => a.kind === 'MEAL_MISSED' && a.dogId === dogId,
    );

  it('valida el horario y los márgenes', async () => {
    const coord = await loginAs(app, 'coord.a');
    const url = `/centers/${f.centerA}/settings`;
    const bad = await coord.patch(url, {
      mealShiftTimes: { MORNING: '14:00', MIDDAY: '13:00', EVENING: '19:00' },
    });
    expect(bad.body.error.code).toBe('INVALID_MEAL_TIMES');
    const fmt = await coord.patch(url, {
      mealShiftTimes: { MORNING: '8:00', MIDDAY: '13:00', EVENING: '19:00' },
    });
    expect(fmt.status).toBe(422);
    const th = await coord.patch(url, { mealAlertMinutes: 120, mealIncidentMinutes: 60 });
    expect(th.body.error.code).toBe('INVALID_MEAL_THRESHOLDS');
    const ok = await coord.patch(url, {
      mealShiftTimes: { MORNING: '07:30', MIDDAY: '13:00', EVENING: '19:30' },
      mealAlertMinutes: 90,
      mealIncidentMinutes: null,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.settings.mealShiftTimes.MORNING).toBe('07:30');
    expect(ok.body.data.settings.mealIncidentMinutes).toBeNull();
    const vol = await loginAs(app, 'vol.a');
    expect((await vol.patch(url, { mealAlertMinutes: 30 })).status).toBe(403);
  });

  it('alerta pasado el margen, escala a incidencia, se cierra al servir y no se reabre si se resuelve a mano', async () => {
    const coord = await loginAs(app, 'coord.a');
    const scheduler = app.get(AlertsScheduler);
    const center = await prisma.center.findUniqueOrThrow({ where: { id: f.centerA } });
    const now = new Date();
    const nowMin = hhmmToMinutes(localTime(now, center.timezone))!;
    if (nowMin < 30) return; // justo tras medianoche no hay margen suficiente para el turno de 00:00
    // El perro ya estaba en el centro a la hora del turno de mañana.
    await prisma.dog.update({
      where: { id: f.dogPlain },
      data: { createdAt: new Date(Date.now() - 2 * 86_400_000) },
    });
    await coord.patch(`/dogs/${f.dogPlain}/feeding-plan`, { mealShifts: ['MORNING'] });
    const set = (mealIncidentMinutes: number | null) =>
      coord.patch(`/centers/${f.centerA}/settings`, {
        mealShiftTimes: { MORNING: '00:00', MIDDAY: '23:58', EVENING: '23:59' },
        mealAlertMinutes: 5,
        mealIncidentMinutes,
      });

    // Desactivado: no se genera nada.
    await coord.patch(`/centers/${f.centerA}/settings`, { mealAlertMinutes: null });
    await scheduler.run(now);
    expect(await mealAlerts(coord, f.dogPlain)).toHaveLength(0);

    expect((await set(1440)).status).toBe(200);
    await scheduler.run(now);
    let open = (await mealAlerts(coord, f.dogPlain)).filter((a) => a.state !== 'RESOLVED');
    expect(open).toHaveLength(1);
    expect(open[0]!.severity).toBe('MEDIUM');

    // Pasado el margen de incidencia: misma alerta, gravedad alta.
    await set(10);
    await scheduler.run(now);
    open = (await mealAlerts(coord, f.dogPlain)).filter((a) => a.state !== 'RESOLVED');
    expect(open).toHaveLength(1);
    expect(open[0]!.severity).toBe('HIGH');

    // Registrar la ración la cierra; deshacerla hace que vuelva a abrirse.
    const served = await coord.post(`/centers/${f.centerA}/feeding`, { dogId: f.dogPlain, shift: 'MORNING' });
    expect(served.status).toBe(201);
    expect((await mealAlerts(coord, f.dogPlain)).every((a) => a.state === 'RESOLVED')).toBe(true);
    await scheduler.run(now);
    expect((await mealAlerts(coord, f.dogPlain)).every((a) => a.state === 'RESOLVED')).toBe(true);
    await coord.delete(`/feeding/${served.body.data.id}`);
    await scheduler.run(now);
    open = (await mealAlerts(coord, f.dogPlain)).filter((a) => a.state !== 'RESOLVED');
    expect(open).toHaveLength(1);

    // Resuelta a mano (p. ej. ayuno indicado): no se vuelve a abrir ese día.
    await coord.patch(`/alerts/${open[0]!.id}`, { state: 'RESOLVED', note: 'Ayuno por cirugía' });
    await scheduler.run(now);
    expect((await mealAlerts(coord, f.dogPlain)).every((a) => a.state === 'RESOLVED')).toBe(true);
  });
});
