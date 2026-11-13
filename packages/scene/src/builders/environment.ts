import * as THREE from 'three';
import { GeoBuilder, irregularDisc, ribbonGeometry } from '../geo.js';
import type { SceneMaterials } from '../materials.js';
import { PALETTE, rng } from '../palette.js';
import type { DecorDef, SceneManifest, XZ } from '../types.js';

const v3 = (p: XZ, y = 0) => new THREE.Vector3(p[0], y, p[1]);

export interface EnvironmentResult {
  group: THREE.Group;
  /** Curvas de las rutas ILUSTRATIVAS de paseo, por id. */
  routes: Map<string, THREE.CatmullRomCurve3>;
}

export function buildEnvironment(
  m: SceneManifest,
  mats: SceneMaterials,
  quality: 'high' | 'low',
): EnvironmentResult {
  const group = new THREE.Group();
  group.name = 'environment';
  const rand = rng(m.trees.seed);

  group.add(buildGround(m, mats, rand));

  // Caminos (cintas planas fusionadas).
  const pathBuilder = new GeoBuilder();
  const pathSamples: THREE.Vector3[] = [];
  for (const p of m.paths) {
    const pts = p.points.map((q) => v3(q));
    pathBuilder.add(ribbonGeometry(pts, p.width + 0.35, 0.025, p.closed), PALETTE.pathEdge);
    pathBuilder.add(ribbonGeometry(pts, p.width, 0.04, p.closed), PALETTE.path);
    const curve = new THREE.CatmullRomCurve3(pts, !!p.closed, 'centripetal', 0.5);
    pathSamples.push(...curve.getSpacedPoints(Math.round(curve.getLength() / 1.5)));
  }
  const paths = new THREE.Mesh(pathBuilder.build(), mats.vertex);
  paths.receiveShadow = true;
  paths.name = 'paths';
  group.add(paths);

  const routes = new Map<string, THREE.CatmullRomCurve3>();
  for (const r of m.walkRoutes) {
    routes.set(
      r.id,
      new THREE.CatmullRomCurve3(
        r.points.map((q) => v3(q)),
        true,
        'centripetal',
        0.5,
      ),
    );
  }

  if (m.pond) group.add(buildPond(m.pond.center, m.pond.radius, mats, rand));

  const fence = new GeoBuilder();
  for (const f of m.fences) addFence(fence, f.points);
  const fenceMesh = new THREE.Mesh(fence.build(), mats.vertex);
  fenceMesh.castShadow = quality === 'high';
  fenceMesh.receiveShadow = true;
  group.add(fenceMesh);

  const decor = new GeoBuilder();
  const glow = new GeoBuilder();
  for (const d of m.decor) addDecor(decor, glow, d, mats);
  const decorMesh = new THREE.Mesh(decor.build(), mats.vertex);
  decorMesh.castShadow = true;
  decorMesh.receiveShadow = true;
  group.add(decorMesh);
  if (!glow.isEmpty) group.add(new THREE.Mesh(glow.build(), mats.glow));

  group.add(buildTrees(m, mats, rand, pathSamples, quality));
  return { group, routes };
}

function buildGround(m: SceneManifest, mats: SceneMaterials, rand: () => number): THREE.Object3D {
  const { minX, maxX, minZ, maxZ } = m.bounds;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const g = new THREE.PlaneGeometry(w, d, Math.round(w / 3), Math.round(d / 3)).toNonIndexed();
  g.rotateX(-Math.PI / 2);
  g.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let tri = 0; tri < count / 3; tri++) {
    c.set(PALETTE.grass[Math.floor(rand() * PALETTE.grass.length)]!);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (tri * 3 + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  const ground = new THREE.Mesh(g, mats.vertex);
  ground.receiveShadow = true;
  ground.name = 'ground';

  // Zócalo de tierra (aspecto de diorama).
  const skirt = new GeoBuilder();
  skirt.box(w, 1.6, d, PALETTE.soil, { x: (minX + maxX) / 2, y: -0.82, z: (minZ + maxZ) / 2 });
  skirt.box(w + 0.01, 0.5, d + 0.01, PALETTE.soilDark, {
    x: (minX + maxX) / 2,
    y: -1.4,
    z: (minZ + maxZ) / 2,
  });
  const skirtMesh = new THREE.Mesh(skirt.build(), mats.vertex);
  const out = new THREE.Group();
  out.add(ground, skirtMesh);
  return out;
}

function buildPond(center: XZ, radius: number, mats: SceneMaterials, rand: () => number): THREE.Object3D {
  const out = new THREE.Group();
  const rim = new GeoBuilder();
  rim.add(irregularDisc(radius + 0.7, 11, 0.15, rand), PALETTE.pathEdge, {
    x: center[0],
    y: 0.03,
    z: center[1],
  });
  out.add(new THREE.Mesh(rim.build(), mats.vertex));
  const water = new THREE.Mesh(irregularDisc(radius, 11, 0.15, rand), mats.water);
  water.position.set(center[0], 0.07, center[1]);
  water.receiveShadow = true;
  out.add(water);
  const deco = new GeoBuilder();
  const rocks = 14;
  for (let i = 0; i < rocks; i++) {
    const a = (i / rocks) * Math.PI * 2 + rand() * 0.2;
    const r = radius + 0.4 + rand() * 0.4;
    const s = 0.55 + rand() * 0.6;
    deco.add(new THREE.DodecahedronGeometry(s, 0), PALETTE.rock[i % PALETTE.rock.length]!, {
      x: center[0] + Math.cos(a) * r,
      y: s * 0.35,
      z: center[1] + Math.sin(a) * r,
      ry: rand() * 3,
      sy: 0.7,
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * radius * 0.6;
    deco.cylinder(0.45, 0.45, 0.03, 7, PALETTE.lilypad, {
      x: center[0] + Math.cos(a) * r,
      y: 0.1,
      z: center[1] + Math.sin(a) * r,
    });
  }
  const decoMesh = new THREE.Mesh(deco.build(), mats.vertex);
  decoMesh.castShadow = true;
  out.add(decoMesh);
  return out;
}

function addFence(b: GeoBuilder, points: XZ[]): void {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const c = points[i + 1]!;
    const dx = c[0] - a[0];
    const dz = c[1] - a[1];
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const posts = Math.max(1, Math.round(len / 2.2));
    for (let k = 0; k <= posts; k++) {
      const t = k / posts;
      b.block(0.16, 1.0, 0.16, PALETTE.woodDark, { x: a[0] + dx * t, z: a[1] + dz * t });
    }
    const mx = (a[0] + c[0]) / 2;
    const mz = (a[1] + c[1]) / 2;
    b.box(0.08, 0.12, len, PALETTE.wood, { x: mx, y: 0.45, z: mz, ry: yaw });
    b.box(0.08, 0.12, len, PALETTE.wood, { x: mx, y: 0.8, z: mz, ry: yaw });
  }
}

function addDecor(b: GeoBuilder, glow: GeoBuilder, d: DecorDef, _mats: SceneMaterials): void {
  const [x, z] = d.at;
  const ry = d.rotation ?? 0;
  const s = d.scale ?? 1;
  const local = (lx: number, lz: number) => {
    const c = Math.cos(ry);
    const sn = Math.sin(ry);
    return { x: x + lx * c + lz * sn, z: z - lx * sn + lz * c };
  };
  switch (d.kind) {
    case 'bench': {
      for (const lx of [-0.75, 0.75]) b.block(0.1, 0.45, 0.5, PALETTE.metal, { ...local(lx, 0), ry });
      for (const lz of [-0.18, 0, 0.18])
        b.box(1.8, 0.07, 0.16, PALETTE.wood, { ...local(0, lz), y: 0.48, ry });
      b.box(1.8, 0.4, 0.07, PALETTE.wood, { ...local(0, -0.3), y: 0.75, ry, rx: -0.15 });
      break;
    }
    case 'lamp': {
      b.block(0.32, 0.25, 0.32, PALETTE.metal, { x, z });
      b.block(0.14, 2.2, 0.14, PALETTE.metal, { x, z });
      b.block(0.34, 0.12, 0.34, PALETTE.metal, { x, y: 2.65, z });
      glow.block(0.26, 0.42, 0.26, PALETTE.lampGlow, { x, y: 2.22, z });
      break;
    }
    case 'aframe': {
      for (const side of [-1, 1]) {
        const th = side * 0.9;
        const cz = side * 0.62;
        b.box(1.4, 0.1, 2.0, PALETTE.agilityBlue, { ...local(0, cz), y: 0.78, ry, rx: th });
        for (const k of [-0.55, 0.0, 0.55]) {
          const lz = cz + k * Math.cos(th);
          const y = 0.78 - k * Math.sin(th) + 0.04;
          b.box(1.42, 0.06, 0.16, PALETTE.agilityCream, { ...local(0, lz), y, ry, rx: th });
        }
      }
      break;
    }
    case 'tunnel': {
      b.cylinder(0.65, 0.65, 3.2, 10, PALETTE.agilityBlue, { x, y: 0.62, z, rz: Math.PI / 2, ry }, true);
      b.cylinder(0.7, 0.7, 0.18, 10, 0xf2c94c, { ...local(1.55, 0), y: 0.62, rz: Math.PI / 2, ry }, true);
      b.cylinder(0.7, 0.7, 0.18, 10, 0xf2c94c, { ...local(-1.55, 0), y: 0.62, rz: Math.PI / 2, ry }, true);
      break;
    }
    case 'hurdle': {
      for (const lx of [-0.8, 0.8]) b.block(0.1, 1.0, 0.1, PALETTE.white, { ...local(lx, 0), ry });
      b.box(1.6, 0.08, 0.08, PALETTE.hurdleRed, { ...local(0, 0), y: 0.55, ry });
      b.box(1.6, 0.08, 0.08, PALETTE.white, { ...local(0, 0), y: 0.85, ry });
      break;
    }
    case 'table': {
      b.block(0.14, 0.72, 0.14, PALETTE.woodDark, { ...local(0, 0), ry });
      b.box(1.6, 0.08, 0.9, PALETTE.wood, { ...local(0, 0), y: 0.76, ry });
      for (const lz of [-0.8, 0.8]) b.box(1.6, 0.07, 0.32, PALETTE.wood, { ...local(0, lz), y: 0.45, ry });
      for (const lz of [-0.8, 0.8]) b.block(0.1, 0.42, 0.1, PALETTE.woodDark, { ...local(0, lz), ry });
      break;
    }
    case 'rock': {
      b.add(new THREE.DodecahedronGeometry(0.7 * s, 0), PALETTE.rock[0]!, {
        x,
        y: 0.35 * s,
        z,
        ry,
        sy: 0.65,
      });
      break;
    }
    case 'bush': {
      b.add(new THREE.IcosahedronGeometry(0.85 * s, 0), PALETTE.bush[0]!, { x, y: 0.6 * s, z, sy: 0.8 });
      b.block(1.4, 0.45, 1.4, PALETTE.concreteDark, { x, z });
      break;
    }
  }
}

function buildTrees(
  m: SceneManifest,
  mats: SceneMaterials,
  rand: () => number,
  pathSamples: THREE.Vector3[],
  quality: 'high' | 'low',
): THREE.Object3D {
  const { minX, maxX, minZ, maxZ } = m.bounds;
  const placed: { x: number; z: number; s: number }[] = [];
  const blocked = (x: number, z: number) => {
    for (const e of m.trees.exclusions) {
      if (x > e.min[0] - 1 && x < e.max[0] + 1 && z > e.min[1] - 1 && z < e.max[1] + 1) return true;
    }
    for (const p of pathSamples) if ((p.x - x) ** 2 + (p.z - z) ** 2 < 2.6 * 2.6) return true;
    if (m.pond && (m.pond.center[0] - x) ** 2 + (m.pond.center[1] - z) ** 2 < (m.pond.radius + 2) ** 2)
      return true;
    for (const t of placed) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 3.2 * 3.2) return true;
    return false;
  };
  const target = quality === 'low' ? Math.round(m.trees.count * 0.6) : m.trees.count;
  let attempts = 0;
  while (placed.length < target && attempts < target * 60) {
    attempts++;
    // 60 % en el borde (marco verde del diorama), resto disperso.
    let x: number;
    let z: number;
    if (rand() < 0.6) {
      const edge = Math.floor(rand() * 4);
      const along = rand();
      const inset = 1.5 + rand() * 4.5;
      x = edge < 2 ? minX + (maxX - minX) * along : edge === 2 ? minX + inset : maxX - inset;
      z = edge >= 2 ? minZ + (maxZ - minZ) * along : edge === 0 ? minZ + inset : maxZ - inset;
    } else {
      x = minX + 2 + rand() * (maxX - minX - 4);
      z = minZ + 2 + rand() * (maxZ - minZ - 4);
    }
    if (blocked(x, z)) continue;
    placed.push({ x, z, s: 0.8 + rand() * 0.6 });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 1.6, 6);
  trunkGeo.translate(0, 0.8, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, mats.instanced, placed.length);
  const crowns = new THREE.InstancedMesh(crownGeo, mats.instanced, placed.length * 2);
  const mtx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  let ci = 0;
  placed.forEach((t, i) => {
    mtx.compose(new THREE.Vector3(t.x, 0, t.z), q.identity(), new THREE.Vector3(t.s, t.s, t.s));
    trunks.setMatrixAt(i, mtx);
    trunks.setColorAt(i, col.set(PALETTE.trunk));
    const green = PALETTE.foliage[i % PALETTE.foliage.length]!;
    e.set(rand() * 0.6, rand() * 3, rand() * 0.6);
    mtx.compose(
      new THREE.Vector3(t.x, 2.6 * t.s, t.z),
      q.setFromEuler(e),
      new THREE.Vector3(t.s, t.s * 1.05, t.s),
    );
    crowns.setMatrixAt(ci, mtx);
    crowns.setColorAt(ci++, col.set(green));
    // Segunda copa más pequeña para dar volumen facetado.
    const s2 = t.s * (0.55 + rand() * 0.2);
    e.set(rand(), rand() * 3, rand());
    mtx.compose(
      new THREE.Vector3(t.x + (rand() - 0.5) * 0.9, 3.5 * t.s, t.z + (rand() - 0.5) * 0.9),
      q.setFromEuler(e),
      new THREE.Vector3(s2, s2, s2),
    );
    crowns.setMatrixAt(ci, mtx);
    crowns.setColorAt(ci++, col.set(green).offsetHSL(0, 0, 0.04));
  });
  for (const im of [trunks, crowns]) {
    im.castShadow = true;
    im.receiveShadow = false;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
  }
  const out = new THREE.Group();
  out.name = 'trees';
  out.add(trunks, crowns);
  return out;
}

export function facingYaw(f: 'x+' | 'x-' | 'z+' | 'z-'): number {
  switch (f) {
    case 'z+':
      return 0;
    case 'x+':
      return Math.PI / 2;
    case 'z-':
      return Math.PI;
    case 'x-':
      return -Math.PI / 2;
  }
}
