import * as THREE from 'three';
import { slotKey } from '../demo-manifest.js';
import { GeoBuilder } from '../geo.js';
import type { SceneMaterials } from '../materials.js';
import { PALETTE } from '../palette.js';
import { textTexture } from '../text-texture.js';
import type { KennelBlockDef } from '../types.js';
import { facingYaw } from './environment.js';

export const SLOT_W = 2.4;
export const SLOT_D = 3.2;
export const SLOT_H = 2.6;
const BASE = 0.25;

export type SlotVisualStatus = 'normal' | 'free' | 'attention' | 'pending' | 'selected' | 'demo';

export interface KennelSlot {
  sceneKey: string;
  blockId: string;
  index: number;
  /** Hueco de un bloque de ampliación (oculto mientras el bloque no se usa). */
  reserve: boolean;
  /** Location real asociada (si existe). */
  locationId: string | null;
  code: string | null;
  pick: THREE.Mesh;
  floor: THREE.Mesh;
  frame: THREE.Mesh;
  plate: THREE.Mesh;
  /** Posición (mundo) del ancla para etiquetas, sobre la puerta. */
  anchor: THREE.Vector3;
  /** Posiciones (mundo) de hasta 3 perros sentados, mirando al frente. */
  dogSpots: THREE.Vector3[];
  /** Orientación (yaw) del frente. */
  yaw: number;
  /** Centro (mundo) de la puerta, para enfocar la cámara. */
  center: THREE.Vector3;
}

export interface KennelBlocks {
  group: THREE.Group;
  slots: Map<string, KennelSlot>;
  setPlate(slot: KennelSlot, text: string, demo: boolean): void;
  setStatus(slot: KennelSlot, status: SlotVisualStatus, mats: SceneMaterials): void;
  /** Muestra u oculta un bloque completo (y desactiva la selección de sus huecos). */
  setBlockVisible(blockId: string, visible: boolean): void;
  isBlockVisible(blockId: string): boolean;
  dispose(): void;
}

const STATUS_COLOR: Record<Exclude<SlotVisualStatus, 'normal' | 'demo'>, number> = {
  free: 0x4ade80,
  attention: 0xef4444,
  pending: 0xf59e0b,
  selected: 0x818cf8,
};

export function buildKennels(blocks: KennelBlockDef[], mats: SceneMaterials): KennelBlocks {
  const group = new THREE.Group();
  group.name = 'kennels';
  const slots = new Map<string, KennelSlot>();
  const blockGroups = new Map<string, THREE.Group>();
  const plateGeo = new THREE.PlaneGeometry(0.9, 0.42);
  const floorGeo = new THREE.PlaneGeometry(SLOT_W - 0.45, SLOT_D - 0.45);
  floorGeo.rotateX(-Math.PI / 2);
  const frameGeo = buildFrameGeometry();
  const pickGeo = new THREE.BoxGeometry(SLOT_W - 0.1, SLOT_H, SLOT_D);
  const plateMaterials: THREE.MeshBasicMaterial[] = [];

  for (const block of blocks) {
    const g = new THREE.Group();
    g.name = `kennel-${block.id}`;
    const yaw = facingYaw(block.facing);
    g.position.set(block.origin[0], 0, block.origin[1]);
    g.rotation.y = yaw;
    group.add(g);
    blockGroups.set(block.id, g);
    const reserve = !!block.reserve;
    const n = block.slots;
    const L = n * SLOT_W;
    const b = new GeoBuilder();
    const glow = new GeoBuilder();

    b.block(L + 0.6, BASE, SLOT_D + 0.3, PALETTE.concrete, { x: L / 2, z: -SLOT_D / 2 });
    b.box(L + 1.2, 0.06, 3.2, PALETTE.plaza, { x: L / 2, y: 0.03, z: 1.6 });
    b.block(L + 0.3, SLOT_H, 0.3, PALETTE.wallWarm, { x: L / 2, y: BASE, z: -SLOT_D + 0.15 });
    for (let i = 0; i <= n; i++) {
      const x = i * SLOT_W;
      b.block(0.26, SLOT_H, SLOT_D, PALETTE.stone, { x, y: BASE, z: -SLOT_D / 2 });
      b.block(0.38, SLOT_H + 0.06, 0.34, PALETTE.concreteDark, { x, y: BASE, z: 0 });
      glow.box(0.16, 0.26, 0.1, PALETTE.lampGlow, { x, y: BASE + SLOT_H * 0.72, z: 0.2 });
    }
    // Cubierta, fascia, placas solares y climatización.
    const roofY = BASE + SLOT_H + 0.17;
    b.box(L + 0.9, 0.34, SLOT_D + 0.7, PALETTE.roof, { x: L / 2, y: roofY, z: -SLOT_D / 2 - 0.05 });
    b.box(L + 0.94, 0.22, 0.1, PALETTE.roofEdge, { x: L / 2, y: roofY - 0.02, z: 0.32 });
    const roofTop = roofY + 0.17;
    for (let i = 0; i + 1 < n; i += 2) {
      const cx = (i + 1) * SLOT_W;
      b.box(SLOT_W * 2 - 0.5, 0.08, SLOT_D * 0.62, PALETTE.solar, {
        x: cx,
        y: roofTop + 0.18,
        z: -SLOT_D / 2 + 0.2,
        rx: 0.16,
      });
      for (const k of [-1, 0, 1]) {
        b.box(0.04, 0.09, SLOT_D * 0.6, PALETTE.solarFrame, {
          x: cx + k * (SLOT_W * 0.55),
          y: roofTop + 0.2,
          z: -SLOT_D / 2 + 0.2,
          rx: 0.16,
        });
      }
      b.block(0.12, 0.2, 0.12, PALETTE.metal, { x: cx, y: roofTop, z: -SLOT_D / 2 - 0.6 });
    }
    b.block(1.3, 0.75, 1.0, 0xd5d9de, { x: 0.9, y: roofTop, z: -SLOT_D + 0.8 });
    for (let k = 0; k < 4; k++)
      b.box(1.0, 0.04, 0.02, 0x8b939c, { x: 0.9, y: roofTop + 0.18 + k * 0.14, z: -SLOT_D + 1.31 });

    for (let i = 0; i < n; i++) {
      const cx = (i + 0.5) * SLOT_W;
      b.box(SLOT_W - 0.3, 0.02, SLOT_D - 0.3, 0xb9b2a6, { x: cx, y: BASE + 0.01, z: -SLOT_D / 2 });
      b.box(SLOT_W - 0.3, SLOT_H - 0.2, 0.05, 0xe7dccb, {
        x: cx,
        y: BASE + (SLOT_H - 0.2) / 2,
        z: -SLOT_D + 0.33,
      });
      // Rejas de la puerta.
      const gw = SLOT_W - 0.4;
      b.box(gw, 0.08, 0.08, PALETTE.metal, { x: cx, y: BASE + SLOT_H - 0.18, z: 0.02 });
      b.box(gw, 0.08, 0.08, PALETTE.metal, { x: cx, y: BASE + 0.15, z: 0.02 });
      const bars = 7;
      for (let k = 0; k < bars; k++) {
        const bx = cx - gw / 2 + (gw / (bars - 1)) * k;
        b.box(0.045, SLOT_H - 0.3, 0.045, PALETTE.metal, {
          x: bx,
          y: BASE + (SLOT_H - 0.3) / 2 + 0.12,
          z: 0.02,
        });
      }
      b.box(gw * 0.9, 0.12, 0.3, 0x6b7280, { x: cx, y: BASE - 0.15, z: 0.55 }); // rejilla de desagüe
      glow.box(0.7, 0.05, 0.2, 0xfff3d6, { x: cx, y: BASE + SLOT_H - 0.12, z: -0.5 });

      const key = slotKey(block.id, i);
      const floor = new THREE.Mesh(floorGeo, mats.state(0x4ade80, 0.5));
      floor.position.set(cx, BASE + 0.04, -SLOT_D / 2);
      floor.visible = false;
      floor.renderOrder = 2;
      const frame = new THREE.Mesh(frameGeo, mats.state(0xef4444, 0.9));
      frame.position.set(cx, BASE, 0.08);
      frame.visible = false;
      const plateMat = new THREE.MeshBasicMaterial({ toneMapped: false });
      plateMaterials.push(plateMat);
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.position.set(cx, BASE + SLOT_H + 0.12, 0.39);
      const pick = new THREE.Mesh(pickGeo, mats.hidden);
      pick.position.set(cx, BASE + SLOT_H / 2, -SLOT_D / 2);
      g.add(floor, frame, plate, pick);
      g.updateMatrixWorld(true);
      const toWorld = (x: number, y: number, z: number) => g.localToWorld(new THREE.Vector3(x, y, z));
      const slot: KennelSlot = {
        sceneKey: key,
        blockId: block.id,
        index: i,
        reserve,
        locationId: null,
        code: null,
        pick,
        floor,
        frame,
        plate,
        anchor: toWorld(cx, BASE + SLOT_H + 0.6, 0.3),
        dogSpots: [
          toWorld(cx, BASE, -0.62),
          toWorld(cx - 0.66, BASE, -1.05),
          toWorld(cx + 0.66, BASE, -1.05),
        ],
        yaw,
        center: toWorld(cx, BASE + 1, 0.5),
      };
      pick.userData = { pickKind: 'location', sceneKey: key };
      slots.set(key, slot);
    }
    const mesh = new THREE.Mesh(b.build(), mats.vertex);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    g.add(new THREE.Mesh(glow.build(), mats.glow));
    g.visible = !reserve;
  }

  const setBlockVisible = (blockId: string, visible: boolean) => {
    const g = blockGroups.get(blockId);
    if (!g) return;
    g.visible = visible;
    // El raycast solo mira la visibilidad propia del objeto, no la de sus padres.
    for (const s of slots.values()) if (s.blockId === blockId) s.pick.visible = visible;
  };
  for (const block of blocks) if (block.reserve) setBlockVisible(block.id, false);

  const plateCache = new Map<string, THREE.CanvasTexture>();
  return {
    group,
    slots,
    setPlate(slot, text, demo) {
      const key = `${text}:${demo}`;
      let tex = plateCache.get(key);
      if (!tex) {
        tex = textTexture(text, {
          width: 192,
          height: 96,
          background: demo ? '#9aa3ad' : '#f8f7f2',
          color: demo ? '#e5e7eb' : '#111827',
          radius: 10,
          border: demo ? null : '#1f2937',
          font: `800 ${text.length > 3 ? 46 : 58}px Inter, "Segoe UI", Arial, sans-serif`,
        });
        plateCache.set(key, tex);
      }
      const mat = slot.plate.material as THREE.MeshBasicMaterial;
      mat.map = tex;
      mat.needsUpdate = true;
    },
    setStatus(slot, status, m) {
      if (status === 'normal' || status === 'demo') {
        slot.floor.visible = false;
        slot.frame.visible = false;
        return;
      }
      const color = STATUS_COLOR[status];
      slot.floor.material = m.state(color, status === 'free' ? 0.35 : 0.5);
      slot.frame.material = m.state(color, 0.95);
      slot.floor.visible = true;
      slot.frame.visible = status !== 'free';
    },
    setBlockVisible,
    isBlockVisible(blockId) {
      return blockGroups.get(blockId)?.visible ?? false;
    },
    dispose() {
      plateGeo.dispose();
      floorGeo.dispose();
      frameGeo.dispose();
      pickGeo.dispose();
      for (const t of plateCache.values()) t.dispose();
      for (const m of plateMaterials) m.dispose();
    },
  };
}

/** Marco luminoso alrededor de la puerta del box (alerta / pendiente / selección). */
function buildFrameGeometry(): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const w = SLOT_W - 0.3;
  const h = SLOT_H - 0.05;
  const t = 0.09;
  b.box(w, t, t, 0xffffff, { y: h });
  b.box(w, t, t, 0xffffff, { y: 0.05 });
  b.box(t, h, t, 0xffffff, { x: -w / 2, y: h / 2 });
  b.box(t, h, t, 0xffffff, { x: w / 2, y: h / 2 });
  const g = b.build();
  g.deleteAttribute('color');
  return g;
}
