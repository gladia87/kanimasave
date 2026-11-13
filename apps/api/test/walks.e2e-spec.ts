import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { bootApp, loginAs, ORIGIN, PASSWORD, seedFixture, uuid, type Fixture } from './helpers.js';
import request from 'supertest';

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

describe('Paseos: invariantes e idempotencia', () => {
  it('inicio idempotente: misma clave y payload devuelve el original; payload distinto → 409', async () => {
    const coord = await loginAs(app, 'coord.a');
    const key = uuid();
    const body = { clientOperationId: key, dogIds: [f.dogPlain], confirmWarnings: true };
    const r1 = await coord.post(`/centers/${f.centerA}/walks`, body, { 'Idempotency-Key': key });
    expect(r1.status).toBe(201);
    const r2 = await coord.post(`/centers/${f.centerA}/walks`, body, { 'Idempotency-Key': key });
    expect(r2.status).toBe(201);
    expect(r2.body.data.walk.id).toBe(r1.body.data.walk.id);
    expect(r2.body.data.duplicate).toBe(true);
    const r3 = await coord.post(
      `/centers/${f.centerA}/walks`,
      { ...body, dogIds: [f.dogPlain2] },
      { 'Idempotency-Key': key },
    );
    expect(r3.status).toBe(409);
    expect(r3.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await prisma.walkGroup.count()).toBe(1);
  });

  it('doble inicio simultáneo del mismo perro: solo uno gana (PK en ActiveDogWalk)', async () => {
    const coord = await loginAs(app, 'coord.a');
    const start = () =>
      coord.post(`/centers/${f.centerA}/walks`, {
        clientOperationId: uuid(),
        dogIds: [f.dogPlain],
        confirmWarnings: true,
      });
    const results = await Promise.all([start(), start(), start(), start()]);
    const ok = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(1);
    expect(conflicts.length).toBe(3);
    for (const c of conflicts) expect(c.body.error.code).toBe('DOG_ALREADY_ON_WALK');
    expect(await prisma.activeDogWalk.count({ where: { dogId: f.dogPlain } })).toBe(1);
    expect(await prisma.walkGroup.count({ where: { status: 'ACTIVE' } })).toBe(1);
  });

  it('no permite cerrar dos veces el mismo paseo; reintento con la misma clave es idempotente', async () => {
    const coord = await loginAs(app, 'coord.a');
    const s = await coord.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogPlain2],
      confirmWarnings: true,
    });
    const walkId = s.body.data.walk.id as string;
    const k1 = uuid();
    const done = { clientOperationId: k1, dogResults: [{ dogId: f.dogPlain2, relieved: 'YES' }] };
    const c1 = await coord.post(`/walks/${walkId}/complete`, done);
    expect(c1.status).toBe(201);
    expect(c1.body.data.walk.status).toBe('COMPLETED');
    const again = await coord.post(`/walks/${walkId}/complete`, done);
    expect(again.status).toBe(201);
    expect(again.body.data.duplicate).toBe(true);
    const other = await coord.post(`/walks/${walkId}/complete`, { ...done, clientOperationId: uuid() });
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe('WALK_ALREADY_CLOSED');
    expect(await prisma.activeDogWalk.count()).toBe(0);
  });

  it('cierre concurrente: exactamente un cierre aplicado', async () => {
    const coord = await loginAs(app, 'coord.a');
    const s = await coord.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogPlain2],
      confirmWarnings: true,
    });
    const walkId = s.body.data.walk.id as string;
    const close = () =>
      coord.post(`/walks/${walkId}/complete`, {
        clientOperationId: uuid(),
        dogResults: [{ dogId: f.dogPlain2, relieved: 'NO' }],
      });
    const rs = await Promise.all([close(), close(), close()]);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(2);
  });

  it('GPP con licencia caducada → 403 WALK_NOT_ALLOWED, sin registrar salida y con auditoría', async () => {
    const vol = await loginAs(app, 'vol.gpp.caducada');
    const r = await vol.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogGpp],
    });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('WALK_NOT_ALLOWED');
    expect(r.body.error.message).toMatch(/licencia GPP/);
    expect(await prisma.walkGroup.count()).toBe(0);
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'walk.start', result: 'DENIED', actorId: f.users.volGppExpired },
    });
    expect(audit?.reason).toContain('GPP_LICENSE_MISSING');
  });

  it('GPP con licencia y autorización vigentes → permitido; tras revocar → bloqueado', async () => {
    const cms = await loginAs(app, 'cms.gpp');
    const ok = await cms.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogGpp],
    });
    expect(ok.status).toBe(201);
    await cms.post(`/walks/${ok.body.data.walk.id}/complete`, {
      clientOperationId: uuid(),
      dogResults: [{ dogId: f.dogGpp, relieved: 'YES' }],
    });
    const eto = await loginAs(app, 'eto.a');
    const auth = await prisma.dogAuthorization.findFirstOrThrow({
      where: { dogId: f.dogGpp, userId: f.users.walkerGpp },
    });
    expect(
      (await eto.post(`/authorizations/${auth.id}/revoke`, { reason: 'Prueba de revocación' })).status,
    ).toBe(201);
    const denied = await cms.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogGpp],
    });
    expect(denied.status).toBe(403);
    expect(denied.body.error.details.decisions[0].reasons.map((x: { code: string }) => x.code)).toContain(
      'GPP_AUTHORIZATION_MISSING',
    );
  });

  it('perro sin restricciones y sin autorización exige confirmación explícita (auditada)', async () => {
    const vol = await loginAs(app, 'vol.a');
    const r = await vol.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogPlain2],
    });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('WALK_CONFIRMATION_REQUIRED');
    const ok = await vol.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogPlain2],
      confirmWarnings: true,
    });
    expect(ok.status).toBe(201);
    expect((await prisma.walkGroup.findFirstOrThrow()).warningsConfirmed).toBe(true);
  });

  it('nunca acepta walkerId del cuerpo: el paseador es la identidad autenticada', async () => {
    const vol = await loginAs(app, 'vol.a');
    const r = await vol.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogPlain2],
      confirmWarnings: true,
      walkerId: f.users.coordA,
    });
    expect(r.status).toBe(422); // forbidNonWhitelisted
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('corrección supervisada conserva originales en auditoría y exige motivo', async () => {
    const coord = await loginAs(app, 'coord.a');
    const s = await coord.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogPlain],
      confirmWarnings: true,
    });
    const id = s.body.data.walk.id as string;
    expect((await coord.post(`/walks/${id}/correct`, { reason: 'x' })).status).toBe(422);
    const r = await coord.post(`/walks/${id}/correct`, {
      reason: 'Quedó abierto por error',
      status: 'COMPLETED',
    });
    expect(r.status).toBe(201);
    expect(r.body.data.correctionReason).toBe('Quedó abierto por error');
    const a = await prisma.auditLog.findFirstOrThrow({ where: { action: 'walk.correct', entityId: id } });
    expect((a.before as { status: string }).status).toBe('ACTIVE');
    const vol = await loginAs(app, 'vol.a');
    expect((await vol.post(`/walks/${id}/correct`, { reason: 'Intento sin permiso' })).status).toBe(403);
  });
});

describe('Seguridad y permisos', () => {
  it('IDOR entre centros: recursos de otro centro responden 404', async () => {
    const coordA = await loginAs(app, 'coord.a');
    expect((await coordA.get(`/dogs/${f.dogB}`)).status).toBe(404);
    expect((await coordA.get(`/centers/${f.centerB}/dogs`)).status).toBe(404);
    expect(
      (await coordA.post(`/centers/${f.centerB}/walks`, { clientOperationId: uuid(), dogIds: [f.dogB] }))
        .status,
    ).toBe(404);
    expect(
      (
        await coordA.post(`/centers/${f.centerA}/walks`, {
          clientOperationId: uuid(),
          dogIds: [f.dogB],
          confirmWarnings: true,
        })
      ).status,
    ).toBe(404);
  });

  it('voluntariado: la respuesta HTTP no contiene campos veterinarios ni de manejo', async () => {
    const vol = await loginAs(app, 'vol.a');
    const r = await vol.get(`/dogs/${f.dogPlain}`);
    expect(r.status).toBe(200);
    expect(r.body.data.handling).toBeUndefined();
    expect(r.body.data.vetNotices).toBeUndefined();
    expect(r.body.data.authorizations).toBeUndefined();
    expect(r.text).not.toContain('TEXTO-CLINICO-SECRETO');
    expect(r.text).not.toContain('NOTA-VET-PRIVADA');
    expect(r.text).not.toContain('Tira mucho');
    const vn = await vol.get(`/centers/${f.centerA}/vet-notices`);
    expect(vn.text).not.toContain('NOTA-VET-PRIVADA');
    const cat = await vol.get(`/centers/${f.centerA}/field-catalog`);
    expect(cat.text).not.toContain('Tira mucho');
    expect(cat.text).not.toContain('TEXTO-CLINICO-SECRETO');
  });

  it('veterinaria sí ve avisos con nota y su lectura queda auditada', async () => {
    const vet = await loginAs(app, 'vet.a');
    const r = await vet.get(`/dogs/${f.dogPlain}`);
    expect(r.body.data.vetNotices[0].note).toBe('NOTA-VET-PRIVADA');
    expect(await prisma.auditLog.count({ where: { action: 'dog.read.health', actorId: f.users.vet } })).toBe(
      1,
    );
  });

  it('escritura sin token CSRF → 403 CSRF_INVALID', async () => {
    const vol = await loginAs(app, 'vol.a');
    const r = await vol.agent
      .post(`/api/v1/centers/${f.centerA}/walks`)
      .send({ clientOperationId: uuid(), dogIds: [f.dogPlain2] });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('CSRF_INVALID');
  });

  it('sin sesión → 401; login con origen no permitido → 403', async () => {
    expect((await request(app.getHttpServer()).get('/api/v1/auth/me')).status).toBe(401);
    const bad = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ username: 'vol.a', password: PASSWORD });
    expect(bad.status).toBe(403);
  });

  it('bloqueo temporal tras intentos fallidos', async () => {
    const http = request(app.getHttpServer());
    for (let i = 0; i < 5; i++) {
      const r = await http
        .post('/api/v1/auth/login')
        .set('Origin', ORIGIN)
        .send({ username: 'vol.a', password: 'incorrecta-1234' });
      expect(r.status).toBe(401);
    }
    const locked = await http
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ username: 'vol.a', password: PASSWORD });
    expect(locked.status).toBe(423);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('autorregistro queda pendiente, sin acceso hasta aprobación con rol explícito', async () => {
    const http = request(app.getHttpServer());
    const reg = await http.post('/api/v1/auth/register/request').set('Origin', ORIGIN).send({
      centerSlug: 'a',
      username: 'nueva',
      password: 'Paseos-Seguros-2026',
      firstName: 'Nueva',
      lastName: 'Persona',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.state).toBe('PENDING');
    const noLogin = await http
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ username: 'nueva', password: 'Paseos-Seguros-2026' });
    expect(noLogin.status).toBe(401);
    const coord = await loginAs(app, 'coord.a');
    const ap = await coord.patch(`/users/registration-requests/${reg.body.data.id}`, {
      decision: 'APPROVE',
      role: 'VOLUNTEER',
    });
    expect(ap.status).toBe(200);
    const login = await http
      .post('/api/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ username: 'nueva', password: 'Paseos-Seguros-2026' });
    expect(login.status).toBe(200);
  });

  it('las contraseñas nunca aparecen en la auditoría', async () => {
    await loginAs(app, 'vol.a');
    const rows = await prisma.auditLog.findMany();
    expect(JSON.stringify(rows)).not.toContain(PASSWORD);
  });

  it('la auditoría es inmutable (trigger SQL)', async () => {
    await loginAs(app, 'vol.a');
    const row = await prisma.auditLog.findFirstOrThrow();
    await expect(
      prisma.auditLog.update({ where: { id: row.id }, data: { action: 'manipulado' } }),
    ).rejects.toThrow();
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
  });

  it('SQL: una sola ubicación vigente por perro y coherencia de centro', async () => {
    const boxB = await prisma.location.findFirstOrThrow({ where: { centerId: f.centerB } });
    await expect(
      prisma.dogLocation.create({ data: { dogId: f.dogPlain, locationId: boxB.id } }),
    ).rejects.toThrow();
    const boxA = await prisma.location.findFirstOrThrow({ where: { centerId: f.centerA } });
    await expect(
      prisma.dogLocation.create({ data: { dogId: f.dogPlain, locationId: boxA.id } }),
    ).rejects.toThrow();
  });
});

describe('Sincronización offline', () => {
  const op = (
    centerId: string,
    deviceId: string,
    opType: string,
    payload: Record<string, unknown>,
    dependsOn: string | null = null,
  ) => ({
    id: uuid(),
    opType,
    centerId,
    deviceId,
    clientCreatedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
    dependsOn,
    payload,
  });

  it('inicio y cierre offline en orden causal; reenvío del lote → DUPLICATE sin duplicar', async () => {
    const vol = await loginAs(app, 'vol.a');
    const walkId = uuid();
    const start = op(f.centerA, f.deviceA, 'WALK_START', {
      walkId,
      dogIds: [f.dogPlain2],
      confirmWarnings: true,
    });
    const end = {
      ...op(
        f.centerA,
        f.deviceA,
        'WALK_COMPLETE',
        { walkId, dogResults: [{ dogId: f.dogPlain2, relieved: 'YES' }] },
        start.id,
      ),
      clientCreatedAt: new Date().toISOString(),
    };
    const batch = { centerId: f.centerA, deviceId: f.deviceA, operations: [start, end] };
    const r1 = await vol.post('/sync/batch', batch);
    expect(r1.status).toBe(200);
    expect(r1.body.data.results.map((r: { status: string }) => r.status)).toEqual(['APPLIED', 'APPLIED']);
    const w = await prisma.walkGroup.findUniqueOrThrow({ where: { id: walkId } });
    expect(w.status).toBe('COMPLETED');
    expect(w.startSource).toBe('PWA_OFFLINE');
    expect(w.startedAt.getTime()).toBeLessThan(Date.now() - 15 * 60_000); // hora del dispositivo conservada
    const r2 = await vol.post('/sync/batch', batch);
    expect(r2.body.data.results.map((r: { status: string }) => r.status)).toEqual(['DUPLICATE', 'DUPLICATE']);
    expect(await prisma.walkGroup.count()).toBe(1);
  });

  it('conflicto entre tablets: no sobrescribe, marca CONFLICT y crea alerta de supervisión', async () => {
    const coord = await loginAs(app, 'coord.a');
    await coord.post(`/centers/${f.centerA}/walks`, {
      clientOperationId: uuid(),
      dogIds: [f.dogPlain],
      confirmWarnings: true,
    });
    const vol = await loginAs(app, 'vol.a');
    const walkId = uuid();
    const start = op(f.centerA, f.deviceA, 'WALK_START', {
      walkId,
      dogIds: [f.dogPlain],
      confirmWarnings: true,
    });
    const end = op(
      f.centerA,
      f.deviceA,
      'WALK_COMPLETE',
      { walkId, dogResults: [{ dogId: f.dogPlain, relieved: 'YES' }] },
      start.id,
    );
    const r = await vol.post('/sync/batch', {
      centerId: f.centerA,
      deviceId: f.deviceA,
      operations: [start, end],
    });
    const [a, b] = r.body.data.results;
    expect(a.status).toBe('CONFLICT');
    expect(a.error.code).toBe('DOG_ALREADY_ON_WALK');
    expect(b.status).toBe('CONFLICT');
    expect(b.error.code).toBe('DEPENDENCY_FAILED');
    expect(await prisma.walkGroup.count({ where: { status: 'ACTIVE' } })).toBe(1);
    expect(await prisma.alert.count({ where: { kind: 'SYNC_CONFLICT' } })).toBeGreaterThanOrEqual(1);
    // Reintento del mismo lote: mismo resultado, sin efectos.
    const again = await vol.post('/sync/batch', {
      centerId: f.centerA,
      deviceId: f.deviceA,
      operations: [start, end],
    });
    expect(again.body.data.results[0].status).toBe('CONFLICT');
  });

  it('reloj del dispositivo adelantado: la hora se acota a la del servidor', async () => {
    const vol = await loginAs(app, 'vol.a');
    const walkId = uuid();
    const future = {
      ...op(f.centerA, f.deviceA, 'WALK_START', { walkId, dogIds: [f.dogPlain2], confirmWarnings: true }),
      clientCreatedAt: new Date(Date.now() + 6 * 3600_000).toISOString(),
    };
    await vol.post('/sync/batch', { centerId: f.centerA, deviceId: f.deviceA, operations: [future] });
    const w = await prisma.walkGroup.findUniqueOrThrow({ where: { id: walkId } });
    expect(w.startedAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('dispositivo revocado no puede sincronizar', async () => {
    await prisma.device.update({ where: { id: f.deviceA }, data: { status: 'REVOKED' } });
    const vol = await loginAs(app, 'vol.a');
    const r = await vol.post('/sync/batch', { centerId: f.centerA, deviceId: f.deviceA, operations: [] });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('DEVICE_NOT_AUTHORIZED');
  });
});
