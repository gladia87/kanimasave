import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { bootApp, loginAs, ORIGIN, PASSWORD, seedFixture, uuid, type Fixture } from './helpers.js';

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

/**
 * Plataforma web y app de campo abiertas en el MISMO navegador (mismo host, p. ej. localhost):
 * un único tarro de cookies. Iniciar sesión en la plataforma no debe invalidar la sesión de la
 * app; antes compartían cookie y la app quedaba con un CSRF ajeno, sin poder enviar incidencias.
 */
describe('Sesiones separadas de plataforma y app de campo', () => {
  it('login en la plataforma no impide que la app sincronice una incidencia', async () => {
    const browser = request.agent(app.getHttpServer());
    const FIELD = { 'X-Client-App': 'field', 'X-Device-Id': f.deviceA };

    // 1) La app de campo inicia sesión.
    const fieldLogin = await browser
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .set(FIELD)
      .send({ username: 'coord.a', password: PASSWORD });
    expect(fieldLogin.status).toBe(200);
    expect(String(fieldLogin.headers['set-cookie'])).toContain('kanimasave_field_sid=');
    const fieldCsrf = (await browser.get('/api/v1/auth/me').set(FIELD)).body.data.csrfToken as string;

    // 2) En el mismo navegador se inicia sesión en la plataforma web.
    const webLogin = await browser
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ username: 'coord.a', password: PASSWORD });
    expect(webLogin.status).toBe(200);
    expect(String(webLogin.headers['set-cookie'])).toContain('kanimasave_sid=');
    const webMe = await browser.get('/api/v1/auth/me');
    expect(webMe.status).toBe(200);
    expect(webMe.body.data.csrfToken).not.toBe(fieldCsrf);

    // 3) La app envía la incidencia con su token: se aplica.
    const opId = uuid();
    const sync = await browser
      .post('/api/v1/sync/batch')
      .set(FIELD)
      .set('X-CSRF-Token', fieldCsrf)
      .send({
        centerId: f.centerA,
        deviceId: f.deviceA,
        operations: [
          {
            id: opId,
            opType: 'INCIDENT_CREATE',
            centerId: f.centerA,
            deviceId: f.deviceA,
            clientCreatedAt: new Date().toISOString(),
            payload: { type: 'Conducta', severity: 'HIGH', description: 'Prueba', dogId: f.dogPlain },
          },
        ],
      });
    expect(sync.status).toBe(200);
    expect(sync.body.data.results[0].status).toBe('APPLIED');

    // 4) La incidencia llega a la plataforma, con su alerta abierta.
    const incidentId = sync.body.data.results[0].entityId as string;
    const list = await browser.get(`/api/v1/centers/${f.centerA}/incidents`);
    expect(list.status).toBe(200);
    expect((list.body.data as { id: string }[]).map((i) => i.id)).toContain(incidentId);
    const alert = await prisma.alert.findFirst({ where: { dedupeKey: `incident:${incidentId}` } });
    expect(alert?.state).toBe('OPEN');
  });

  it('cerrar sesión en la app no cierra la de la plataforma', async () => {
    const browser = request.agent(app.getHttpServer());
    const FIELD = { 'X-Client-App': 'field' };
    await browser
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .set(FIELD)
      .send({ username: 'coord.a', password: PASSWORD });
    await browser
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ username: 'coord.a', password: PASSWORD });
    const fieldCsrf = (await browser.get('/api/v1/auth/me').set(FIELD)).body.data.csrfToken as string;

    const out = await browser.post('/api/v1/auth/logout').set(FIELD).set('X-CSRF-Token', fieldCsrf);
    expect(out.status).toBe(200);
    expect((await browser.get('/api/v1/auth/me').set(FIELD)).status).toBe(401);
    expect((await browser.get('/api/v1/auth/me')).status).toBe(200);
  });
});

describe('Sincronización de incidencias sin permiso de paseo', () => {
  it('veterinaria (sin walk.write) envía una incidencia desde la app', async () => {
    const vet = await loginAs(app, 'vet.a');
    const res = await vet.post('/sync/batch', {
      centerId: f.centerA,
      deviceId: f.deviceA,
      operations: [
        {
          id: uuid(),
          opType: 'INCIDENT_CREATE',
          centerId: f.centerA,
          deviceId: f.deviceA,
          clientCreatedAt: new Date().toISOString(),
          payload: {
            type: 'Lesión o salud observada',
            severity: 'MEDIUM',
            description: 'Prueba',
            dogId: f.dogPlain,
          },
        },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.results[0].status).toBe('APPLIED');
  });

  it('pero no puede iniciar un paseo por la misma vía', async () => {
    const vet = await loginAs(app, 'vet.a');
    const res = await vet.post('/sync/batch', {
      centerId: f.centerA,
      deviceId: f.deviceA,
      operations: [
        {
          id: uuid(),
          opType: 'WALK_START',
          centerId: f.centerA,
          deviceId: f.deviceA,
          clientCreatedAt: new Date().toISOString(),
          payload: { walkId: uuid(), dogIds: [f.dogPlain] },
        },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.results[0].status).toBe('REJECTED');
    expect(await prisma.walkGroup.count()).toBe(0);
  });
});
