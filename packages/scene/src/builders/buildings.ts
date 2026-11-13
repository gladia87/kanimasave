import * as THREE from 'three';
import { GeoBuilder } from '../geo.js';
import type { SceneMaterials } from '../materials.js';
import { PALETTE } from '../palette.js';
import { textTexture } from '../text-texture.js';
import type { BuildingDef } from '../types.js';
import { facingYaw } from './environment.js';
import { SCENE_STRINGS_ES, type SceneStrings } from '../strings.js';

export interface BuiltBuilding {
  def: BuildingDef;
  group: THREE.Group;
  pick: THREE.Mesh;
  anchor: THREE.Vector3;
  center: THREE.Vector3;
  textures: THREE.Texture[];
}

export function buildBuildings(
  defs: BuildingDef[],
  mats: SceneMaterials,
  strings: Pick<SceneStrings, 'signVet' | 'signDining' | 'signCenter'> = SCENE_STRINGS_ES,
): BuiltBuilding[] {
  return defs.map((def) => {
    const g = new THREE.Group();
    g.name = `building-${def.id}`;
    g.position.set(def.center[0], 0, def.center[1]);
    g.rotation.y = facingYaw(def.facing);
    const textures: THREE.Texture[] = [];
    let height = 4;
    if (def.kind === 'VET') height = buildVet(g, def, mats, textures, strings.signVet);
    else if (def.kind === 'DINING') height = buildDining(g, def, mats, textures, strings.signDining);
    else height = buildEntrance(g, def, mats, textures, strings.signCenter);
    const pick = new THREE.Mesh(
      new THREE.BoxGeometry(def.width, height, Math.max(def.depth, 1.5)),
      mats.hidden,
    );
    pick.position.y = height / 2;
    pick.userData = {
      pickKind: 'building',
      buildingId: def.id,
      sceneKey: def.sceneKey,
      buildingKind: def.kind,
    };
    g.add(pick);
    g.updateMatrixWorld(true);
    return {
      def,
      group: g,
      pick,
      anchor: g.localToWorld(new THREE.Vector3(0, height + 1.4, def.depth / 2)),
      center: g.localToWorld(new THREE.Vector3(0, 1, def.depth / 2)),
      textures,
    };
  });
}

function signPlane(
  g: THREE.Group,
  tex: THREE.Texture,
  w: number,
  h: number,
  pos: [number, number, number],
  textures: THREE.Texture[],
  mats: SceneMaterials,
) {
  textures.push(tex);
  const mat = mats.track(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(...pos);
  g.add(m);
  return m;
}

function roofDetails(b: GeoBuilder, w: number, d: number, y: number, panels: number) {
  b.box(w + 0.5, 0.35, d + 0.5, PALETTE.roof, { y: y + 0.17 });
  // Pretil
  b.box(w + 0.5, 0.35, 0.2, PALETTE.roofEdge, { y: y + 0.5, z: d / 2 + 0.15 });
  b.box(w + 0.5, 0.35, 0.2, PALETTE.roofEdge, { y: y + 0.5, z: -d / 2 - 0.15 });
  b.box(0.2, 0.35, d + 0.5, PALETTE.roofEdge, { x: w / 2 + 0.15, y: y + 0.5 });
  b.box(0.2, 0.35, d + 0.5, PALETTE.roofEdge, { x: -w / 2 - 0.15, y: y + 0.5 });
  const pw = (w - 2) / panels;
  for (let i = 0; i < panels; i++) {
    const x = -w / 2 + 1 + pw * (i + 0.5);
    b.box(pw - 0.3, 0.08, d * 0.45, PALETTE.solar, { x, y: y + 0.65, z: -d * 0.18, rx: 0.2 });
    b.box(0.04, 0.09, d * 0.44, PALETTE.solarFrame, { x, y: y + 0.67, z: -d * 0.18, rx: 0.2 });
  }
  b.block(1.5, 0.8, 1.1, 0xd5d9de, { x: w / 2 - 1.4, y: y + 0.35, z: d / 2 - 1.3 });
  for (let k = 0; k < 4; k++)
    b.box(1.2, 0.04, 0.02, 0x8b939c, { x: w / 2 - 1.4, y: y + 0.55 + k * 0.14, z: d / 2 - 0.74 });
}

function buildVet(
  g: THREE.Group,
  def: BuildingDef,
  mats: SceneMaterials,
  textures: THREE.Texture[],
  sign: string,
): number {
  const { width: w, depth: d } = def;
  const h = 4.4;
  const b = new GeoBuilder();
  const glow = new GeoBuilder();
  b.block(w + 0.8, 0.3, d + 0.8, PALETTE.concrete);
  b.block(w, h, d, PALETTE.wallLight, { y: 0.3 });
  b.block(w + 0.02, 0.5, d + 0.02, 0xcfc8bd, { y: 0.3 });
  roofDetails(b, w, d, h + 0.3, 3);
  // Marco de cristaleras frontales
  const gx = -w * 0.12;
  const gw = w * 0.56;
  b.box(gw + 0.25, 2.9, 0.18, PALETTE.metal, { x: gx, y: 2.05, z: d / 2 });
  for (let k = 1; k < 5; k++)
    b.box(0.08, 2.7, 0.24, PALETTE.metal, { x: gx - gw / 2 + (gw / 5) * k, y: 2.05, z: d / 2 + 0.03 });
  // Puerta
  b.box(2.3, 3.0, 0.2, PALETTE.metal, { x: w * 0.3, y: 1.8, z: d / 2 });
  // Rótulo
  b.box(w * 0.82, 1.15, 0.45, PALETTE.teal, { y: h + 0.05, z: d / 2 + 0.25 });
  // Cruz verde lateral (+x)
  b.box(0.2, 1.5, 0.5, PALETTE.green, { x: w / 2 + 0.1, y: 3.0, z: d * 0.2 });
  b.box(0.2, 0.5, 1.5, PALETTE.green, { x: w / 2 + 0.1, y: 3.0, z: d * 0.2 });
  // Ventanas laterales
  b.box(0.12, 1.6, 3.2, PALETTE.metal, { x: w / 2 + 0.02, y: 2.0, z: -d * 0.2 });
  // Jardineras
  for (const x of [-w / 2 + 0.9, w * 0.3 - 2]) {
    b.block(1.2, 0.6, 1.2, PALETTE.concreteDark, { x, z: d / 2 + 1.3 });
    b.add(new THREE.IcosahedronGeometry(0.7, 0), PALETTE.bush[1]!, { x, y: 1.15, z: d / 2 + 1.3 });
  }
  glow.box(0.5, 0.25, 0.15, PALETTE.lampGlow, { x: w * 0.3 - 1.6, y: 3.35, z: d / 2 + 0.15 });
  glow.box(0.5, 0.25, 0.15, PALETTE.lampGlow, { x: w * 0.3 + 1.6, y: 3.35, z: d / 2 + 0.15 });
  const mesh = new THREE.Mesh(b.build(), mats.vertex);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh, new THREE.Mesh(glow.build(), mats.glow));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(gw, 2.6, 0.12), mats.glass);
  glass.position.set(gx, 2.05, d / 2 + 0.02);
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.75, 0.14), mats.glass);
  door.position.set(w * 0.3, 1.7, d / 2 + 0.03);
  const side = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 3.0), mats.glass);
  side.position.set(w / 2 + 0.05, 2.0, -d * 0.2);
  g.add(glass, door, side);
  signPlane(
    g,
    textTexture(sign, {
      width: 1024,
      height: 128,
      color: '#ffffff',
      icon: 'cross',
      iconColor: '#22c55e',
      font: '800 78px Inter, "Segoe UI", Arial, sans-serif',
    }),
    w * 0.8,
    1.0,
    [0, h + 0.05, d / 2 + 0.48],
    textures,
    mats,
  );
  return h + 1;
}

function buildDining(
  g: THREE.Group,
  def: BuildingDef,
  mats: SceneMaterials,
  textures: THREE.Texture[],
  sign: string,
): number {
  const { width: w, depth: d } = def;
  const h = 4.0;
  const b = new GeoBuilder();
  b.block(w + 0.8, 0.3, d + 0.8, PALETTE.concrete);
  b.block(w, h, d, PALETTE.wallSlate, { y: 0.3 });
  roofDetails(b, w, d, h + 0.3, 2);
  // Marcos de ventanales
  b.box(w * 0.78, 2.7, 0.16, PALETTE.metal, { x: -w * 0.05, y: 1.95, z: d / 2 });
  b.box(0.16, 2.2, d * 0.6, PALETTE.metal, { x: w / 2, y: 1.85 });
  // Rótulo
  b.box(w * 0.75, 1.05, 0.4, 0x3b2f2a, { x: -w * 0.05, y: h + 0.0, z: d / 2 + 0.22 });
  // Toldo vela con mástiles
  b.block(0.12, 3.2, 0.12, PALETTE.metal, { x: -w / 2 + 0.8, z: d / 2 + 3.6 });
  b.block(0.12, 2.7, 0.12, PALETTE.metal, { x: w / 2 - 3.2, z: d / 2 + 4.4 });
  const sail = new THREE.BufferGeometry();
  sail.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [-w / 2 + 0.8, 3.2, d / 2 + 3.6, w / 2 - 3.2, 2.7, d / 2 + 4.4, -1.2, 3.7, d / 2 + 0.3],
      3,
    ),
  );
  b.add(sail, 0xf1e9d8);
  const mesh = new THREE.Mesh(b.build(), mats.vertex);
  mesh.material = mats.track(
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, 2.5, 0.12), mats.glassWarm);
  win.position.set(-w * 0.05, 1.95, d / 2 + 0.03);
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, d * 0.56), mats.glassWarm);
  sideWin.position.set(w / 2 + 0.04, 1.85, 0);
  g.add(win, sideWin);
  // Mullions sobre el cristal
  const mull = new GeoBuilder();
  for (let k = 1; k < 4; k++)
    mull.box(0.08, 2.5, 0.2, PALETTE.metal, {
      x: -w * 0.05 - (w * 0.74) / 2 + ((w * 0.74) / 4) * k,
      y: 1.95,
      z: d / 2 + 0.05,
    });
  g.add(new THREE.Mesh(mull.build(), mats.vertex));
  signPlane(
    g,
    textTexture(sign, {
      width: 768,
      height: 128,
      color: '#ffffff',
      icon: 'fork',
      iconColor: '#ffffff',
      font: '800 80px Inter, "Segoe UI", Arial, sans-serif',
    }),
    w * 0.72,
    0.95,
    [-w * 0.05, h, d / 2 + 0.43],
    textures,
    mats,
  );
  return h + 1;
}

function buildEntrance(
  g: THREE.Group,
  def: BuildingDef,
  mats: SceneMaterials,
  textures: THREE.Texture[],
  sign: string,
): number {
  const w = def.width;
  const b = new GeoBuilder();
  const glow = new GeoBuilder();
  for (const x of [-w / 2, w / 2]) {
    b.block(1.5, 0.4, 1.5, PALETTE.concreteDark, { x });
    b.block(1.3, 2.9, 1.3, PALETTE.stone, { x, y: 0.4 });
    b.block(1.5, 0.2, 1.5, PALETTE.concreteDark, { x, y: 3.3 });
    glow.block(0.5, 0.6, 0.5, PALETTE.lampGlow, { x, y: 3.5 });
    b.block(0.6, 0.12, 0.6, PALETTE.metal, { x, y: 4.1 });
  }
  const gw = w - 1.3;
  for (const side of [-1, 1]) {
    const cx = (side * gw) / 4;
    b.box(gw / 2 - 0.1, 0.1, 0.1, PALETTE.metal, { x: cx, y: 2.6 });
    b.box(gw / 2 - 0.1, 0.1, 0.1, PALETTE.metal, { x: cx, y: 0.3 });
    for (let k = 0; k < 8; k++) {
      b.box(0.06, 2.3, 0.06, PALETTE.metal, { x: cx - gw / 4 + 0.2 + k * ((gw / 2 - 0.4) / 7), y: 1.45 });
    }
  }
  // Rótulo de bienvenida a la izquierda
  b.block(5.6, 0.6, 1.2, PALETTE.concreteDark, { x: -w / 2 - 4.5, z: 0.8 });
  b.box(5.2, 1.6, 0.35, 0x6b4a2f, { x: -w / 2 - 4.5, y: 1.45, z: 0.8 });
  const mesh = new THREE.Mesh(b.build(), mats.vertex);
  mesh.castShadow = true;
  g.add(mesh, new THREE.Mesh(glow.build(), mats.glow));
  signPlane(
    g,
    textTexture(sign, {
      width: 768,
      height: 96,
      color: '#fdf6e3',
      font: '700 62px Inter, "Segoe UI", Arial, sans-serif',
    }),
    4.6,
    0.55,
    [-w / 2 - 4.5, 1.85, 0.99],
    textures,
    mats,
  );
  signPlane(
    g,
    textTexture('KANIMASAVE', {
      width: 768,
      height: 128,
      color: '#ffffff',
      icon: 'paw',
      iconColor: '#ffffff',
      font: '800 78px Inter, "Segoe UI", Arial, sans-serif',
    }),
    4.6,
    0.78,
    [-w / 2 - 4.5, 1.2, 0.99],
    textures,
    mats,
  );
  signPlane(
    g,
    textTexture('', {
      width: 128,
      height: 128,
      background: '#1f2937',
      radius: 64,
      icon: 'paw',
      iconColor: '#f8fafc',
    }),
    1.0,
    1.0,
    [0, 1.6, 0.08],
    textures,
    mats,
  );
  return 4.2;
}
