import type { INestApplication } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/main.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import type { Role } from '../src/generated/prisma/client.js';

export const PASSWORD = 'Prueba-Segura-123';
export const ORIGIN = 'http://localhost:4210';

export interface Fixture {
  app: INestApplication;
  prisma: PrismaService;
  centerA: string;
  centerB: string;
  dogPlain: string;
  dogPlain2: string;
  dogGpp: string;
  dogB: string;
  deviceA: string;
  users: Record<'coordA' | 'volA' | 'volGppExpired' | 'walkerGpp' | 'coordB' | 'vet' | 'etologia', string>;
}

export async function bootApp(): Promise<{ app: INestApplication; prisma: PrismaService }> {
  const app = await createApp();
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** Datos ficticios mínimos y deterministas (sin información personal real). */
export async function seedFixture(app: INestApplication, prisma: PrismaService): Promise<Fixture> {
  const tables = await prisma.$queryRaw<
    { tablename: string }[]
  >`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
  const pw = await hash(PASSWORD, { memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 });
  const centerA = (await prisma.center.create({ data: { name: 'Centro A', slug: 'a', settings: {} } })).id;
  const centerB = (await prisma.center.create({ data: { name: 'Centro B', slug: 'b', settings: {} } })).id;
  const mk = async (username: string, memberships: [string, Role][]) => {
    const u = await prisma.user.create({
      data: { username, firstName: username, lastName: 'Test', passwordHash: pw },
    });
    for (const [c, r] of memberships)
      await prisma.membership.create({ data: { userId: u.id, centerId: c, role: r } });
    return u.id;
  };
  const users = {
    coordA: await mk('coord.a', [[centerA, 'COORDINATOR']]),
    volA: await mk('vol.a', [[centerA, 'VOLUNTEER']]),
    volGppExpired: await mk('vol.gpp.caducada', [[centerA, 'VOLUNTEER']]),
    walkerGpp: await mk('cms.gpp', [[centerA, 'WALKER_CMS']]),
    coordB: await mk('coord.b', [[centerB, 'COORDINATOR']]),
    vet: await mk('vet.a', [[centerA, 'VET']]),
    etologia: await mk('eto.a', [[centerA, 'ETHOLOGY']]),
  };
  const now = Date.now();
  await prisma.gppLicense.create({
    data: {
      userId: users.volGppExpired,
      validFrom: new Date(now - 800 * 864e5),
      expiresAt: new Date(now - 864e5),
      verifiedById: users.coordA,
    },
  });
  await prisma.gppLicense.create({
    data: {
      userId: users.walkerGpp,
      validFrom: new Date(now - 864e5),
      expiresAt: new Date(now + 365 * 864e5),
      verifiedById: users.coordA,
    },
  });
  const box = await prisma.location.create({
    data: { centerId: centerA, code: 'B01', name: 'Box 1', type: 'BOX', sceneKey: 'k1-01' },
  });
  const boxB = await prisma.location.create({
    data: { centerId: centerB, code: 'B01', name: 'Box 1', type: 'BOX' },
  });
  const dog = async (centerId: string, name: string, extra: Record<string, unknown> = {}) => {
    const d = await prisma.dog.create({ data: { centerId, name, ...extra } });
    await prisma.dogLocation.create({
      data: { dogId: d.id, locationId: centerId === centerA ? box.id : boxB.id },
    });
    return d.id;
  };
  const dogPlain = await dog(centerA, 'Luna', {
    healthNote: 'TEXTO-CLINICO-SECRETO',
    handlingNote: 'Tira mucho',
  });
  const dogPlain2 = await dog(centerA, 'Rocky');
  const dogGpp = await dog(centerA, 'Thor', { isGpp: true });
  const dogB = await dog(centerB, 'Kira');
  await prisma.dogAuthorization.create({
    data: { dogId: dogGpp, userId: users.volGppExpired, grantedById: users.etologia },
  });
  await prisma.dogAuthorization.create({
    data: { dogId: dogGpp, userId: users.walkerGpp, grantedById: users.etologia },
  });
  await prisma.vetNotice.create({
    data: { centerId: centerA, dogId: dogPlain, requestedById: users.vet, note: 'NOTA-VET-PRIVADA' },
  });
  const deviceA = (await prisma.device.create({ data: { centerId: centerA, label: 'Tablet test' } })).id;
  return { app, prisma, centerA, centerB, dogPlain, dogPlain2, dogGpp, dogB, deviceA, users };
}

/** Cliente con sesión (cookie HttpOnly) y token CSRF. */
export async function loginAs(app: INestApplication, username: string) {
  const agent = request.agent(app.getHttpServer());
  const res = await agent
    .post('/api/v1/auth/login')
    .set('Origin', ORIGIN)
    .send({ username, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login ${username}: ${res.status} ${JSON.stringify(res.body)}`);
  const me = await agent.get('/api/v1/auth/me');
  const csrf = me.body.data.csrfToken as string;
  return {
    agent,
    userId: me.body.data.user.id as string,
    get: (url: string) => agent.get(`/api/v1${url}`),
    post: (url: string, body: unknown = {}, headers: Record<string, string> = {}) =>
      agent
        .post(`/api/v1${url}`)
        .set('X-CSRF-Token', csrf)
        .set(headers)
        .send(body as object),
    patch: (url: string, body: unknown = {}) =>
      agent
        .patch(`/api/v1${url}`)
        .set('X-CSRF-Token', csrf)
        .send(body as object),
    delete: (url: string) => agent.delete(`/api/v1${url}`).set('X-CSRF-Token', csrf),
  };
}

export const uuid = () => randomUUID();
