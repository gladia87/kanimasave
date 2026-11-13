import { describe, expect, it } from 'vitest';
import {
  CAACB_SETTINGS,
  DEFAULT_CENTER_SETTINGS,
  cleaningSchedule,
  checkWalkDuration,
  compareDailyPriority,
  csvCell,
  daysSinceLastWalk,
  deriveSceneDogState,
  evaluateWalkStart,
  localDate,
  localDayRangeUtc,
  sortDailyBoard,
  walkAgeInfo,
  type PolicyActor,
  type PolicyDog,
} from './index.js';

const TZ = 'Europe/Madrid';

describe('fechas locales', () => {
  it('usa la fecha local del centro y no UTC', () => {
    // 23:30 UTC del 10/11 = 00:30 del 11/11 en Madrid (UTC+1)
    expect(localDate(new Date('2026-11-10T23:30:00Z'), TZ)).toBe('2026-11-11');
  });

  it('cuenta días locales sin paseo', () => {
    const now = new Date('2026-11-13T10:00:00Z');
    expect(daysSinceLastWalk(new Date('2026-11-10T09:00:00Z'), now, TZ)).toBe(3);
    expect(daysSinceLastWalk(new Date('2026-11-13T08:00:00Z'), now, TZ)).toBe(0);
    expect(daysSinceLastWalk(null, now, TZ)).toBeNull();
  });

  it('es estable durante el cambio de hora (DST otoño 25/10/2026)', () => {
    // Paseo el 24/10 a las 23:30 locales (21:30 UTC, CEST) → día siguiente tras el cambio
    const walk = new Date('2026-10-24T21:30:00Z');
    expect(localDate(walk, TZ)).toBe('2026-10-24');
    const now = new Date('2026-10-25T23:30:00Z'); // 00:30 del 26/10 en CET
    expect(localDate(now, TZ)).toBe('2026-10-26');
    expect(daysSinceLastWalk(walk, now, TZ)).toBe(2);
  });

  it('calcula el rango UTC del día local con DST', () => {
    const { start, end } = localDayRangeUtc('2026-10-25', TZ);
    expect(start.toISOString()).toBe('2026-10-24T22:00:00.000Z');
    expect(end.toISOString()).toBe('2026-10-25T23:00:00.000Z'); // día de 25 h
  });
});

describe('antigüedad de paseo', () => {
  it('aplica la configuración HG por defecto', () => {
    expect(walkAgeInfo(1, DEFAULT_CENTER_SETTINGS).color).toBe('green');
    expect(walkAgeInfo(2, DEFAULT_CENTER_SETTINGS).color).toBe('orange');
    expect(walkAgeInfo(3, DEFAULT_CENTER_SETTINGS).color).toBe('lilac');
    expect(walkAgeInfo(7, DEFAULT_CENTER_SETTINGS).color).toBe('blue');
    expect(walkAgeInfo(0, DEFAULT_CENTER_SETTINGS).color).toBeNull();
    expect(walkAgeInfo(null, DEFAULT_CENTER_SETTINGS).color).toBe('blue');
  });
  it('aplica la configuración CAACB', () => {
    expect(walkAgeInfo(1, CAACB_SETTINGS).color).toBe('yellow');
    expect(walkAgeInfo(5, CAACB_SETTINGS).color).toBe('lilac');
  });
});

describe('prioridad de la lista diaria', () => {
  it('prioriza needsEarlyWalk y luego días sin paseo', () => {
    const dogs = [
      { id: 'a', name: 'Ares', boxCode: 'B02', needsEarlyWalk: false, daysSinceLastWalk: 4 },
      { id: 'b', name: 'Bimba', boxCode: 'B01', needsEarlyWalk: true, daysSinceLastWalk: 0 },
      { id: 'c', name: 'Coco', boxCode: 'B03', needsEarlyWalk: false, daysSinceLastWalk: null },
      { id: 'd', name: 'Duna', boxCode: 'B04', needsEarlyWalk: false, daysSinceLastWalk: 1, onWalk: true },
    ];
    expect(sortDailyBoard(dogs).map((d) => d.id)).toEqual(['b', 'c', 'a', 'd']);
  });
  it('desempata por box con orden natural', () => {
    const a = { id: 'a', name: 'X', boxCode: 'B10', needsEarlyWalk: false, daysSinceLastWalk: 1 };
    const b = { id: 'b', name: 'X', boxCode: 'B2', needsEarlyWalk: false, daysSinceLastWalk: 1 };
    expect(compareDailyPriority(a, b)).toBeGreaterThan(0);
  });
});

describe('política de inicio de paseo', () => {
  const now = new Date('2026-11-10T10:00:00Z');
  const gppDog: PolicyDog = { id: 'dog1', isGpp: true, status: 'PRESENT', restrictions: [] };
  const plainDog: PolicyDog = { id: 'dog2', isGpp: false, status: 'PRESENT', restrictions: [] };
  const actor = (over: Partial<PolicyActor> = {}): PolicyActor => ({
    userId: 'u1',
    roles: ['VOLUNTEER'],
    gppLicenses: [],
    authorizations: [],
    ...over,
  });

  it('bloquea GPP con licencia caducada', () => {
    const d = evaluateWalkStart(
      gppDog,
      actor({
        gppLicenses: [{ validFrom: new Date('2025-01-01'), expiresAt: new Date('2026-01-01') }],
        authorizations: [{ dogId: 'dog1', grantedAt: new Date('2026-01-01') }],
      }),
      now,
    );
    expect(d.allowed).toBe(false);
    expect(d.reasons.map((r) => r.code)).toContain('GPP_LICENSE_MISSING');
  });

  it('bloquea GPP sin autorización específica aunque tenga licencia', () => {
    const d = evaluateWalkStart(
      gppDog,
      actor({ gppLicenses: [{ validFrom: new Date('2026-01-01'), expiresAt: new Date('2027-01-01') }] }),
      now,
    );
    expect(d.allowed).toBe(false);
    expect(d.reasons.map((r) => r.code)).toEqual(['GPP_AUTHORIZATION_MISSING']);
  });

  it('permite GPP con licencia y autorización vigentes', () => {
    const d = evaluateWalkStart(
      gppDog,
      actor({
        gppLicenses: [{ validFrom: new Date('2026-01-01'), expiresAt: new Date('2027-01-01') }],
        authorizations: [{ dogId: 'dog1', grantedAt: new Date('2026-01-01') }],
      }),
      now,
    );
    expect(d.allowed).toBe(true);
    expect(d.requiresConfirmation).toBe(false);
  });

  it('ignora autorizaciones revocadas', () => {
    const d = evaluateWalkStart(
      gppDog,
      actor({
        gppLicenses: [{ validFrom: new Date('2026-01-01'), expiresAt: new Date('2027-01-01') }],
        authorizations: [
          { dogId: 'dog1', grantedAt: new Date('2026-01-01'), revokedAt: new Date('2026-06-01') },
        ],
      }),
      now,
    );
    expect(d.allowed).toBe(false);
  });

  it('pide confirmación en perro sin restricciones y sin autorización', () => {
    const d = evaluateWalkStart(plainDog, actor(), now);
    expect(d.allowed).toBe(true);
    expect(d.requiresConfirmation).toBe(true);
  });

  it('bloquea restricción de rol y usuario específico', () => {
    const dog: PolicyDog = {
      ...plainDog,
      restrictions: [
        { kind: 'ROLE_REQUIRED', requiredRole: 'WALKER_CMS' },
        { kind: 'SPECIFIC_USER', specificUserId: 'u9' },
      ],
    };
    const d = evaluateWalkStart(dog, actor(), now);
    expect(d.reasons.map((r) => r.code)).toEqual(['ROLE_REQUIRED', 'SPECIFIC_USER_ONLY']);
  });

  it('bloquea GPP/restringidos con instantánea offline caducada', () => {
    const d = evaluateWalkStart(
      gppDog,
      actor({
        gppLicenses: [{ validFrom: new Date('2026-01-01'), expiresAt: new Date('2027-01-01') }],
        authorizations: [{ dogId: 'dog1', grantedAt: new Date('2026-01-01') }],
      }),
      now,
      { offlineSnapshotExpired: true },
    );
    expect(d.allowed).toBe(false);
    expect(d.reasons[0]?.code).toBe('OFFLINE_SNAPSHOT_EXPIRED');
  });

  it('no permite paseo de perro no presente', () => {
    expect(evaluateWalkStart({ ...plainDog, status: 'UNAVAILABLE' }, actor(), now).allowed).toBe(false);
  });
});

describe('duración y CSV', () => {
  it('avisa de duraciones fuera de rango', () => {
    expect(checkWalkDuration(5, DEFAULT_CENTER_SETTINGS)).toBe('SHORT');
    expect(checkWalkDuration(30, DEFAULT_CENTER_SETTINGS)).toBe('OK');
    expect(checkWalkDuration(90, DEFAULT_CENTER_SETTINGS)).toBe('LONG');
  });
  it('escapa fórmulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('Luna; GPP')).toBe('"Luna; GPP"');
  });
});

describe('estado de escena', () => {
  it('prioriza emergencia > pendiente > paseo > box', () => {
    const base = { status: 'PRESENT', onWalk: true, hasOpenCriticalAlert: true, hasPendingVetNotice: true };
    expect(deriveSceneDogState(base)).toBe('NEEDS_ATTENTION');
    expect(deriveSceneDogState({ ...base, hasOpenCriticalAlert: false })).toBe('VET_PENDING');
    expect(deriveSceneDogState({ ...base, hasOpenCriticalAlert: false, hasPendingVetNotice: false })).toBe(
      'ON_WALK',
    );
    expect(deriveSceneDogState({ ...base, status: 'UNAVAILABLE' })).toBe('UNAVAILABLE');
  });
});

describe('limpieza de boxes y dependencias', () => {
  it('sin registros toca limpiar ya', () => {
    expect(cleaningSchedule(null, 7, new Date('2026-11-13T10:00:00Z'), TZ)).toEqual({
      nextDue: null,
      daysLeft: null,
      status: 'NEVER',
    });
  });
  it('próxima = día local de la última + intervalo', () => {
    // 23:30 UTC del 5 = día 6 en Madrid → próxima el 13
    const last = new Date('2026-11-05T23:30:00Z');
    expect(cleaningSchedule(last, 7, new Date('2026-11-10T09:00:00Z'), TZ)).toEqual({
      nextDue: '2026-11-13',
      daysLeft: 3,
      status: 'OK',
    });
    expect(cleaningSchedule(last, 7, new Date('2026-11-13T09:00:00Z'), TZ).status).toBe('DUE');
    expect(cleaningSchedule(last, 7, new Date('2026-11-15T09:00:00Z'), TZ)).toMatchObject({
      daysLeft: -2,
      status: 'OVERDUE',
    });
  });
});
