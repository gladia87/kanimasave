import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { dogGeometry, releaseCharacterCaches, retainCharacterCaches } from './builders/characters.js';
import {
  buildInterior,
  collarLocal,
  type BuiltInterior,
  type InteriorKind,
  type InteriorSlot,
} from './builders/interiors.js';
import { LabelLayer, injectSceneStyles, type LabelIcon, type LabelKind, type LabelSpec } from './labels.js';
import { SceneMaterials } from './materials.js';
import { STATE_COLORS, coatFor } from './palette.js';
import { SCENE_STRINGS_ES, type SceneStrings } from './strings.js';
import { isWebGLAvailable } from './webgl.js';

export type { InteriorKind } from './builders/interiors.js';

/** Estado visual de un puesto (anillo de color + etiqueta; nunca solo color). */
export type InteriorSlotStatus = 'ok' | 'pending' | 'special' | 'alert' | 'active';

export interface InteriorOccupant {
  /** VET: 0 = camilla, 1-5 = sala de espera. DINING: 0-5 = comederos 01-06. */
  slot: number;
  dogId: string;
  /** Texto de la etiqueta flotante (ya traducido). */
  label: string;
  tone: Exclude<LabelKind, 'box'>;
  icon?: LabelIcon;
  status: InteriorSlotStatus;
  /** `stand` = comiendo / de pie; `sit` = esperando. */
  pose?: 'sit' | 'stand';
  /** Muestra comida en el cuenco (comedor). */
  food?: boolean;
}

export interface InteriorData {
  occupants: InteriorOccupant[];
  /** Rótulo flotante de la sala (p. ej. «Consulta 1 · En uso»). */
  room?: { text: string; tone: Exclude<LabelKind, 'box'>; icon?: LabelIcon } | null;
}

export type InteriorPick = { kind: 'dog'; id: string } | { kind: 'slot'; index: number };

export type InteriorEventMap = {
  select: InteriorPick | null;
  ready: { ms: number };
  error: { message: string };
};

export interface InteriorOptions {
  kind: InteriorKind;
  strings?: Partial<SceneStrings>;
  quality?: 'auto' | 'high' | 'low';
  reducedMotion?: boolean;
  maxPixelRatio?: number;
}

const POLAR = 0.86; // algo más cenital que el recinto: se ve mejor el interior
const AZIMUTH = Math.PI / 4;
const CAMERA_DISTANCE = 120;

const STATUS_COLOR: Record<InteriorSlotStatus, number> = {
  ok: STATE_COLORS.walk,
  pending: STATE_COLORS.alert,
  special: STATE_COLORS.pending,
  alert: STATE_COLORS.alert,
  active: STATE_COLORS.box,
};

interface SlotVisual {
  slot: InteriorSlot;
  dog: THREE.Mesh | null;
  ring: THREE.Mesh;
  occupant: InteriorOccupant | null;
}

type Listener<K extends keyof InteriorEventMap> = (payload: InteriorEventMap[K]) => void;

/**
 * Interior 3D (consulta veterinaria o comedor) en corte isométrico. Mismo estilo y controles que el
 * recinto, pero acotado a una estancia. Los perros visibles son SIEMPRE datos reales pasados con
 * `setData`; el personal es decorativo y no identifica a nadie.
 */
export class KanimaInteriorScene {
  readonly kind: InteriorKind;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly controls: OrbitControls;
  private readonly mats = new SceneMaterials();
  private readonly labels: LabelLayer;
  private readonly built: BuiltInterior;
  private readonly visuals: SlotVisual[];
  private readonly ringGeometry = new THREE.RingGeometry(0.75, 1.0, 32);
  private readonly selectionRing: THREE.Mesh;
  private readonly leashGeometry = new THREE.BufferGeometry();
  private readonly leashes: THREE.LineSegments;
  private readonly note: HTMLDivElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotion: boolean;
  private readonly quality: 'high' | 'low';
  private readonly cleanup: (() => void)[] = [];
  private readonly listeners = new Map<keyof InteriorEventMap, Set<Listener<keyof InteriorEventMap>>>();
  private readonly timer = new THREE.Timer();
  private strings: SceneStrings;
  private data: InteriorData = { occupants: [] };
  private selectedDogId: string | null = null;
  private width = 1;
  private height = 1;
  private raf = 0;
  private disposed = false;
  private pointerDown: { x: number; y: number } | null = null;
  private tween: { from: THREE.Vector3; to: THREE.Vector3; z0: number; z1: number; t0: number } | null = null;

  constructor(container: HTMLElement, options: InteriorOptions) {
    const t0 = performance.now();
    if (!isWebGLAvailable()) throw new Error('WebGL no disponible');
    injectSceneStyles();
    this.kind = options.kind;
    this.container = container;
    container.classList.add('cnp-scene');
    this.strings = { ...SCENE_STRINGS_ES, ...options.strings };
    this.quality = options.quality === 'low' ? 'low' : options.quality === 'high' ? 'high' : detectQuality();
    this.reducedMotion =
      options.reducedMotion ??
      (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);

    this.renderer = new THREE.WebGLRenderer({ antialias: this.quality === 'high', alpha: true });
    retainCharacterCaches();
    const maxDpr = options.maxPixelRatio ?? (this.quality === 'high' ? 2 : 1.25);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute(
      'aria-label',
      this.kind === 'VET' ? this.strings.interiorVetLabel : this.strings.interiorDiningLabel,
    );
    container.appendChild(canvas);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.reducedMotion;
    this.controls.dampingFactor = 0.14;
    this.controls.screenSpacePanning = false;
    this.controls.minZoom = 0.8;
    this.controls.maxZoom = 4;
    this.controls.minPolarAngle = 0.55;
    this.controls.maxPolarAngle = 1.1;
    this.controls.minAzimuthAngle = AZIMUTH - 0.6;
    this.controls.maxAzimuthAngle = AZIMUTH + 0.6;
    this.controls.zoomToCursor = true;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.keyPanSpeed = 20;
    this.controls.listenToKeyEvents(canvas);
    this.controls.addEventListener('change', () => {
      this.clampTarget();
      this.requestRender();
    });

    this.setupLights();
    this.built = buildInterior(this.kind, this.mats, this.strings);
    this.scene.add(this.built.group);

    this.ringGeometry.rotateX(-Math.PI / 2);
    this.visuals = this.built.slots.map((slot) => {
      const ring = new THREE.Mesh(this.ringGeometry, this.mats.state(STATE_COLORS.walk, 0.85));
      ring.position.copy(slot.ringAt);
      ring.scale.setScalar(slot.ringScale);
      ring.renderOrder = 2;
      ring.visible = false;
      this.scene.add(ring);
      return { slot, dog: null, ring, occupant: null };
    });
    this.selectionRing = new THREE.Mesh(this.ringGeometry, this.mats.state(STATE_COLORS.selected, 0.95));
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 3;
    this.scene.add(this.selectionRing);

    this.leashGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(8 * 2 * 3 * this.visuals.length), 3),
    );
    this.leashGeometry.setDrawRange(0, 0);
    this.leashes = new THREE.LineSegments(this.leashGeometry, this.mats.leash);
    this.leashes.frustumCulled = false;
    this.scene.add(this.leashes);

    this.labels = new LabelLayer(container, (t) => this.onLabelClick(t), this.strings.labelsLabel);
    this.note = document.createElement('div');
    this.note.className = 'cnp-scene__note';
    this.note.textContent = this.strings.interiorNote;
    container.appendChild(this.note);

    this.bindEvents(canvas);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.setCameraTarget(this.built.focus.clone(), 1);
    this.renderNow();
    this.emit('ready', { ms: Math.round(performance.now() - t0) });
  }

  /* ------------------------------------------------------------------ API */

  on<K extends keyof InteriorEventMap>(event: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<keyof InteriorEventMap>);
    return () => set!.delete(fn as Listener<keyof InteriorEventMap>);
  }

  get slotCount(): number {
    return this.visuals.length;
  }

  setData(data: InteriorData): void {
    this.data = data;
    const bySlot = new Map(data.occupants.map((o) => [o.slot, o]));
    for (const v of this.visuals) {
      const o = bySlot.get(v.slot.index) ?? null;
      v.occupant = o;
      if (!o) {
        if (v.dog) v.dog.visible = false;
        v.ring.visible = false;
        if (v.slot.companion) v.slot.companion.visible = false;
        if (v.slot.food) v.slot.food.visible = false;
        continue;
      }
      const pose = o.pose ?? 'sit';
      const geo = dogGeometry(coatFor(o.dogId), pose);
      if (!v.dog) {
        v.dog = new THREE.Mesh(geo, this.mats.vertex);
        v.dog.castShadow = true;
        this.scene.add(v.dog);
      }
      v.dog.geometry = geo;
      v.dog.userData = { pickKind: 'dog', dogId: o.dogId, pose };
      v.dog.position.copy(v.slot.dogAt);
      v.dog.rotation.set(0, pose === 'stand' ? v.slot.yaw : v.slot.sitYaw, 0);
      v.dog.visible = true;
      v.ring.visible = true;
      v.ring.material = this.mats.state(STATUS_COLOR[o.status], 0.85);
      if (v.slot.companion) v.slot.companion.visible = true;
      if (v.slot.food) v.slot.food.visible = !!o.food;
    }
    this.updateLeashes();
    if (this.selectedDogId && !data.occupants.some((o) => o.dogId === this.selectedDogId))
      this.selectedDogId = null;
    this.updateSelection();
    this.refreshLabels();
    this.requestRender();
  }

  /** Resalta un perro (si está en algún puesto) sin emitir `select`. */
  highlightDog(dogId: string | null, focus = false): void {
    this.selectedDogId = dogId;
    this.updateSelection();
    this.refreshLabels();
    if (focus && dogId) {
      const v = this.visuals.find((x) => x.occupant?.dogId === dogId);
      if (v) this.flyTo(v.slot.dogAt.clone().setY(0), Math.max(this.camera.zoom, 1.6));
    }
    this.requestRender();
  }

  setStrings(strings: Partial<SceneStrings>): void {
    this.strings = { ...this.strings, ...strings };
    this.note.textContent = this.strings.interiorNote;
    this.labels.root.setAttribute('aria-label', this.strings.labelsLabel);
  }

  zoomBy(factor: number): void {
    this.flyTo(this.controls.target.clone(), THREE.MathUtils.clamp(this.camera.zoom * factor, 0.8, 4));
  }

  resetView(): void {
    this.flyTo(this.built.focus.clone(), 1);
  }

  /** Posición proyectada (px) del perro de un puesto: útil para tests E2E. */
  projectSlot(index: number): { x: number; y: number } | null {
    const v = this.visuals[index];
    if (!v?.dog?.visible) return null;
    const p = v.dog
      .getWorldPosition(new THREE.Vector3())
      .add(new THREE.Vector3(0, 0.6, 0))
      .project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    for (const fn of this.cleanup) fn();
    this.controls.dispose();
    this.labels.dispose();
    this.note.remove();
    const geometries = new Set<THREE.BufferGeometry>();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry && mesh.userData['pickKind'] !== 'dog') geometries.add(mesh.geometry);
    });
    for (const g of geometries) g.dispose();
    for (const t of this.built.textures) t.dispose();
    this.mats.dispose();
    // Las geometrías de perro están cacheadas y compartidas con el recinto.
    releaseCharacterCaches();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.container.classList.remove('cnp-scene');
    this.listeners.clear();
  }

  /* -------------------------------------------------------------- escena */

  private setupLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xe6f4ff, 0x5d7a45, 2.2));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    sun.position.set(-26, 44, 20);
    sun.castShadow = true;
    const size = this.quality === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(size, size);
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xbfe3ff, 0.7);
    fill.position.set(30, 24, 30);
    this.scene.add(fill);
  }

  private dogAnchor(v: SlotVisual, extra = 0): THREE.Vector3 {
    const h = v.occupant?.pose === 'stand' ? 1.75 : 1.95;
    return v.slot.dogAt.clone().add(new THREE.Vector3(0, h + extra, 0));
  }

  private refreshLabels(): void {
    const specs: LabelSpec[] = [];
    for (const v of this.visuals) {
      const o = v.occupant;
      if (!o) continue;
      const selected = o.dogId === this.selectedDogId;
      specs.push({
        id: `slot:${v.slot.index}`,
        kind: selected ? 'selected' : o.tone,
        icon: o.icon ?? 'paw',
        text: o.label,
        priority: selected ? 150 : o.tone === 'alert' ? 100 : o.tone === 'pending' ? 80 : 50,
        anchor: () => this.dogAnchor(v),
        target: { kind: 'dog', id: o.dogId },
      });
    }
    const room = this.data.room;
    const anchor = this.built.roomAnchor;
    if (room && anchor)
      specs.push({
        id: 'room',
        kind: room.tone,
        icon: room.icon ?? null,
        text: room.text,
        priority: 120,
        anchor: () => anchor,
        target: { kind: 'room', id: 'room' },
      });
    this.labels.set(specs);
  }

  private updateSelection(): void {
    const v = this.visuals.find((x) => x.occupant && x.occupant.dogId === this.selectedDogId);
    this.selectionRing.visible = !!v;
    if (v) {
      this.selectionRing.position.copy(v.slot.ringAt).setY(v.slot.ringAt.y + 0.02);
      this.selectionRing.scale.setScalar(v.slot.ringScale * 1.25);
    }
  }

  private updateLeashes(): void {
    const pos = this.leashGeometry.getAttribute('position') as THREE.BufferAttribute;
    let li = 0;
    for (const v of this.visuals) {
      if (!v.occupant || !v.dog || !v.slot.companionHand) continue;
      v.dog.updateMatrixWorld(true);
      const hand = v.slot.companionHand;
      const collar = collarLocal(v.occupant.pose ?? 'sit').applyMatrix4(v.dog.matrixWorld);
      let prev = hand.clone();
      for (let s = 1; s <= 8; s++) {
        const k = s / 8;
        const p = new THREE.Vector3().lerpVectors(hand, collar, k);
        p.y -= Math.sin(k * Math.PI) * 0.3;
        pos.setXYZ(li++, prev.x, prev.y, prev.z);
        pos.setXYZ(li++, p.x, p.y, p.z);
        prev = p;
      }
    }
    pos.needsUpdate = true;
    this.leashGeometry.setDrawRange(0, li);
    this.leashGeometry.computeBoundingSphere();
  }

  /* ------------------------------------------------------------- cámara */

  private setCameraTarget(target: THREE.Vector3, zoom: number): void {
    const offset = new THREE.Vector3().setFromSphericalCoords(CAMERA_DISTANCE, POLAR, AZIMUTH);
    const current = this.camera.position.clone().sub(this.controls.target);
    if (current.lengthSq() > 1) offset.copy(current.setLength(CAMERA_DISTANCE));
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(offset);
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  private flyTo(target: THREE.Vector3, zoom: number): void {
    if (this.reducedMotion) {
      this.setCameraTarget(target, zoom);
      this.requestRender();
      return;
    }
    this.tween = {
      from: this.controls.target.clone(),
      to: target,
      z0: this.camera.zoom,
      z1: zoom,
      t0: performance.now(),
    };
    this.requestRender();
  }

  private clampTarget(): void {
    const { minX, maxX, minZ, maxZ } = this.built.bounds;
    const t = this.controls.target;
    const cx = THREE.MathUtils.clamp(t.x, minX, maxX);
    const cz = THREE.MathUtils.clamp(t.z, minZ, maxZ);
    if (cx !== t.x || cz !== t.z || t.y !== 0) {
      this.camera.position.x += cx - t.x;
      this.camera.position.y -= t.y;
      this.camera.position.z += cz - t.z;
      t.set(cx, 0, cz);
    }
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.width = w;
    this.height = h;
    const aspect = w / h;
    // Encaja la anchura de la maqueta; en pantallas altas, no recorta por arriba/abajo.
    const fh = Math.max(this.built.extent * 0.66, this.built.extent / aspect);
    this.camera.left = (-fh * aspect) / 2;
    this.camera.right = (fh * aspect) / 2;
    this.camera.top = fh / 2;
    this.camera.bottom = -fh / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.requestRender();
  }

  /* -------------------------------------------------------------- bucle */

  requestRender(): void {
    if (!this.raf && !this.disposed) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private isAnimating(): boolean {
    if (this.tween) return true;
    if (this.reducedMotion) return false;
    return this.visuals.some((v) => v.occupant && v.dog?.visible);
  }

  private frame(now: number): void {
    this.raf = 0;
    if (this.disposed) return;
    if (this.tween) {
      const k = Math.min(1, (now - this.tween.t0) / 600);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.setCameraTarget(
        new THREE.Vector3().lerpVectors(this.tween.from, this.tween.to, e),
        THREE.MathUtils.lerp(this.tween.z0, this.tween.z1, e),
      );
      if (k >= 1) this.tween = null;
    }
    const damping = this.controls.update();
    this.timer.update(now);
    const t = this.timer.getElapsed();
    if (!this.reducedMotion) {
      const pulse = 0.55 + Math.sin(t * 4) * 0.3;
      for (const v of this.visuals) {
        if (!v.occupant || !v.dog) continue;
        const urgent = v.occupant.status === 'pending' || v.occupant.status === 'alert';
        if (urgent) (v.ring.material as THREE.MeshBasicMaterial).opacity = pulse + 0.15;
        // Perros comiendo: leve cabeceo; esperando: respiración.
        const phase = t * (v.occupant.pose === 'stand' ? 3.2 : 1.6) + v.slot.index;
        v.dog.position.y =
          v.slot.dogAt.y + Math.abs(Math.sin(phase)) * (v.occupant.pose === 'stand' ? 0.05 : 0.02);
      }
      if (this.selectionRing.visible) this.selectionRing.rotation.y = t * 0.6;
    }
    this.renderNow();
    // Animaciones suaves a 30 fps como máximo para no gastar batería.
    if (this.tween || damping) this.raf = requestAnimationFrame((tt) => this.frame(tt));
    else if (this.isAnimating()) setTimeout(() => this.requestRender(), this.quality === 'high' ? 33 : 66);
  }

  private renderNow(): void {
    this.renderer.render(this.scene, this.camera);
    this.labels.update(this.camera, this.width, this.height);
  }

  /* ------------------------------------------------------------- eventos */

  private bindEvents(canvas: HTMLCanvasElement): void {
    const on = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement,
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
    ) => {
      el.addEventListener(type, fn as EventListener);
      this.cleanup.push(() => el.removeEventListener(type, fn as EventListener));
    };
    on(canvas, 'pointerdown', (e) => {
      this.pointerDown = { x: e.clientX, y: e.clientY };
    });
    on(canvas, 'pointerup', (e) => {
      const d = this.pointerDown;
      this.pointerDown = null;
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
      this.choose(this.pickAt(e.clientX, e.clientY));
    });
    on(canvas, 'pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.pointerDown) return;
      canvas.style.cursor = this.pickAt(e.clientX, e.clientY) ? 'pointer' : 'grab';
    });
    on(canvas, 'keydown', (e) => {
      if (e.key === '+' || e.key === '=') this.zoomBy(1.25);
      else if (e.key === '-') this.zoomBy(0.8);
      else if (e.key === 'Escape') this.choose(null);
      else if (e.key === '0') this.resetView();
    });
    const lost = (e: Event) => {
      e.preventDefault();
      this.emit('error', { message: this.strings.contextLost });
    };
    canvas.addEventListener('webglcontextlost', lost);
    this.cleanup.push(() => canvas.removeEventListener('webglcontextlost', lost));
  }

  private choose(pick: InteriorPick | null): void {
    this.highlightDog(pick?.kind === 'dog' ? pick.id : null);
    this.emit('select', pick);
  }

  private pickAt(clientX: number, clientY: number): InteriorPick | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets: THREE.Object3D[] = [];
    for (const v of this.visuals) {
      if (v.dog?.visible) targets.push(v.dog);
      targets.push(v.slot.pick);
    }
    const hits = this.raycaster.intersectObjects(targets, false);
    if (!hits.length) return null;
    const best = hits.find((h) => h.object.userData['pickKind'] === 'dog') ?? hits[0]!;
    const u = best.object.userData as Record<string, unknown>;
    if (u['pickKind'] === 'dog') return { kind: 'dog', id: String(u['dogId']) };
    const index = Number(u['slot']);
    const occupant = this.visuals[index]?.occupant;
    return occupant ? { kind: 'dog', id: occupant.dogId } : { kind: 'slot', index };
  }

  private onLabelClick(t: { kind: string; id: string }): void {
    if (t.kind === 'dog') this.choose({ kind: 'dog', id: t.id });
    else if (t.kind === 'room') {
      const first = this.visuals[0]?.occupant;
      this.choose(first ? { kind: 'dog', id: first.dogId } : { kind: 'slot', index: 0 });
    }
  }

  private emit<K extends keyof InteriorEventMap>(event: K, payload: InteriorEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) (fn as Listener<K>)(payload);
  }
}

function detectQuality(): 'high' | 'low' {
  if (typeof navigator === 'undefined') return 'high';
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (cores <= 4 || mem <= 3 || (coarse && cores <= 6)) return 'low';
  return 'high';
}
