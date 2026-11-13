import * as THREE from 'three';
import { GeoBuilder } from '../geo.js';
import type { SceneMaterials } from '../materials.js';
import { PALETTE, rng } from '../palette.js';
import { textTexture } from '../text-texture.js';
import type { SceneStrings } from '../strings.js';
import { DOG_SCALE, WALKER_SCALE } from './characters.js';

/**
 * Maquetas de INTERIOR en corte isométrico (consulta veterinaria y comedor). Las paredes traseras
 * (−x, −z) son altas y las delanteras (+x, +z) bajas para ver el interior desde la cámara (+x, +z).
 * Todas las piezas estáticas se fusionan en pocas geometrías (pocas draw calls).
 */

export type InteriorKind = 'VET' | 'DINING';

/** Altura del suelo interior. */
const F = 0.3;

export interface InteriorSlot {
  index: number;
  /** Posición del perro (suelo o camilla). */
  dogAt: THREE.Vector3;
  /** Orientación de pie (comiendo) y sentado (esperando). */
  yaw: number;
  sitYaw: number;
  /** Centro del anillo de estado (cuenco, camilla o puesto de espera). */
  ringAt: THREE.Vector3;
  ringScale: number;
  /** Volumen invisible para seleccionar el puesto. */
  pick: THREE.Mesh;
  /** Persona acompañante (visible solo si el puesto está ocupado). */
  companion: THREE.Object3D | null;
  /** Mano del acompañante (correa), en coordenadas de mundo. */
  companionHand: THREE.Vector3 | null;
  /** Comida del cuenco (comedor). */
  food: THREE.Object3D | null;
}

export interface BuiltInterior {
  group: THREE.Group;
  slots: InteriorSlot[];
  /** Ancla del rótulo de sala (p. ej. «Consulta 1 · En uso»). */
  roomAnchor: THREE.Vector3 | null;
  textures: THREE.Texture[];
  /** Punto que encuadra la cámara y anchura a encajar. */
  focus: THREE.Vector3;
  extent: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

type Strings = Pick<SceneStrings, 'signVet' | 'signDining' | 'signPrep' | 'signWaiting'>;

export function buildInterior(kind: InteriorKind, mats: SceneMaterials, strings: Strings): BuiltInterior {
  return kind === 'VET' ? buildVetInterior(mats, strings) : buildDiningInterior(mats, strings);
}

/* ================================================================ piezas comunes */

interface Ctx {
  group: THREE.Group;
  b: GeoBuilder;
  glow: GeoBuilder;
  mats: SceneMaterials;
  textures: THREE.Texture[];
}

function newCtx(mats: SceneMaterials, name: string): Ctx {
  const group = new THREE.Group();
  group.name = name;
  return { group, b: new GeoBuilder(), glow: new GeoBuilder(), mats, textures: [] };
}

function finish(c: Ctx): void {
  const mesh = new THREE.Mesh(c.b.build(), c.mats.vertex);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  c.group.add(mesh);
  if (!c.glow.isEmpty) c.group.add(new THREE.Mesh(c.glow.build(), c.mats.glow));
}

/** Césped facetado en losas con ligera variación de tono. */
function ground(c: Ctx, half: number, seed: number): void {
  const rand = rng(seed);
  const tile = 6;
  for (let x = -half; x < half; x += tile)
    for (let z = -half; z < half; z += tile) {
      const col = PALETTE.grass[Math.floor(rand() * PALETTE.grass.length)]!;
      c.b.box(tile, 0.2, tile, col, { x: x + tile / 2, y: -0.1, z: z + tile / 2 });
    }
}

/** Muro recto entre dos puntos (alineado con un eje), con remate superior. */
function wall(
  c: Ctx,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  h: number,
  color: number,
  cap = PALETTE.wallSlate,
  t = 0.35,
): void {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
  const cx = (x1 + x2) / 2;
  const cz = (z1 + z2) / 2;
  const w = alongX ? len : t;
  const d = alongX ? t : len;
  c.b.block(w, h, d, color, { x: cx, y: F, z: cz });
  c.b.block(alongX ? len + 0.02 : t + 0.12, 0.18, alongX ? t + 0.12 : len + 0.02, cap, {
    x: cx,
    y: F + h,
    z: cz,
  });
  // Zócalo
  c.b.block(alongX ? len : t + 0.04, 0.35, alongX ? t + 0.04 : len, 0xcfc8bd, { x: cx, y: F, z: cz });
}

function tree(c: Ctx, x: number, z: number, s: number, i: number): void {
  c.b.cylinder(0.18 * s, 0.28 * s, 1.8 * s, 6, PALETTE.trunk, { x, y: 0.9 * s, z });
  const green = PALETTE.foliage[i % PALETTE.foliage.length]!;
  c.b.add(new THREE.IcosahedronGeometry(1.6 * s, 0), green, { x, y: 2.9 * s, z, ry: i, rx: 0.3 });
  c.b.add(new THREE.IcosahedronGeometry(0.95 * s, 0), new THREE.Color(green).offsetHSL(0, 0, 0.05), {
    x: x + 0.4 * s,
    y: 3.9 * s,
    z: z - 0.3 * s,
    ry: i * 2,
  });
}

function bush(c: Ctx, x: number, z: number, s = 1, planter = false): void {
  if (planter) c.b.block(1.3 * s, 0.6, 1.3 * s, PALETTE.concreteDark, { x, z });
  c.b.add(new THREE.IcosahedronGeometry(0.75 * s, 0), PALETTE.bush[Math.abs(Math.round(x + z)) % 3]!, {
    x,
    y: (planter ? 0.95 : 0.55) * s,
    z,
    sy: 0.85,
  });
}

function lamp(c: Ctx, x: number, z: number): void {
  c.b.block(0.3, 0.25, 0.3, PALETTE.metal, { x, z });
  c.b.block(0.13, 2.1, 0.13, PALETTE.metal, { x, z });
  c.b.block(0.34, 0.12, 0.34, PALETTE.metal, { x, y: 2.55, z });
  c.glow.block(0.26, 0.4, 0.26, PALETTE.lampGlow, { x, y: 2.15, z });
}

/** Aplique de pared (luz cálida). `nx`/`nz`: normal de la cara visible. */
function wallLight(c: Ctx, x: number, y: number, z: number, nx: number, nz: number): void {
  c.glow.box(nx ? 0.08 : 0.55, 0.28, nz ? 0.08 : 0.55, PALETTE.lampGlow, {
    x: x + nx * 0.05,
    y,
    z: z + nz * 0.05,
  });
}

function plant(c: Ctx, x: number, z: number): void {
  c.b.cylinder(0.32, 0.24, 0.55, 8, 0xd6cdbf, { x, y: F + 0.27, z });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    c.b.add(new THREE.ConeGeometry(0.16, 1.0, 4), PALETTE.foliage[k % 5]!, {
      x: x + Math.cos(a) * 0.18,
      y: F + 1.0,
      z: z + Math.sin(a) * 0.18,
      rx: Math.sin(a) * 0.45,
      rz: -Math.cos(a) * 0.45,
    });
  }
}

/** Rótulo de texto en un plano. */
function sign(
  c: Ctx,
  tex: THREE.Texture,
  w: number,
  h: number,
  pos: [number, number, number],
  ry = 0,
): THREE.Mesh {
  c.textures.push(tex);
  const mat = c.mats.track(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(...pos);
  m.rotation.y = ry;
  c.group.add(m);
  return m;
}

function hiddenPick(c: Ctx, w: number, h: number, d: number, at: THREE.Vector3, index: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c.mats.hidden);
  m.position.set(at.x, at.y + h / 2, at.z);
  m.userData = { pickKind: 'slot', slot: index };
  c.group.add(m);
  return m;
}

/* -------------------------------------------------------------- personas */

export type StaffKind = 'vet' | 'cook' | 'keeper' | 'seated';

const EYE = 0x161616;

/** Personal estilizado (sin rasgos identificativos). Geometría fusionada en unidades de personaje. */
function staffGeometry(kind: StaffKind, skin: number, pants: number): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const coat = kind === 'vet' ? 0xf3f4f6 : PALETTE.shirt;
  const legs = kind === 'vet' ? 0x0f766e : pants;
  if (kind === 'seated') {
    b.box(0.38, 0.18, 0.22, legs, { y: 0.55 });
    for (const x of [-0.1, 0.1]) {
      b.box(0.15, 0.15, 0.5, legs, { x, y: 0.55, z: 0.25 });
      b.box(0.15, 0.5, 0.15, legs, { x, y: 0.28, z: 0.48 });
      b.box(0.16, 0.1, 0.27, PALETTE.shoe, { x, y: 0.05, z: 0.54 });
    }
    b.box(0.42, 0.55, 0.25, coat, { y: 0.9 });
    b.box(0.11, 0.3, 0.13, coat, { x: -0.27, y: 0.98, z: 0.05, rx: -0.4 });
    b.box(0.11, 0.3, 0.13, coat, { x: 0.27, y: 0.98, z: 0.05, rx: -0.4 });
    b.box(0.09, 0.22, 0.1, skin, { x: 0.27, y: 0.8, z: 0.22, rx: -1.2 });
    b.box(0.09, 0.22, 0.1, skin, { x: -0.27, y: 0.8, z: 0.22, rx: -1.2 });
    b.box(0.12, 0.08, 0.12, skin, { y: 1.2 });
    b.add(new THREE.IcosahedronGeometry(0.16, 1), skin, { y: 1.34 });
    b.cylinder(0.165, 0.17, 0.09, 10, PALETTE.cap, { y: 1.45 });
    b.box(0.2, 0.025, 0.16, PALETTE.cap, { y: 1.42, z: 0.18 });
    b.box(0.04, 0.04, 0.02, EYE, { x: -0.06, y: 1.35, z: 0.15 });
    b.box(0.04, 0.04, 0.02, EYE, { x: 0.06, y: 1.35, z: 0.15 });
    b.box(0.34, 0.4, 0.17, PALETTE.backpack, { y: 0.4, x: -0.45, z: 0.1 });
    return b.build();
  }
  // De pie
  for (const x of [-0.1, 0.1]) {
    b.box(0.15, 0.72, 0.17, legs, { x, y: 0.42 });
    b.box(0.16, 0.1, 0.27, PALETTE.shoe, { x, y: 0.05, z: 0.04 });
  }
  b.box(0.38, 0.18, 0.22, legs, { y: 0.84 });
  b.box(0.42, 0.55, 0.25, coat, { y: 1.18 });
  if (kind === 'vet') {
    // Bata larga abierta + estetoscopio
    b.box(0.44, 0.45, 0.27, coat, { y: 0.78 });
    b.box(0.08, 0.6, 0.02, 0x0f766e, { y: 1.1, z: 0.13 });
    b.box(0.03, 0.3, 0.03, 0x334155, { x: 0.08, y: 1.28, z: 0.135 });
    b.box(0.08, 0.2, 0.07, 0x3b2a1e, { y: 1.5, z: -0.17, rx: 0.3 });
  }
  if (kind === 'cook') {
    b.box(0.4, 0.75, 0.04, 0xf8fafc, { y: 0.95, z: 0.14 });
  }
  b.box(0.12, 0.08, 0.12, skin, { y: 1.48 });
  b.add(new THREE.IcosahedronGeometry(0.16, 1), skin, { y: 1.62 });
  if (kind === 'vet') {
    b.add(new THREE.IcosahedronGeometry(0.17, 1), 0x3b2a1e, { y: 1.68, z: -0.03, sy: 0.75 });
  } else {
    b.cylinder(0.165, 0.17, 0.09, 10, PALETTE.cap, { y: 1.73 });
    b.box(0.2, 0.025, 0.16, PALETTE.cap, { y: 1.7, z: 0.18 });
  }
  b.box(0.04, 0.04, 0.02, EYE, { x: -0.06, y: 1.63, z: 0.15 });
  b.box(0.04, 0.04, 0.02, EYE, { x: 0.06, y: 1.63, z: 0.15 });
  // Brazos hacia delante (exploran / preparan / sujetan la tableta)
  const hand = kind === 'cook' ? 0x93c5fd : skin;
  for (const x of [-0.27, 0.27]) {
    b.box(0.11, 0.3, 0.13, coat, { x, y: 1.28, z: 0.06, rx: -0.6 });
    b.box(0.09, 0.26, 0.1, hand, { x: x * 0.85, y: 1.1, z: 0.26, rx: -1.1 });
  }
  if (kind === 'keeper') b.box(0.36, 0.26, 0.03, 0x1f2937, { y: 1.18, z: 0.4, rx: -0.6 });
  return b.build();
}

function staff(
  c: Ctx,
  kind: StaffKind,
  x: number,
  y: number,
  z: number,
  yaw: number,
  variant = 0,
): THREE.Mesh {
  const skin = PALETTE.skin[variant % PALETTE.skin.length]!;
  const pants = PALETTE.pants[variant % PALETTE.pants.length]!;
  const m = new THREE.Mesh(staffGeometry(kind, skin, pants), c.mats.vertex);
  m.scale.setScalar(WALKER_SCALE);
  m.position.set(x, y, z);
  m.rotation.y = yaw;
  m.castShadow = true;
  c.group.add(m);
  return m;
}

/** Mano del acompañante sentado (local, sin escalar) → mundo. */
function seatedHand(m: THREE.Object3D): THREE.Vector3 {
  m.updateMatrixWorld(true);
  return new THREE.Vector3(0.27, 0.72, 0.32).applyMatrix4(m.matrixWorld);
}

/* ========================================================== VETERINARIO */

function buildVetInterior(mats: SceneMaterials, strings: Strings): BuiltInterior {
  const c = newCtx(mats, 'interior-vet');
  const { b, glow } = c;
  const H = 3.8;
  const HL = 1.0;
  ground(c, 36, 11);

  // Camino de acceso desde la entrada (+x)
  for (let k = 0; k < 7; k++)
    b.box(1.9, 0.08, 4.2, k % 2 ? PALETTE.path : PALETTE.pathEdge, { x: 12.8 + k * 2, y: 0.04, z: 3 });
  // Losa y suelos por estancia
  b.block(23, F, 19, PALETTE.concrete, { x: 0, z: 0 });
  b.block(10, 0.03, 18, 0xdfe5e8, { x: -6, y: F, z: 0 }); // consulta
  b.block(12, 0.03, 6, 0xe2e6ea, { x: 5, y: F, z: -6 }); // farmacia
  b.block(12, 0.03, 12, 0xe9dfd2, { x: 5, y: F, z: 3 }); // espera
  // Juntas de baldosa en la consulta
  for (let k = -8; k <= 8; k += 2) b.box(10, 0.035, 0.04, 0xc9d1d6, { x: -6, y: F + 0.02, z: k });

  // Muros exteriores (traseros altos, delanteros bajos)
  wall(c, -11.2, -9, 11.2, -9, H, PALETTE.wallLight);
  wall(c, -11, -9, -11, 9, H, PALETTE.wallLight);
  wall(c, -11.2, 9, 11.2, 9, HL, PALETTE.wallLight);
  wall(c, 11, -9, 11, 0.6, HL, PALETTE.wallLight);
  wall(c, 11, 5.4, 11, 9, HL, PALETTE.wallLight);
  // Tabiques interiores (con huecos de paso)
  wall(c, -1, -9, -1, 2.2, 2.6, PALETTE.wallLight);
  wall(c, -1, 5.2, -1, 9, 2.6, PALETTE.wallLight);
  wall(c, -1, -3, 0.6, -3, 2.4, PALETTE.wallLight);
  wall(c, 3.4, -3, 11, -3, 2.4, PALETTE.wallLight);

  // Fachada de entrada (+x): rótulo turquesa bajo y marco de puerta
  b.box(0.5, 1.1, 10.5, PALETTE.teal, { x: 11.55, y: F + 0.75, z: 2.6 });
  for (const z of [0.7, 5.3]) b.block(0.4, 2.8, 0.4, PALETTE.metal, { x: 11, y: F, z });
  b.box(0.45, 0.25, 5.0, PALETTE.metal, { x: 11, y: F + 2.8, z: 3 });
  b.block(1.4, 0.03, 4.0, 0x2b3442, { x: 10.2, y: F, z: 3 }); // felpudo

  // --- Consulta ---
  // Camilla
  b.block(0.5, 0.95, 0.5, PALETTE.metalLight, { x: -6, y: F, z: 2 });
  b.block(1.6, 0.12, 1.0, PALETTE.metal, { x: -6, y: F, z: 2 });
  b.block(3.0, 0.14, 1.7, 0xcbd5e1, { x: -6, y: F + 0.95, z: 2 });
  b.block(2.9, 0.1, 1.6, 0x14b8a6, { x: -6, y: F + 1.09, z: 2 });
  // Monitor en pared (−x)
  b.box(0.12, 1.3, 2.2, PALETTE.metal, { x: -10.75, y: F + 2.5, z: -1.5 });
  glow.box(0.04, 1.1, 2.0, 0x0e7490, { x: -10.67, y: F + 2.5, z: -1.5 });
  glow.box(0.05, 0.08, 1.4, 0x67e8f9, { x: -10.64, y: F + 2.5, z: -1.3 });
  glow.box(0.05, 0.42, 0.42, 0x67e8f9, { x: -10.64, y: F + 2.45, z: -2.1 });
  // Carro de instrumental
  b.block(1.3, 1.05, 0.9, 0xe5e7eb, { x: -9.4, y: F, z: -4.6 });
  for (let k = 0; k < 3; k++) b.box(1.1, 0.04, 0.02, 0x9ca3af, { x: -9.4, y: F + 0.3 + k * 0.3, z: -4.14 });
  for (let k = 0; k < 4; k++)
    b.cylinder(0.08, 0.08, 0.32, 6, [0x14b8a6, 0xf8fafc, 0x38bdf8, 0xf59e0b][k]!, {
      x: -9.9 + k * 0.32,
      y: F + 1.21,
      z: -4.6,
    });
  b.box(0.5, 0.18, 0.4, 0x0f766e, { x: -8.9, y: F + 1.14, z: -4.5 });
  // Vitrina con frascos (pared −z)
  b.block(2.6, 3.0, 0.9, 0xf3f4f6, { x: -4.2, y: F, z: -8.4 });
  for (let s = 0; s < 3; s++) {
    b.box(2.4, 0.05, 0.75, 0xd1d5db, { x: -4.2, y: F + 1.1 + s * 0.65, z: -8.25 });
    for (let k = 0; k < 6; k++)
      b.cylinder(0.1, 0.1, 0.32, 6, [0x14b8a6, 0xf8fafc, 0xfb923c, 0x38bdf8][(k + s) % 4]!, {
        x: -5.2 + k * 0.38,
        y: F + 1.3 + s * 0.65,
        z: -8.2,
      });
  }
  // Taburete
  b.cylinder(0.08, 0.08, 0.7, 6, PALETTE.metal, { x: -3.6, y: F + 0.35, z: 5.2 });
  b.cylinder(0.45, 0.45, 0.14, 10, 0x14b8a6, { x: -3.6, y: F + 0.75, z: 5.2 });
  b.cylinder(0.5, 0.5, 0.05, 6, PALETTE.metal, { x: -3.6, y: F + 0.03, z: 5.2 });
  // Cruz verde luminosa en la pared trasera
  glow.box(0.5, 1.5, 0.12, PALETTE.green, { x: -7, y: F + 2.9, z: -8.75 });
  glow.box(1.5, 0.5, 0.12, PALETTE.green, { x: -7, y: F + 2.9, z: -8.75 });
  wallLight(c, -10.8, F + 3.0, 4.5, 1, 0);
  wallLight(c, -2, F + 3.1, -8.8, 0, 1);

  // --- Farmacia ---
  for (let s = 0; s < 3; s++) {
    b.box(5.8, 0.06, 0.6, 0xe5e7eb, { x: 2.8, y: F + 1.6 + s * 0.6, z: -8.5 });
    for (let k = 0; k < 9; k++) {
      const col = [0xf8fafc, 0x14b8a6, 0xef4444, 0x38bdf8, 0xfbbf24][(k * 3 + s) % 5]!;
      b.block(0.38, 0.38, 0.3, col, { x: 0.4 + k * 0.6, y: F + 1.63 + s * 0.6, z: -8.5 });
    }
  }
  b.block(5.8, 1.05, 1.0, 0xd1d5db, { x: 2.8, y: F, z: -8.3 });
  b.box(5.9, 0.08, 1.05, 0xf3f4f6, { x: 2.8, y: F + 1.08, z: -8.3 });
  b.box(1.0, 0.06, 0.7, 0x9ca3af, { x: 1.4, y: F + 1.13, z: -8.2 }); // fregadero
  b.box(0.06, 0.4, 0.06, PALETTE.metalLight, { x: 1.4, y: F + 1.3, z: -8.6 });
  // Botiquín (blanco con cruz roja) sobre la encimera
  b.block(0.8, 0.55, 0.5, 0xf8fafc, { x: 4.4, y: F + 1.12, z: -8.2 });
  b.box(0.12, 0.34, 0.02, 0xef4444, { x: 4.4, y: F + 1.4, z: -7.94 });
  b.box(0.34, 0.12, 0.02, 0xef4444, { x: 4.4, y: F + 1.4, z: -7.94 });
  // Armario alto
  b.block(2.2, 3.3, 1.0, 0x115e67, { x: 8.9, y: F, z: -8.3 });
  b.box(0.04, 3.0, 0.02, 0x0b3b40, { x: 8.9, y: F + 1.65, z: -7.79 });
  b.box(0.06, 0.5, 0.06, PALETTE.metalLight, { x: 8.7, y: F + 1.7, z: -7.76 });
  b.box(0.06, 0.5, 0.06, PALETTE.metalLight, { x: 9.1, y: F + 1.7, z: -7.76 });
  wallLight(c, 6.6, F + 3.0, -8.8, 0, 1);

  // --- Sala de espera ---
  const bench = (x: number, z: number, len: number, alongX: boolean) => {
    const w = alongX ? len : 0.9;
    const d = alongX ? 0.9 : len;
    for (const k of [-1, 1])
      b.block(alongX ? 0.12 : 0.7, 0.45, alongX ? 0.7 : 0.12, PALETTE.metal, {
        x: x + (alongX ? (k * (len - 0.4)) / 2 : 0),
        y: F,
        z: z + (alongX ? 0 : (k * (len - 0.4)) / 2),
      });
    b.block(w, 0.18, d, 0x2f8f86, { x, y: F + 0.45, z });
    // Respaldo contra la pared trasera
    b.block(alongX ? len : 0.18, 0.75, alongX ? 0.18 : len, 0x2f8f86, {
      x: x + (alongX ? 0 : -0.4),
      y: F + 0.63,
      z: z + (alongX ? -0.4 : 0),
    });
  };
  bench(4.2, -2.2, 3.4, true);
  bench(8.6, -2.2, 3.4, true);
  bench(-0.25, 7.0, 3.4, false);
  plant(c, 1.6, -2.3);
  plant(c, 10.3, -2.3);
  // Cuadro con huella en el tabique (cara +z)
  b.box(1.5, 1.2, 0.08, 0x1f2937, { x: 6.4, y: F + 1.75, z: -2.78 });
  sign(
    c,
    textTexture('', {
      width: 128,
      height: 128,
      background: '#e6f4f1',
      radius: 6,
      icon: 'paw',
      iconColor: '#0f766e',
    }),
    1.25,
    0.95,
    [6.4, F + 1.75, -2.72],
  );
  wallLight(c, 2.2, F + 2.0, -2.82, 0, 1);
  wallLight(c, 10.5, F + 2.0, -2.82, 0, 1);

  // Rótulos
  sign(
    c,
    textTexture(strings.signVet, {
      width: 1024,
      height: 128,
      color: '#ffffff',
      icon: 'cross',
      iconColor: '#22c55e',
      font: '800 78px Inter, "Segoe UI", Arial, sans-serif',
    }),
    9.6,
    1.0,
    [11.81, F + 0.75, 2.6],
    Math.PI / 2,
  );

  // Exterior
  for (const [x, z] of [
    [14, -1.2],
    [14, 7.2],
  ] as const)
    lamp(c, x, z);
  for (const [x, z, s] of [
    [13.5, -5, 1.1],
    [13.2, 10.5, 1],
    [-6, 11.2, 1.2],
    [2, 11.5, 0.9],
    [8, 11.3, 1],
  ] as const)
    bush(c, x, z, s, true);
  const treesAt: [number, number, number][] = [
    [-15, -12, 1.2],
    [-16, -3, 1.1],
    [-15.5, 6, 1.3],
    [-12, 14, 1.1],
    [-4, 15, 1.2],
    [5, 15, 1.0],
    [13, 14.5, 1.2],
    [18, 9, 1.1],
    [18.5, -4, 1.3],
    [15, -12.5, 1.1],
    [5, -13, 1.2],
    [-5, -13.5, 1.1],
    [22, 3, 0.9],
  ];
  treesAt.forEach(([x, z, s], i) => tree(c, x, z, s, i));
  // Valla de madera
  for (let k = 0; k < 5; k++) {
    b.block(0.18, 1.0, 0.18, PALETTE.woodDark, { x: 15 + k * 1.6, z: 12 });
    if (k < 4) {
      b.box(1.6, 0.12, 0.08, PALETTE.wood, { x: 15.8 + k * 1.6, y: 0.7, z: 12 });
      b.box(1.6, 0.12, 0.08, PALETTE.wood, { x: 15.8 + k * 1.6, y: 0.35, z: 12 });
    }
  }

  // Personal (decorativo; nunca identifica a nadie)
  staff(c, 'vet', -8.2, F, 2.6, Math.PI / 2 + 0.25, 0);

  // Puestos: 0 = camilla; 1-3 = espera (con acompañante sentado)
  const slots: InteriorSlot[] = [];
  const tableTop = F + 1.19;
  slots.push({
    index: 0,
    dogAt: new THREE.Vector3(-6, tableTop, 2),
    yaw: Math.PI / 4,
    sitYaw: Math.PI / 4,
    ringAt: new THREE.Vector3(-6, F + 0.04, 2),
    ringScale: 2.1,
    pick: hiddenPick(c, 3.2, 2.6, 2.2, new THREE.Vector3(-6, F, 2), 0),
    companion: null,
    companionHand: null,
    food: null,
  });
  const waiting: { dog: [number, number]; seat: [number, number]; yaw: number; seatYaw: number }[] = [
    { dog: [3.0, -0.6], seat: [4.4, -2.1], yaw: Math.PI / 5, seatYaw: 0 },
    { dog: [7.4, -0.6], seat: [8.8, -2.1], yaw: Math.PI / 5, seatYaw: 0 },
    { dog: [1.4, 6.0], seat: [-0.2, 7.4], yaw: Math.PI / 2.4, seatYaw: Math.PI / 2 },
  ];
  waiting.forEach((w, i) => {
    const comp = staff(c, 'seated', w.seat[0], F + 0.08, w.seat[1], w.seatYaw, i + 1);
    comp.visible = false;
    const at = new THREE.Vector3(w.dog[0], F, w.dog[1]);
    slots.push({
      index: i + 1,
      dogAt: at,
      yaw: w.yaw,
      sitYaw: w.yaw,
      ringAt: at.clone().setY(F + 0.04),
      ringScale: 1.2,
      pick: hiddenPick(c, 2.0, 2.0, 2.0, at, i + 1),
      companion: comp,
      companionHand: seatedHand(comp),
      food: null,
    });
  });
  // Puestos 4-5: perros esperando sueltos en la sala (sin acompañante sentado).
  for (const [k, [x, z]] of (
    [
      [5.4, 3.8],
      [8.8, 5.6],
    ] as const
  ).entries()) {
    const at = new THREE.Vector3(x, F, z);
    slots.push({
      index: 4 + k,
      dogAt: at,
      yaw: Math.PI / 4,
      sitYaw: Math.PI / 4,
      ringAt: at.clone().setY(F + 0.04),
      ringScale: 1.2,
      pick: hiddenPick(c, 2.0, 2.0, 2.0, at, 4 + k),
      companion: null,
      companionHand: null,
      food: null,
    });
  }

  finish(c);
  return {
    group: c.group,
    slots,
    roomAnchor: new THREE.Vector3(-6, F + 3.6, 2),
    textures: c.textures,
    focus: new THREE.Vector3(-0.5, 0, -1.5),
    extent: 37,
    bounds: { minX: -16, maxX: 20, minZ: -14, maxZ: 16 },
  };
}

/* ============================================================== COMEDOR */

/** Columnas (x) y filas (z) de los 6 comederos: 01-03 detrás, 04-06 delante. */
const STATION_X = [-6.2, 0, 6.2];
const STATION_Z = [-1.2, 5.4];

function buildDiningInterior(mats: SceneMaterials, strings: Strings): BuiltInterior {
  const c = newCtx(mats, 'interior-dining');
  const { b, glow } = c;
  const H = 3.6;
  const HL = 1.0;
  ground(c, 38, 23);

  b.block(25, F, 21, PALETTE.concrete, { x: 0, z: 0 });
  b.block(24, 0.03, 20, 0xd9d4ce, { x: 0, y: F, z: 0 });
  b.block(24, 0.035, 5.6, 0xc9c4bd, { x: 0, y: F, z: -7.2 }); // zona de preparación

  // Muros
  wall(c, -12.2, -10, 12.2, -10, H, PALETTE.wallLight);
  wall(c, -12, -10, -12, 10, H, PALETTE.wallLight);
  wall(c, -12.2, 10, -10.6, 10, HL, PALETTE.wallLight);
  wall(c, -6.4, 10, 12.2, 10, HL, PALETTE.wallLight);
  wall(c, 12, -10, 12, 10, HL, PALETTE.wallLight);
  // Rótulo «COMEDOR» en la fachada (+z) y marco de puerta
  b.box(9.5, 1.1, 0.5, PALETTE.teal, { x: 1.4, y: F + 0.75, z: 10.55 });
  for (const x of [-10.6, -6.4]) b.block(0.4, 2.8, 0.4, PALETTE.metal, { x, y: F, z: 10 });
  b.box(4.6, 0.25, 0.45, PALETTE.metal, { x: -8.5, y: F + 2.8, z: 10 });
  sign(
    c,
    textTexture(strings.signDining, {
      width: 1024,
      height: 128,
      color: '#ffffff',
      icon: 'fork',
      iconColor: '#ffffff',
      font: '800 80px Inter, "Segoe UI", Arial, sans-serif',
    }),
    8.6,
    0.95,
    [1.4, F + 0.75, 10.81],
  );

  // --- Preparación ---
  b.block(9.0, 1.05, 1.5, 0xa8a29e, { x: -2.5, y: F, z: -6.4 });
  b.box(9.2, 0.1, 1.6, 0xd6d3d1, { x: -2.5, y: F + 1.1, z: -6.4 });
  for (const [x, col] of [
    [-5.2, 0x9ca3af],
    [-1.6, 0x9ca3af],
  ] as const) {
    b.cylinder(0.45, 0.4, 0.22, 10, col, { x, y: F + 1.26, z: -6.3 });
    b.cylinder(0.38, 0.38, 0.06, 10, 0x8a5a2b, { x, y: F + 1.36, z: -6.3 });
  }
  b.block(1.2, 0.14, 0.7, 0x6b7280, { x: 0.8, y: F + 1.15, z: -6.4 });
  // Estanterías (pared −z) con cajas y botes
  for (let s = 0; s < 3; s++) {
    b.box(6.0, 0.06, 0.7, 0x78716c, { x: 4.0, y: F + 0.9 + s * 0.85, z: -9.45 });
    for (let k = 0; k < 6; k++)
      b.block(0.75, 0.55, 0.55, [0xd6a35c, 0x14b8a6, 0xe7c48f][(k + s) % 3]!, {
        x: 1.6 + k * 0.95,
        y: F + 0.93 + s * 0.85,
        z: -9.45,
      });
  }
  for (const x of [1.0, 7.0]) b.block(0.1, 3.0, 0.7, 0x57534e, { x, y: F, z: -9.45 });
  // Estantería pared −x con tarros
  for (let s = 0; s < 3; s++) {
    b.box(0.7, 0.06, 3.6, 0x78716c, { x: -11.45, y: F + 1.0 + s * 0.8, z: -6.5 });
    for (let k = 0; k < 4; k++)
      b.cylinder(0.2, 0.2, 0.42, 8, [0xe7c48f, 0xf8fafc, 0xd6a35c][(k + s) % 3]!, {
        x: -11.45,
        y: F + 1.24 + s * 0.8,
        z: -7.9 + k * 0.9,
      });
  }
  // Sacos de pienso con huella
  for (const [x, z] of [
    [-8.6, -8.6],
    [-7.4, -8.9],
  ] as const) {
    b.block(1.0, 1.25, 0.7, 0xc9a26b, { x, y: F, z, ry: 0.15 });
    b.box(0.9, 0.2, 0.6, 0xb38a55, { x, y: F + 1.35, z, ry: 0.15 });
  }
  // Nevera
  b.block(1.8, 3.0, 1.3, 0xd1d5db, { x: 10.2, y: F, z: -8.9 });
  b.box(0.04, 2.8, 0.02, 0x9ca3af, { x: 10.2, y: F + 1.5, z: -8.24 });
  b.box(0.08, 0.6, 0.06, PALETTE.metal, { x: 10.0, y: F + 1.9, z: -8.2 });
  // Cajas apiladas
  b.block(1.0, 0.8, 0.9, 0xd6a35c, { x: 8.2, y: F, z: -9.2 });
  b.block(0.9, 0.7, 0.8, 0xe7c48f, { x: 8.2, y: F + 0.8, z: -9.2, ry: 0.2 });
  // Rótulo «PREPARACIÓN» en la pared trasera
  b.box(5.2, 0.95, 0.12, PALETTE.teal, { x: -3, y: F + 2.75, z: -9.78 });
  sign(
    c,
    textTexture(strings.signPrep, {
      width: 768,
      height: 128,
      color: '#ffffff',
      font: '800 72px Inter, "Segoe UI", Arial, sans-serif',
    }),
    5.0,
    0.82,
    [-3, F + 2.75, -9.7],
  );
  wallLight(c, 6.0, F + 3.1, -9.8, 0, 1);
  wallLight(c, -11.8, F + 3.0, 1.0, 1, 0);
  wallLight(c, -11.8, F + 3.0, 6.5, 1, 0);

  // --- Comederos ---
  const slots: InteriorSlot[] = [];
  STATION_Z.forEach((rz, row) => {
    // Tabiques bajos entre puestos
    for (const px of [-9.3, -3.1, 3.1, 9.3]) b.block(0.25, 1.3, 3.6, 0xe9e4dc, { x: px, y: F, z: rz - 0.5 });
    for (const px of [-9.3, -3.1, 3.1, 9.3])
      b.block(0.35, 0.12, 3.7, PALETTE.wallSlate, { x: px, y: F + 1.3, z: rz - 0.5 });
    // Pared trasera baja de la fila
    b.block(18.6, 1.3, 0.25, 0xe9e4dc, { x: 0, y: F, z: rz - 2.3 });
    b.block(18.7, 0.12, 0.35, PALETTE.wallSlate, { x: 0, y: F + 1.3, z: rz - 2.3 });
    STATION_X.forEach((cx, col) => {
      const index = row * 3 + col;
      b.block(5.6, 0.04, 3.6, 0xbfb8b0, { x: cx, y: F, z: rz - 0.5 });
      // Cuenco
      const bowl = new THREE.Vector3(cx, F, rz + 0.1);
      b.cylinder(0.55, 0.4, 0.26, 12, 0x94a3b8, { x: bowl.x, y: F + 0.15, z: bowl.z });
      b.cylinder(0.44, 0.44, 0.03, 12, 0x475569, { x: bowl.x, y: F + 0.29, z: bowl.z });
      const food = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.08, 12),
        c.mats.track(new THREE.MeshLambertMaterial({ color: 0x9a5b2a, flatShading: true })),
      );
      food.position.set(bowl.x, F + 0.31, bowl.z);
      food.visible = false;
      c.group.add(food);
      // Placa de número en el suelo, delante del puesto
      const plateTex = textTexture(String(index + 1).padStart(2, '0'), {
        width: 192,
        height: 128,
        background: '#f8fafc',
        radius: 18,
        color: '#0f172a',
        font: '800 84px Inter, "Segoe UI", Arial, sans-serif',
      });
      b.box(1.5, 0.55, 0.12, 0x334155, { x: cx, y: F + 0.35, z: rz + 1.85, rx: -0.35 });
      const plate = sign(c, plateTex, 1.35, 0.9, [cx, F + 0.42, rz + 1.93]);
      plate.rotation.x = -0.35;
      plate.scale.y = 0.55 / 0.9;
      // De pie, el perro come de perfil con el hocico sobre el cuenco; sentado mira a la cámara.
      const yaw = (3 * Math.PI) / 4;
      const dogAt = new THREE.Vector3(cx - Math.sin(yaw) * 1.0, F, rz + 0.1 - Math.cos(yaw) * 1.0);
      slots.push({
        index,
        dogAt,
        yaw,
        sitYaw: Math.PI / 4,
        ringAt: bowl.clone().setY(F + 0.06),
        ringScale: 1.05,
        pick: hiddenPick(c, 5.4, 1.6, 3.4, new THREE.Vector3(cx, F, rz - 0.4), index),
        companion: null,
        companionHand: null,
        food,
      });
    });
  });
  // Jardineras interiores (lado +x)
  for (const z of [-3, 1.5, 6.5]) bush(c, 11.1, z, 0.8, true);
  for (const x of [-9.8, 9.8]) bush(c, x, 8.9, 0.75, true);

  // Personal (decorativo)
  staff(c, 'cook', -3.2, F, -7.7, 0, 1);
  staff(c, 'keeper', 3.2, F, 2.4, -Math.PI / 4, 2);

  // Zona de espera exterior (+z, junto a la puerta)
  b.block(3.4, 0.08, 4.4, PALETTE.plaza, { x: -8.5, y: 0.0, z: 13.2 });
  for (const k of [-1, 1]) b.block(0.12, 0.45, 0.7, PALETTE.metal, { x: -11 + k * 1.4, z: 13 });
  b.block(3.2, 0.18, 0.9, 0x2f8f86, { x: -11, y: 0.45, z: 13 });
  b.block(3.2, 0.75, 0.18, 0x2f8f86, { x: -11, y: 0.63, z: 12.6 });
  b.box(2.0, 0.55, 0.12, PALETTE.teal, { x: -12.6, y: 1.9, z: 10.6 });
  sign(
    c,
    textTexture(strings.signWaiting, {
      width: 384,
      height: 112,
      color: '#ffffff',
      font: '800 64px Inter, "Segoe UI", Arial, sans-serif',
    }),
    1.9,
    0.5,
    [-12.6, 1.9, 10.67],
  );
  plant(c, -13.2, 12.4);

  // Exterior
  for (let k = 0; k < 6; k++)
    b.box(3.6, 0.08, 1.9, k % 2 ? PALETTE.path : PALETTE.pathEdge, { x: -8.5, y: 0.04, z: 16 + k * 2 });
  for (const [x, z] of [
    [-5.5, 13],
    [14, 12],
  ] as const)
    lamp(c, x, z);
  const treesAt: [number, number, number][] = [
    [-16, -13, 1.2],
    [-17, -4, 1.1],
    [-16.5, 5, 1.3],
    [-17, 13, 1.1],
    [-1, 19.5, 1.2],
    [7, 19, 1.1],
    [14, 17.5, 1.0],
    [16.5, 9, 1.3],
    [17, 0, 1.1],
    [16.5, -9, 1.2],
    [7, -14, 1.2],
    [-4, -14.5, 1.1],
    [20, 16, 0.9],
  ];
  treesAt.forEach(([x, z, s], i) => tree(c, x, z, s, i + 3));
  for (const [x, z, s] of [
    [14, 4, 1],
    [14.5, -4, 1.1],
    [10, 13.5, 0.9],
  ] as const)
    bush(c, x, z, s);

  glow.box(0.01, 0.01, 0.01, PALETTE.lampGlow, { y: -5 }); // asegura geometría no vacía
  finish(c);
  return {
    group: c.group,
    slots,
    roomAnchor: null,
    textures: c.textures,
    focus: new THREE.Vector3(-1, 0, 0),
    extent: 39,
    bounds: { minX: -18, maxX: 18, minZ: -15, maxZ: 18 },
  };
}

/** Collar aproximado (local) según postura, para dibujar correas. */
export function collarLocal(pose: 'sit' | 'stand'): THREE.Vector3 {
  return pose === 'stand'
    ? new THREE.Vector3(0, 0.7 * DOG_SCALE, 0.36 * DOG_SCALE)
    : new THREE.Vector3(0, 0.72 * DOG_SCALE, 0.12 * DOG_SCALE);
}
