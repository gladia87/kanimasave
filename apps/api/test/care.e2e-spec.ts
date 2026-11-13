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

interface Slot {
  planId: string;
  slot: string;
  state: string;
  medication: string | null;
  record: { id: string } | null;
}

describe('Veterinaria: medicación, seguimientos, incidencias e inventario', () => {
  it('pauta → agenda del día → toma administrada descuenta del botiquín; deshacer repone', async () => {
    const vet = await loginAs(app, 'vet.a');
    const item = await vet.post(`/centers/${f.centerA}/inventory`, {
      area: 'VET',
      name: 'Meloxicam 1,5 mg',
      unit: 'comp',
      quantity: 20,
      minQuantity: 5,
    });
    const plan = await vet.post(`/centers/${f.centerA}/medication-plans`, {
      dogId: f.dogPlain,
      medication: 'Meloxicam',
      dose: '1 comprimido',
      times: ['08:00', '20:00'],
      withFood: true,
      itemId: item.body.data.id,
      doseAmount: 1,
    });
    expect(plan.status).toBe(201);
    const agenda = await vet.get(`/centers/${f.centerA}/vet/agenda`);
    expect(agenda.status).toBe(200);
    const slots = agenda.body.data.doses.filter((d: Slot) => d.planId === plan.body.data.id) as Slot[];
    expect(slots.map((s) => s.slot)).toEqual(['08:00', '20:00']);
    expect(slots[0]!.medication).toBe('Meloxicam');

    const body = { planId: plan.body.data.id, slot: '08:00', status: 'GIVEN' };
    const dose = await vet.post(`/centers/${f.centerA}/medication-doses`, body);
    expect(dose.status).toBe(201);
    const dup = await vet.post(`/centers/${f.centerA}/medication-doses`, body);
    expect(dup.body.error.code).toBe('DOSE_ALREADY_RECORDED');
    const bad = await vet.post(`/centers/${f.centerA}/medication-doses`, { ...body, slot: '13:00' });
    expect(bad.body.error.code).toBe('INVALID_SLOT');
    let inv = await vet.get(`/centers/${f.centerA}/inventory?area=VET`);
    expect(inv.body.data[0].quantity).toBe(19);

    expect((await vet.delete(`/medication-doses/${dose.body.data.id}`)).status).toBe(200);
    inv = await vet.get(`/centers/${f.centerA}/inventory?area=VET`);
    expect(inv.body.data[0].quantity).toBe(20);
  });

  it('sin dog.read.health la agenda oculta los textos sanitarios; solo veterinaria pauta', async () => {
    const vet = await loginAs(app, 'vet.a');
    await vet.post(`/centers/${f.centerA}/medication-plans`, {
      dogId: f.dogPlain,
      medication: 'Antibiótico X',
      dose: '5 ml',
      times: ['09:00'],
    });
    const coord = await loginAs(app, 'coord.a');
    const a = await coord.get(`/centers/${f.centerA}/vet/agenda`);
    expect(a.body.data.canSeeHealth).toBe(false);
    expect(a.body.data.doses[0].medication).toBeNull();
    expect(a.body.data.doses[0].dose).toBeNull();
    const denied = await coord.post(`/centers/${f.centerA}/medication-plans`, {
      dogId: f.dogPlain,
      medication: 'Y',
      dose: '1',
      times: ['10:00'],
    });
    expect(denied.status).toBe(403);
  });

  it('incidencia de lesión → requiere veterinario → revisión con seguimiento', async () => {
    const coord = await loginAs(app, 'coord.a');
    const inc = await coord.post(`/centers/${f.centerA}/incidents`, {
      type: 'Lesión o salud observada',
      severity: 'MEDIUM',
      description: 'Cojea de la pata trasera (ficticio).',
      dogId: f.dogPlain,
    });
    expect(inc.status).toBe(201);
    const vet = await loginAs(app, 'vet.a');
    const open = await vet.get(`/centers/${f.centerA}/vet/incidents`);
    expect(open.body.data.map((i: { id: string }) => i.id)).toContain(inc.body.data.id);

    const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    const rev = await vet.post(`/incidents/${inc.body.data.id}/vet-review`, {
      outcome: 'Revisada: reposo 48 h.',
      followUp: { title: 'Revisar cojera', dueDate: tomorrow },
    });
    expect(rev.status).toBe(201);
    expect((await vet.get(`/centers/${f.centerA}/vet/incidents`)).body.data).toHaveLength(0);
    const agenda = await vet.get(`/centers/${f.centerA}/vet/agenda`);
    expect(agenda.body.data.followUps[0].title).toBe('Revisar cojera');
    const done = await vet.patch(`/vet/follow-ups/${rev.body.data.followUpId}`, {
      status: 'DONE',
      outcome: 'Sin cojera.',
    });
    expect(done.status).toBe(200);
    expect((await vet.get(`/centers/${f.centerA}/vet/follow-ups?status=DONE`)).body.data).toHaveLength(1);
  });

  it('inventario: movimientos, bajo mínimo y permisos', async () => {
    const coord = await loginAs(app, 'coord.a');
    const it1 = await coord.post(`/centers/${f.centerA}/inventory`, {
      area: 'VET',
      name: 'Gasas estériles',
      unit: 'ud',
      quantity: 6,
      minQuantity: 5,
    });
    const use = await coord.post(`/inventory/${it1.body.data.id}/movements`, { delta: 2, reason: 'USE' });
    expect(use.body.data.quantity).toBe(4);
    const list = await coord.get(`/centers/${f.centerA}/inventory?area=VET`);
    expect(list.body.data[0].low).toBe(true);
    const moves = await coord.get(`/inventory/${it1.body.data.id}/movements`);
    expect(moves.body.data.map((m: { reason: string }) => m.reason)).toEqual(['USE', 'IN']);
    const vol = await loginAs(app, 'vol.a');
    expect((await vol.get(`/centers/${f.centerA}/inventory`)).status).toBe(200);
    const denied = await vol.post(`/inventory/${it1.body.data.id}/movements`, { delta: 1, reason: 'IN' });
    expect(denied.status).toBe(403);
  });

  it('ficha del perro: medicación de hoy, seguimientos, incidencias y comidas recientes', async () => {
    const vet = await loginAs(app, 'vet.a');
    await vet.post(`/centers/${f.centerA}/medication-plans`, {
      dogId: f.dogPlain,
      medication: 'Gotas óticas',
      dose: '3 gotas',
      times: ['09:00'],
    });
    await vet.post(`/centers/${f.centerA}/vet/follow-ups`, {
      dogId: f.dogPlain,
      title: 'Control de peso',
      dueDate: new Date().toISOString().slice(0, 10),
    });
    const coord = await loginAs(app, 'coord.a');
    await coord.post(`/centers/${f.centerA}/feeding`, { dogId: f.dogPlain, shift: 'MORNING' });
    await coord.post(`/centers/${f.centerA}/incidents`, {
      type: 'Mordedura',
      severity: 'HIGH',
      description: 'Herida leve (ficticio).',
      dogId: f.dogPlain,
    });
    const c = await vet.get(`/dogs/${f.dogPlain}/care`);
    expect(c.status).toBe(200);
    expect(c.body.data.doses).toHaveLength(1);
    expect(c.body.data.plans[0].medication).toBe('Gotas óticas');
    expect(c.body.data.followUps[0].title).toBe('Control de peso');
    expect(c.body.data.incidents).toHaveLength(1);
    expect(c.body.data.feeding).toHaveLength(1);
    // Sin dog.read.health: misma estructura, sin textos sanitarios.
    const c2 = await coord.get(`/dogs/${f.dogPlain}/care`);
    expect(c2.body.data.plans[0].medication).toBeNull();
    expect(c2.body.data.followUps[0].title).toBeNull();
    // Otro centro no ve la ficha.
    const other = await loginAs(app, 'coord.b');
    expect((await other.get(`/dogs/${f.dogPlain}/care`)).status).toBe(404);
  });
});
