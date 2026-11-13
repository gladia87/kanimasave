import type { SceneManifest, XZ } from './types.js';

/**
 * Recinto DEMO ilustrativo (§13.7: no se dispone del plano real de los centros).
 * 3 bloques de 10 boxes (+ 19 huecos de ampliación), consulta veterinaria, comedor, acceso, parque de paseo y agility.
 */
const mainLoop: XZ[] = [
  [-12, 0],
  [-4, -7],
  [8, -7],
  [18, -1],
  [20, 12],
  [10, 20],
  [-4, 20],
  [-13, 12],
];

const perimeter: XZ[] = [
  [-8, -11],
  [6, -13],
  [24, -17],
  [39, -9],
  [40, 14],
  [30, 23],
  [14, 31],
  [-2, 32],
  [-11, 27],
  [-11, 15],
  [-15, 2],
];

export const DEMO_MANIFEST: SceneManifest = {
  sceneVersion: 'demo-2026.11.2',
  illustrative: true,
  bounds: { minX: -44, maxX: 44, minZ: -40, maxZ: 40 },
  kennelBlocks: [
    { id: 'k1', origin: [-30, 3], facing: 'x+', slots: 10 },
    { id: 'k2', origin: [-22, -30], facing: 'z+', slots: 10 },
    { id: 'k3', origin: [-22, -16], facing: 'z+', slots: 10 },
    // Ampliación (ocultos hasta que hagan falta). Todos miran hacia la cámara (z+) para que se vean:
    // k4 prolonga la fila de k2 hacia el oeste; k5/k6, dos filas al este junto a la veterinaria.
    { id: 'k4', origin: [-40, -30], facing: 'z+', slots: 7, reserve: true },
    { id: 'k5', origin: [27.5, -19.5], facing: 'z+', slots: 6, reserve: true },
    { id: 'k6', origin: [27.5, -30.5], facing: 'z+', slots: 6, reserve: true },
  ],
  buildings: [
    { id: 'vet', kind: 'VET', sceneKey: 'vet', center: [16, -29], facing: 'z+', width: 14, depth: 9 },
    { id: 'dining', kind: 'DINING', sceneKey: 'dining', center: [30, 3], facing: 'z+', width: 12, depth: 9 },
    { id: 'gate', kind: 'ENTRANCE', sceneKey: 'gate', center: [14, 39], facing: 'z+', width: 8, depth: 1 },
  ],
  paths: [
    { points: mainLoop, width: 2.4, closed: true },
    { points: perimeter, width: 1.8, closed: true },
    {
      points: [
        [14, 38],
        [13, 30],
        [10, 20],
      ],
      width: 2.8,
    },
    {
      points: [
        [8, -7],
        [11, -15],
        [14, -24],
      ],
      width: 2.4,
    },
    {
      points: [
        [20, 12],
        [27, 11],
        [30, 8.5],
      ],
      width: 2.4,
    },
    {
      points: [
        [-12, 0],
        [-20, -2],
        [-26.5, -4],
      ],
      width: 2.2,
    },
    {
      points: [
        [-4, -7],
        [-6, -12.5],
      ],
      width: 2.2,
    },
  ],
  walkRoutes: [
    { id: 'parque', name: 'Circuito parque', points: mainLoop },
    { id: 'perimetro', name: 'Circuito perimetral', points: perimeter },
  ],
  fences: [
    {
      points: [
        [10, 39.5],
        [-43.5, 39.5],
        [-43.5, -39.5],
        [43.5, -39.5],
        [43.5, 39.5],
        [18, 39.5],
      ],
    },
    {
      points: [
        [-15, 20.5],
        [-28.5, 20.5],
        [-28.5, 7.5],
        [-15, 7.5],
      ],
    },
  ],
  pond: { center: [-24, 28], radius: 5.5 },
  yard: { sceneKey: 'yard', center: [3, 7], radius: 5 },
  decor: [
    { kind: 'aframe', at: [-21, 11], rotation: 0.4 },
    { kind: 'tunnel', at: [-17, 16], rotation: -0.6 },
    { kind: 'hurdle', at: [-24, 17], rotation: 0.3 },
    { kind: 'hurdle', at: [-26, 14], rotation: 0.3 },
    { kind: 'bench', at: [2, 14], rotation: 0 },
    { kind: 'bench', at: [-2, -2], rotation: Math.PI },
    { kind: 'bench', at: [14, 16], rotation: -0.7 },
    { kind: 'bench', at: [-9, 30], rotation: Math.PI / 2 },
    { kind: 'table', at: [26, 15] },
    { kind: 'table', at: [31, 15.5] },
    { kind: 'table', at: [35.5, 14] },
    { kind: 'lamp', at: [-9, -4] },
    { kind: 'lamp', at: [2, -9] },
    { kind: 'lamp', at: [15, -4.5] },
    { kind: 'lamp', at: [22, 6] },
    { kind: 'lamp', at: [16, 18.5] },
    { kind: 'lamp', at: [3, 22.5] },
    { kind: 'lamp', at: [-10, 17] },
    { kind: 'lamp', at: [-15, 6] },
    { kind: 'lamp', at: [11.5, 35] },
    { kind: 'lamp', at: [17, 35] },
    { kind: 'lamp', at: [-26.3, -2] },
    { kind: 'lamp', at: [-26.3, -14] },
    { kind: 'lamp', at: [-8, -14] },
    { kind: 'lamp', at: [12, -21] },
    { kind: 'rock', at: [-6, 10], scale: 1.2 },
    { kind: 'rock', at: [7, 1], scale: 0.9 },
    { kind: 'rock', at: [24, -6], scale: 1.1 },
    { kind: 'rock', at: [-30, 23], scale: 1.4 },
    { kind: 'rock', at: [-18, 25], scale: 1.1 },
    { kind: 'rock', at: [-20, 32], scale: 1.3 },
    { kind: 'rock', at: [-28, 33], scale: 1.0 },
    { kind: 'bush', at: [8.5, -23] },
    { kind: 'bush', at: [21, -23] },
    { kind: 'bush', at: [23.5, 9.5] },
    { kind: 'bush', at: [36.5, 9.5] },
    { kind: 'bush', at: [9, 38] },
    { kind: 'bush', at: [19, 38] },
    { kind: 'bush', at: [-28, 4.5] },
    { kind: 'bush', at: [6, -14] },
  ],
  trees: {
    seed: 20261110,
    count: 95,
    exclusions: [
      { min: [-35, -35], max: [3, 4.5] }, // bloques de boxes y patios
      { min: [-44, -36], max: [-35, -22] }, // ampliación k4
      { min: [25, -36], max: [44, -15] }, // ampliación k5/k6
      { min: [7, -35], max: [25, -21] }, // veterinaria
      { min: [22, -3], max: [38, 18] }, // comedor + terraza
      { min: [9, 33], max: [19, 41] }, // acceso
      { min: [-31, 21], max: [-16, 35] }, // estanque
      { min: [-28, 8], max: [-13, 20] }, // agility
      { min: [-3, 2], max: [9, 12] }, // patio central
    ],
  },
};

/** Clave de escena de un slot de bloque: `k1-01`. */
export function slotKey(blockId: string, index: number): string {
  return `${blockId}-${String(index + 1).padStart(2, '0')}`;
}

/** Todas las sceneKeys de boxes definidas por un manifest, en orden. */
export function manifestBoxKeys(m: SceneManifest): string[] {
  return m.kennelBlocks.flatMap((b) => Array.from({ length: b.slots }, (_, i) => slotKey(b.id, i)));
}
