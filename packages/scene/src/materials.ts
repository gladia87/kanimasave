import * as THREE from 'three';
import { PALETTE } from './palette.js';

/** Materiales compartidos (mate, low-poly). Se liberan todos en `dispose()`. */
export class SceneMaterials {
  readonly vertex = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  readonly instanced = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  readonly water = new THREE.MeshLambertMaterial({
    color: PALETTE.water,
    emissive: 0x0b3b52,
    transparent: true,
    opacity: 0.92,
  });
  readonly glass = new THREE.MeshLambertMaterial({
    color: PALETTE.glass,
    emissive: 0x2d6f7a,
    transparent: true,
    opacity: 0.78,
  });
  readonly glassWarm = new THREE.MeshLambertMaterial({ color: PALETTE.glassWarm, emissive: 0x8a5a14 });
  readonly hidden = new THREE.MeshBasicMaterial({ visible: false });
  readonly leash = new THREE.LineBasicMaterial({ color: PALETTE.leash });
  readonly fadedVertex = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  private extra: THREE.Material[] = [];

  /** Material básico de estado (sin iluminación) — se cachea por color/opacidad. */
  private stateCache = new Map<string, THREE.MeshBasicMaterial>();
  state(color: number, opacity = 0.6): THREE.MeshBasicMaterial {
    const key = `${color}:${opacity}`;
    let m = this.stateCache.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      this.stateCache.set(key, m);
    }
    return m;
  }

  track<T extends THREE.Material>(m: T): T {
    this.extra.push(m);
    return m;
  }

  dispose(): void {
    for (const m of [
      this.vertex,
      this.glow,
      this.instanced,
      this.water,
      this.glass,
      this.glassWarm,
      this.hidden,
      this.leash,
      this.fadedVertex,
      ...this.stateCache.values(),
      ...this.extra,
    ]) {
      const map = (m as THREE.MeshBasicMaterial).map;
      if (map) map.dispose();
      m.dispose();
    }
  }
}
