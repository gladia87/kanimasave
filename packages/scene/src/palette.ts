/** Paleta low-poly mate del recinto (inspirada en los mockups de referencia). */
export const PALETTE = {
  background: 0x0a0b2b,
  grass: [0x7db544, 0x82b948, 0x79b041, 0x85bb4b, 0x77ad40],
  soil: 0x5d4330,
  soilDark: 0x4a3526,
  path: 0xd8c2b6,
  pathEdge: 0xc4ab9e,
  plaza: 0xcfc8c0,
  concrete: 0xbfc3c7,
  concreteDark: 0x9aa0a6,
  wallWarm: 0xa59a8f,
  wallLight: 0xe9e4dc,
  wallSlate: 0x4b5563,
  stone: 0x8d949c,
  roof: 0x46506a,
  roofEdge: 0x5a6584,
  solar: 0x1f3d7a,
  solarFrame: 0xb8c4d6,
  metal: 0x2b3442,
  metalLight: 0x9ca3af,
  glass: 0x7fc4cf,
  glassWarm: 0xffd58a,
  teal: 0x1b1a5e,
  tealBright: 0x14b8a6,
  green: 0x22c55e,
  wood: 0xa0663a,
  woodDark: 0x7a4a26,
  trunk: 0x7b4f2c,
  foliage: [0x7cb342, 0x8bc34a, 0x9ccc65, 0x689f38, 0x7fb540],
  bush: [0x6aa23a, 0x5f9634, 0x78b043],
  rock: [0x8e959c, 0x9fa6ad, 0x7b8289],
  water: 0x4aa3c7,
  lilypad: 0x5fa83a,
  lampGlow: 0xffd27a,
  agilityBlue: 0x3d6db5,
  agilityCream: 0xf1e6c8,
  hurdleRed: 0xd94b3d,
  white: 0xf5f5f0,
  skin: [0xf1c27d, 0xe0ac69, 0xc68642, 0xffdbac],
  shirt: 0xe8692a,
  pants: [0x2f3e55, 0x8b7355, 0x3b4252],
  shoe: 0x3a2a1e,
  cap: 0x1b1a5e,
  backpack: 0x24364a,
  leash: 0x1f2937,
} as const;

/** Colores de estado (NO confundir con colores de antigüedad de paseo). */
export const STATE_COLORS = {
  walk: 0x22c55e,
  box: 0x22d3ee,
  pending: 0xf59e0b,
  overdue: 0xfacc15,
  alert: 0xef4444,
  free: 0x4ade80,
  unavailable: 0x94a3b8,
  selected: 0x818cf8,
} as const;

export interface DogCoat {
  id: string;
  main: number;
  secondary: number;
  ears: number;
  floppy: boolean;
}

export const DOG_COATS: DogCoat[] = [
  { id: 'golden', main: 0xe2b25f, secondary: 0xf0d08f, ears: 0xc9953f, floppy: true },
  { id: 'beagle', main: 0x9a5a2e, secondary: 0xf4efe6, ears: 0x6b3b1d, floppy: true },
  { id: 'border', main: 0x22252b, secondary: 0xf2f2f0, ears: 0x1a1c20, floppy: false },
  { id: 'husky', main: 0x868c96, secondary: 0xf2f2f0, ears: 0x5f6570, floppy: false },
  { id: 'tan', main: 0xc98b4b, secondary: 0xe8c79a, ears: 0xa66c33, floppy: true },
  { id: 'chocolate', main: 0x5a3a22, secondary: 0x7a5236, ears: 0x452c19, floppy: true },
  { id: 'cream', main: 0xefe0c0, secondary: 0xfaf3e3, ears: 0xd9c49b, floppy: true },
  { id: 'shepherd', main: 0xc58a3d, secondary: 0x2a2420, ears: 0x2a2420, floppy: false },
  { id: 'black', main: 0x2a2a2e, secondary: 0x8a6a4a, ears: 0x1f1f22, floppy: true },
];

/** Hash estable (FNV-1a) para variaciones decorativas deterministas. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Abrigo decorativo determinista. La UI NUNCA identifica perros por color de modelo (§7.4). */
export function coatFor(dogId: string): DogCoat {
  return DOG_COATS[hashString(dogId) % DOG_COATS.length]!;
}

/** PRNG determinista (mulberry32) para la decoración procedimental. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
