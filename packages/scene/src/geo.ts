import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
/** Orden YXZ: inclinación local primero y orientación (yaw) al final. */
const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpColor = new THREE.Color();

export interface PartTransform {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

export function matrixFrom(t: PartTransform): THREE.Matrix4 {
  tmpPos.set(t.x ?? 0, t.y ?? 0, t.z ?? 0);
  tmpEuler.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0, 'YXZ');
  tmpQuat.setFromEuler(tmpEuler);
  tmpScale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
  return tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
}

/**
 * Acumula primitivas con color por vértice y las fusiona en UNA geometría (una draw call).
 * Todas las piezas estáticas de un edificio/personaje se combinan así.
 */
export class GeoBuilder {
  private parts: THREE.BufferGeometry[] = [];

  add(
    geo: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    t: PartTransform | THREE.Matrix4 = {},
  ): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    g.applyMatrix4(t instanceof THREE.Matrix4 ? t : matrixFrom(t));
    g.computeVertexNormals(); // no indexada → normales planas (facetado low-poly)
    const count = g.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    tmpColor.set(color);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }

  /** Caja centrada en (x, y, z). */
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, t: PartTransform = {}): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, t);
  }

  /** Caja apoyada en el suelo: `y` es la base. */
  block(w: number, h: number, d: number, color: THREE.ColorRepresentation, t: PartTransform = {}): this {
    return this.box(w, h, d, color, { ...t, y: (t.y ?? 0) + h / 2 });
  }

  cylinder(
    rTop: number,
    rBottom: number,
    h: number,
    segments: number,
    color: THREE.ColorRepresentation,
    t: PartTransform = {},
    openEnded = false,
  ): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, segments, 1, openEnded), color, t);
  }

  get isEmpty(): boolean {
    return this.parts.length === 0;
  }

  build(): THREE.BufferGeometry {
    if (this.parts.length === 0) return new THREE.BufferGeometry();
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    if (!merged) throw new Error('No se pudo fusionar la geometría');
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }
}

/** Cinta plana (camino) a lo largo de una polilínea suavizada. */
export function ribbonGeometry(
  points: THREE.Vector3[],
  width: number,
  y: number,
  closed = false,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal', 0.5);
  const samples = Math.max(8, Math.round(curve.getLength() / 0.8));
  const pts = curve.getSpacedPoints(samples);
  const positions: number[] = [];
  const half = width / 2;
  const left: THREE.Vector3[] = [];
  const right: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    const dir = new THREE.Vector3().subVectors(next, prev).setY(0).normalize();
    const n = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(half);
    left.push(new THREE.Vector3(p.x + n.x, y, p.z + n.z));
    right.push(new THREE.Vector3(p.x - n.x, y, p.z - n.z));
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = left[i]!;
    const b = right[i]!;
    const c = left[i + 1]!;
    const d = right[i + 1]!;
    positions.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    positions.push(b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  // Normales hacia arriba (por si el orden de vértices invierte alguna cara).
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

/** Disco irregular (estanque, plazas) con N lados. */
export function irregularDisc(
  radius: number,
  sides: number,
  jitter: number,
  seed: () => number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const r = radius * (1 - jitter / 2 + seed() * jitter);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  return g;
}
