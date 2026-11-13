import { describe, expect, it } from 'vitest';
import { DEMO_MANIFEST, manifestBoxKeys, slotKey } from './demo-manifest.js';
import { coatFor, hashString } from './palette.js';
import { shortCode } from './kanimasave-scene.js';
import type { XZ } from './types.js';

const SLOT_W = 2.4;
const SLOT_D = 3.2;

function blockRect(b: (typeof DEMO_MANIFEST.kennelBlocks)[number]): { min: XZ; max: XZ } {
  const L = b.slots * SLOT_W;
  const [x, z] = b.origin;
  switch (b.facing) {
    case 'z+':
      return { min: [x, z - SLOT_D], max: [x + L, z] };
    case 'x+':
      return { min: [x - SLOT_D, z - L], max: [x, z] };
    case 'z-':
      return { min: [x - L, z], max: [x, z + SLOT_D] };
    case 'x-':
      return { min: [x, z], max: [x + SLOT_D, z + L] };
  }
}

const overlaps = (a: { min: XZ; max: XZ }, b: { min: XZ; max: XZ }) =>
  a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[1] < b.max[1] && a.max[1] > b.min[1];

describe('manifest demo del recinto', () => {
  it('está marcado como ilustrativo y versionado', () => {
    expect(DEMO_MANIFEST.illustrative).toBe(true);
    expect(DEMO_MANIFEST.sceneVersion).toMatch(/^demo-/);
  });

  it('genera sceneKeys únicas y estables para los boxes', () => {
    const keys = manifestBoxKeys(DEMO_MANIFEST);
    expect(keys).toHaveLength(49);
    expect(new Set(keys).size).toBe(keys.length);
    expect(slotKey('k1', 0)).toBe('k1-01');
    expect(keys[10]).toBe('k2-01');
  });

  it('tiene 30 huecos principales y bloques de ampliación al final', () => {
    const main = DEMO_MANIFEST.kennelBlocks.filter((b) => !b.reserve);
    expect(main.reduce((n, b) => n + b.slots, 0)).toBe(30);
    const firstReserve = DEMO_MANIFEST.kennelBlocks.findIndex((b) => b.reserve);
    expect(DEMO_MANIFEST.kennelBlocks.slice(firstReserve).every((b) => b.reserve)).toBe(true);
  });

  it('los bloques de boxes y edificios no se solapan y quedan dentro de los límites', () => {
    const rects = [
      ...DEMO_MANIFEST.kennelBlocks.map(blockRect),
      ...DEMO_MANIFEST.buildings
        .filter((b) => b.kind !== 'ENTRANCE')
        .map((b) => ({
          min: [b.center[0] - b.width / 2, b.center[1] - b.depth / 2] as XZ,
          max: [b.center[0] + b.width / 2, b.center[1] + b.depth / 2] as XZ,
        })),
    ];
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) expect(overlaps(rects[i]!, rects[j]!)).toBe(false);
    const { minX, maxX, minZ, maxZ } = DEMO_MANIFEST.bounds;
    for (const r of rects) {
      expect(r.min[0]).toBeGreaterThan(minX);
      expect(r.max[0]).toBeLessThan(maxX);
      expect(r.min[1]).toBeGreaterThan(minZ);
      expect(r.max[1]).toBeLessThan(maxZ);
    }
  });

  it('las rutas ilustrativas de paseo están dentro del recinto', () => {
    const { minX, maxX, minZ, maxZ } = DEMO_MANIFEST.bounds;
    for (const r of DEMO_MANIFEST.walkRoutes)
      for (const [x, z] of r.points) {
        expect(x).toBeGreaterThan(minX);
        expect(x).toBeLessThan(maxX);
        expect(z).toBeGreaterThan(minZ);
        expect(z).toBeLessThan(maxZ);
      }
  });
});

describe('utilidades de escena', () => {
  it('placa corta del box', () => {
    expect(shortCode('B04')).toBe('04');
    expect(shortCode('HG-B12')).toBe('12');
    expect(shortCode('VET')).toBe('VET');
  });
  it('el abrigo decorativo es determinista por id (nunca se usa para identificar)', () => {
    expect(coatFor('dog-1').id).toBe(coatFor('dog-1').id);
    expect(hashString('a')).not.toBe(hashString('b'));
  });
});
