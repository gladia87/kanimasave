import { describe, expect, it } from 'vitest';
import { toSceneData } from './scene/scene-canvas.component';
import { fmtTime, minutesSince } from './format';

describe('formato', () => {
  it('formatea la hora en zona del centro', () => {
    expect(fmtTime('2026-11-10T11:05:00Z')).toBe('12:05');
    expect(fmtTime(null)).toBe('—');
  });
  it('minutos transcurridos nunca negativos', () => {
    expect(minutesSince(new Date(Date.now() + 60_000).toISOString())).toBe(0);
  });
});

describe('adaptador de escena', () => {
  it('convierte la instantánea del backend en datos de escena (IDs de dominio, sin coordenadas)', () => {
    const data = toSceneData({
      centerId: 'c',
      generatedAt: '',
      locations: [{ id: 'l1', code: 'B01', name: 'Box 1', type: 'BOX', sceneKey: 'k1-01', needsCleaning: false }],
      dogs: [
        {
          id: 'd1',
          name: 'Luna',
          boxCode: 'B01',
          locationId: 'l1',
          locationSceneKey: 'k1-01',
          sceneState: 'IN_BOX',
          photoUrl: null,
          isGpp: false,
          healthWarning: false,
          missedMeals: [],
          walkOverdue: false,
        },
      ],
      walks: [],
      alerts: [],
    });
    expect(data.dogs[0]).toEqual({
      id: 'd1',
      name: 'Luna',
      boxCode: 'B01',
      locationId: 'l1',
      locationSceneKey: 'k1-01',
      sceneState: 'IN_BOX',
      walkOverdue: false,
    });
    expect(toSceneData(null).dogs).toHaveLength(0);
  });
});
