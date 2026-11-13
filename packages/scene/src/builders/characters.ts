import * as THREE from 'three';
import { GeoBuilder } from '../geo.js';
import { DOG_COATS, PALETTE, hashString, type DogCoat } from '../palette.js';

export const DOG_SCALE = 1.65;
const EYE = 0x161616;

export type DogPose = 'stand' | 'sit';

const geometryCache = new Map<string, THREE.BufferGeometry>();

/** Geometría fusionada de perro estilizado (una draw call por perro, cacheada por abrigo y postura). */
export function dogGeometry(coat: DogCoat, pose: DogPose): THREE.BufferGeometry {
  const key = `${coat.id}:${pose}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;
  const b = new GeoBuilder();
  const { main, secondary, ears } = coat;
  if (pose === 'stand') {
    b.box(0.34, 0.3, 0.72, main, { y: 0.5 });
    b.box(0.3, 0.24, 0.12, secondary, { y: 0.46, z: 0.32 });
    b.box(0.26, 0.06, 0.5, secondary, { y: 0.35 });
    b.box(0.2, 0.24, 0.2, main, { y: 0.66, z: 0.3, rx: 0.5 });
    b.box(0.3, 0.27, 0.3, main, { y: 0.8, z: 0.44 });
    b.box(0.17, 0.13, 0.18, secondary, { y: 0.74, z: 0.65 });
    b.box(0.08, 0.06, 0.05, EYE, { y: 0.785, z: 0.745 });
    b.box(0.045, 0.045, 0.02, EYE, { x: -0.08, y: 0.86, z: 0.595 });
    b.box(0.045, 0.045, 0.02, EYE, { x: 0.08, y: 0.86, z: 0.595 });
    addEars(b, coat, 0.8, 0.42, ears);
    for (const sx of [-0.11, 0.11]) {
      for (const sz of [-0.26, 0.26]) {
        b.box(0.1, 0.36, 0.1, main, { x: sx, y: 0.2, z: sz });
        b.box(0.11, 0.06, 0.13, secondary, { x: sx, y: 0.03, z: sz + 0.01 });
      }
    }
    b.box(0.07, 0.07, 0.34, main, { y: 0.68, z: -0.46, rx: 0.9 });
    b.box(0.32, 0.05, 0.08, 0xd94b3d, { y: 0.7, z: 0.33, rx: 0.5 }); // collar
  } else {
    b.box(0.34, 0.5, 0.36, main, { y: 0.42, z: -0.04, rx: -0.35 });
    b.box(0.3, 0.3, 0.1, secondary, { y: 0.5, z: 0.15, rx: -0.2 });
    b.box(0.3, 0.27, 0.3, main, { y: 0.88, z: 0.14 });
    b.box(0.17, 0.13, 0.18, secondary, { y: 0.82, z: 0.35 });
    b.box(0.08, 0.06, 0.05, EYE, { y: 0.865, z: 0.445 });
    b.box(0.045, 0.045, 0.02, EYE, { x: -0.08, y: 0.94, z: 0.295 });
    b.box(0.045, 0.045, 0.02, EYE, { x: 0.08, y: 0.94, z: 0.295 });
    addEars(b, coat, 0.88, 0.12, ears);
    for (const sx of [-0.09, 0.09]) {
      b.box(0.09, 0.4, 0.09, main, { x: sx, y: 0.2, z: 0.12 });
      b.box(0.1, 0.06, 0.12, secondary, { x: sx, y: 0.03, z: 0.15 });
      b.box(0.12, 0.2, 0.34, main, { x: sx * 1.7, y: 0.1, z: -0.08 });
    }
    b.box(0.06, 0.06, 0.3, main, { x: 0.08, y: 0.05, z: -0.34, ry: 0.4 });
    b.box(0.32, 0.05, 0.08, 0xd94b3d, { y: 0.72, z: 0.1 });
  }
  const g = b.build();
  g.scale(DOG_SCALE, DOG_SCALE, DOG_SCALE);
  g.computeBoundingSphere();
  geometryCache.set(key, g);
  return g;
}

function addEars(b: GeoBuilder, coat: DogCoat, headY: number, headZ: number, color: number) {
  if (coat.floppy) {
    b.box(0.06, 0.2, 0.14, color, { x: -0.17, y: headY - 0.02, z: headZ - 0.02, rz: 0.15 });
    b.box(0.06, 0.2, 0.14, color, { x: 0.17, y: headY - 0.02, z: headZ - 0.02, rz: -0.15 });
  } else {
    b.add(new THREE.ConeGeometry(0.075, 0.18, 4), color, {
      x: -0.09,
      y: headY + 0.2,
      z: headZ - 0.04,
      ry: Math.PI / 4,
    });
    b.add(new THREE.ConeGeometry(0.075, 0.18, 4), color, {
      x: 0.09,
      y: headY + 0.2,
      z: headZ - 0.04,
      ry: Math.PI / 4,
    });
  }
}

/** Ancla del collar (para la correa) en coordenadas locales del perro de pie. */
export const DOG_COLLAR = new THREE.Vector3(0, 0.7 * DOG_SCALE, 0.36 * DOG_SCALE);

export interface WalkerParts {
  group: THREE.Group;
  body: THREE.Mesh;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
}

const walkerBodyCache = new Map<string, THREE.BufferGeometry>();
let legGeometry: THREE.BufferGeometry | null = null;
const legGeometryByPants = new Map<number, THREE.BufferGeometry>();

/** Paseador/a estilizado (sin rasgos identificativos; la identidad se muestra con foto real en la ficha). */
export function createWalker(id: string, material: THREE.Material): WalkerParts {
  const h = hashString(id);
  const skin = PALETTE.skin[h % PALETTE.skin.length]!;
  const pants = PALETTE.pants[(h >> 3) % PALETTE.pants.length]!;
  const ponytail = ((h >> 5) & 1) === 1;
  const key = `${skin}:${pants}:${ponytail}`;
  let bodyGeo = walkerBodyCache.get(key);
  if (!bodyGeo) {
    const b = new GeoBuilder();
    b.box(0.38, 0.18, 0.22, pants, { y: 0.84 });
    b.box(0.42, 0.55, 0.25, PALETTE.shirt, { y: 1.18 });
    b.box(0.12, 0.08, 0.12, skin, { y: 1.48 });
    b.add(new THREE.IcosahedronGeometry(0.16, 1), skin, { y: 1.62 });
    b.cylinder(0.165, 0.17, 0.09, 10, PALETTE.cap, { y: 1.73 });
    b.box(0.2, 0.025, 0.16, PALETTE.cap, { y: 1.7, z: 0.18 });
    b.box(0.04, 0.04, 0.02, EYE, { x: -0.06, y: 1.63, z: 0.15 });
    b.box(0.04, 0.04, 0.02, EYE, { x: 0.06, y: 1.63, z: 0.15 });
    if (ponytail) b.box(0.08, 0.2, 0.07, 0x5a3a22, { y: 1.56, z: -0.17, rx: 0.3 });
    b.box(0.34, 0.4, 0.17, PALETTE.backpack, { y: 1.18, z: -0.21 });
    b.box(0.11, 0.3, 0.13, PALETTE.shirt, { x: -0.27, y: 1.3 });
    b.box(0.09, 0.26, 0.1, skin, { x: -0.27, y: 1.03 });
    b.box(0.11, 0.3, 0.13, PALETTE.shirt, { x: 0.27, y: 1.28, z: 0.06, rx: -0.6 });
    b.box(0.09, 0.26, 0.1, skin, { x: 0.27, y: 1.08, z: 0.24, rx: -1.0 });
    bodyGeo = b.build();
    walkerBodyCache.set(key, bodyGeo);
  }
  legGeometry = legGeometryByPants.get(pants) ?? null;
  if (!legGeometry) {
    const lb = new GeoBuilder();
    lb.box(0.15, 0.72, 0.17, pants, { y: -0.36 });
    lb.box(0.16, 0.1, 0.27, PALETTE.shoe, { y: -0.73, z: 0.04 });
    legGeometry = lb.build();
    legGeometryByPants.set(pants, legGeometry);
  }
  const group = new THREE.Group();
  group.scale.setScalar(WALKER_SCALE);
  const body = new THREE.Mesh(bodyGeo, material);
  body.castShadow = true;
  group.add(body);
  const mkLeg = (x: number) => {
    const pivot = new THREE.Object3D();
    pivot.position.set(x, 0.78, 0);
    const leg = new THREE.Mesh(legGeometry!, material);
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    return pivot;
  };
  const legL = mkLeg(-0.1);
  const legR = mkLeg(0.1);
  return { group, body, legL, legR };
}

export const WALKER_SCALE = 1.35;
/** Mano que sujeta la correa, en coordenadas locales del paseador (antes de escalar). */
export const WALKER_HAND = new THREE.Vector3(0.27, 0.95, 0.34);

let cacheRefs = 0;

/** Cada escena viva retiene las cachés de personajes; se liberan al soltar la última. */
export function retainCharacterCaches(): void {
  cacheRefs++;
}

export function releaseCharacterCaches(): void {
  cacheRefs = Math.max(0, cacheRefs - 1);
  if (cacheRefs === 0) disposeCharacterCaches();
}

export function disposeCharacterCaches(): void {
  for (const g of geometryCache.values()) g.dispose();
  for (const g of walkerBodyCache.values()) g.dispose();
  for (const g of legGeometryByPants.values()) g.dispose();
  geometryCache.clear();
  walkerBodyCache.clear();
  legGeometryByPants.clear();
}

export { DOG_COATS };
