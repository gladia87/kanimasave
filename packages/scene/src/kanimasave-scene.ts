import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildBuildings, type BuiltBuilding } from './builders/buildings.js';
import {
  DOG_COLLAR,
  WALKER_HAND,
  createWalker,
  releaseCharacterCaches,
  retainCharacterCaches,
  dogGeometry,
  type DogPose,
  type WalkerParts,
} from './builders/characters.js';
import { buildEnvironment } from './builders/environment.js';
import {
  buildKennels,
  type KennelBlocks,
  type KennelSlot,
  type SlotVisualStatus,
} from './builders/kennels.js';
import { DEMO_MANIFEST } from './demo-manifest.js';
import { LabelLayer, injectSceneStyles, type LabelSpec } from './labels.js';
import { SceneMaterials } from './materials.js';
import { STATE_COLORS, coatFor, hashString } from './palette.js';
import type {
  SceneAlertInput,
  SceneDataInput,
  SceneDogInput,
  SceneEventMap,
  SceneFilter,
  SceneManifest,
  SceneMode,
  SceneOptions,
  ScenePick,
  SceneStats,
  SceneWalkInput,
} from './types.js';
import { isWebGLAvailable } from './webgl.js';
import { SCENE_STRINGS_ES, fill, type SceneStrings } from './strings.js';

export class SceneUnavailableError extends Error {
  constructor(message = 'WebGL no disponible') {
    super(message);
    this.name = 'SceneUnavailableError';
  }
}

interface DogVisual {
  input: SceneDogInput;
  mesh: THREE.Mesh;
  pose: DogPose;
  ring: THREE.Mesh;
  faded: boolean;
}

interface WalkVisual {
  input: SceneWalkInput;
  parts: WalkerParts;
  route: THREE.CatmullRomCurve3;
  routeLength: number;
  u0: number;
  startedAtMs: number;
  ring: THREE.Mesh;
}

type Listener<K extends keyof SceneEventMap> = (payload: SceneEventMap[K]) => void;

const POLAR = 0.96; // ~55º desde la vertical → ~35º de elevación (isométrico)
const AZIMUTH = Math.PI / 4;
const CAMERA_DISTANCE = 160;
const FRUSTUM_H = 62;
const WALK_SPEED = 0.8; // m/s ilustrativos
const LEASH_SEGMENTS = 6;
const MAX_WALK_DOGS = 4;
const CODE_COLLATOR = new Intl.Collator('es', { numeric: true });

/**
 * Escena 3D low-poly isométrica del recinto. Independiente de framework: la usan el panel Angular
 * (`SceneCanvasComponent`) y la PWA. La escena es una REPRESENTACIÓN del estado registrado, nunca
 * una localización real (no hay GPS): las rutas de paseo son ilustrativas.
 */
export class KanimaSaveScene {
  readonly manifest: SceneManifest;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly controls: OrbitControls;
  private readonly mats = new SceneMaterials();
  private readonly labels: LabelLayer | null;
  private readonly kennels: KennelBlocks;
  private readonly buildings: BuiltBuilding[];
  private readonly routes: Map<string, THREE.CatmullRomCurve3>;
  private readonly quality: 'high' | 'low';
  private readonly reducedMotion: boolean;
  private readonly note: HTMLDivElement;
  private strings: SceneStrings;

  private readonly dogsLayer = new THREE.Group();
  private readonly walkersLayer = new THREE.Group();
  private readonly dogVisuals = new Map<string, DogVisual>();
  private readonly walkVisuals = new Map<string, WalkVisual>();
  private readonly leashGeometry = new THREE.BufferGeometry();
  private readonly leashes: THREE.LineSegments;
  private readonly ringGeometry = new THREE.RingGeometry(0.75, 1.0, 28);
  private readonly selectionRing: THREE.Mesh;
  private readonly pickables: THREE.Object3D[] = [];
  private readonly slotByLocationId = new Map<string, KennelSlot>();
  private readonly slotBySceneKey = new Map<string, KennelSlot>();
  private readonly listeners = new Map<keyof SceneEventMap, Set<Listener<keyof SceneEventMap>>>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver;
  private intersectionObserver: IntersectionObserver | null = null;

  private data: SceneDataInput = { locations: [], dogs: [], walks: [], alerts: [] };
  private filter: SceneFilter = 'ALL';
  private search = '';
  private mode: SceneMode = 'overview';
  private selection: ScenePick | null = null;
  private hover: ScenePick | null = null;
  private width = 1;
  private height = 1;
  private raf = 0;
  private lastFrame = 0;
  private needsRender = true;
  private visible = true;
  private disposed = false;
  private tween: {
    from: THREE.Vector3;
    to: THREE.Vector3;
    z0: number;
    z1: number;
    t0: number;
    ms: number;
  } | null = null;
  private pointerDown: { x: number; y: number } | null = null;
  private hoverQueued = false;
  private labelTimer: ReturnType<typeof setInterval> | null = null;
  private fpsFrames = 0;
  private fpsT0 = performance.now();
  private fps = 0;
  private readonly timer = new THREE.Timer();
  private readonly cleanup: (() => void)[] = [];

  constructor(container: HTMLElement, options: SceneOptions = {}) {
    const t0 = performance.now();
    if (!isWebGLAvailable()) throw new SceneUnavailableError();
    injectSceneStyles();
    this.container = container;
    this.container.classList.add('cnp-scene');
    this.manifest = options.manifest ?? DEMO_MANIFEST;
    this.strings = { ...SCENE_STRINGS_ES, ...options.strings };
    this.quality =
      options.quality === 'high' || options.quality === 'low' ? options.quality : detectQuality();
    this.reducedMotion =
      options.reducedMotion ??
      (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: this.quality === 'high',
        powerPreference: this.quality === 'high' ? 'high-performance' : 'low-power',
        alpha: true,
      });
    } catch (e) {
      throw new SceneUnavailableError((e as Error).message);
    }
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
    canvas.setAttribute('aria-label', this.strings.canvasLabel);
    container.appendChild(canvas);

    // Cámara ortográfica isométrica
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.reducedMotion;
    this.controls.dampingFactor = 0.14;
    this.controls.screenSpacePanning = false;
    this.controls.minZoom = 0.9;
    this.controls.maxZoom = 7;
    this.controls.minPolarAngle = 0.62;
    this.controls.maxPolarAngle = 1.16;
    this.controls.minAzimuthAngle = AZIMUTH - 0.75;
    this.controls.maxAzimuthAngle = AZIMUTH + 0.75;
    this.controls.zoomToCursor = true;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.touches =
      options.touchMapControls === false
        ? { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
        : { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.keyPanSpeed = 25;
    this.controls.listenToKeyEvents(canvas);
    this.controls.addEventListener('change', () => {
      this.clampTarget();
      this.requestRender();
    });
    this.setCameraTarget(new THREE.Vector3(0, 0, 0), 1.25);

    this.setupLights();
    const env = buildEnvironment(this.manifest, this.mats, this.quality);
    this.routes = env.routes;
    this.scene.add(env.group);
    this.kennels = buildKennels(this.manifest.kennelBlocks, this.mats);
    this.scene.add(this.kennels.group);
    for (const slot of this.kennels.slots.values()) {
      this.pickables.push(slot.pick);
      this.slotBySceneKey.set(slot.sceneKey, slot);
    }
    this.buildings = buildBuildings(this.manifest.buildings, this.mats, this.strings);
    for (const b of this.buildings) {
      this.scene.add(b.group);
      this.pickables.push(b.pick);
    }
    this.scene.add(this.dogsLayer, this.walkersLayer);

    this.leashGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(LEASH_SEGMENTS * 2 * 3 * 64), 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.leashGeometry.setDrawRange(0, 0);
    this.leashes = new THREE.LineSegments(this.leashGeometry, this.mats.leash);
    this.leashes.frustumCulled = false;
    this.scene.add(this.leashes);

    this.ringGeometry.rotateX(-Math.PI / 2);
    this.selectionRing = new THREE.Mesh(this.ringGeometry, this.mats.state(STATE_COLORS.selected, 0.95));
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 3;
    this.scene.add(this.selectionRing);

    this.labels =
      options.labels === false
        ? null
        : new LabelLayer(container, (t) => this.onLabelClick(t), this.strings.labelsLabel);
    this.note = document.createElement('div');
    this.note.className = 'cnp-scene__note';
    this.applyNote();
    container.appendChild(this.note);

    this.applySlotBindings();
    this.bindEvents(canvas);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver((entries) => {
        this.visible = entries.some((e) => e.isIntersecting);
        if (this.visible) this.requestRender();
      });
      this.intersectionObserver.observe(container);
    }
    this.labelTimer = setInterval(() => this.refreshLabels(), 20_000);
    this.resize();
    this.setMode(options.initialMode ?? 'overview', true);
    this.renderNow();
    this.emit('ready', { ms: Math.round(performance.now() - t0) });
  }

  /* ------------------------------------------------------------------ API */

  on<K extends keyof SceneEventMap>(event: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<keyof SceneEventMap>);
    return () => set!.delete(fn as Listener<keyof SceneEventMap>);
  }

  /** Sustituye el estado (idempotente; reutiliza objetos 3D existentes por id de dominio). */
  setData(data: SceneDataInput): void {
    this.data = data;
    this.applySlotBindings();
    this.syncWalks();
    this.syncDogs();
    this.applySlotStatuses();
    this.applyVisibility();
    this.refreshLabels();
    this.updateSelectionRing();
    this.requestRender();
  }

  /** Cambia los textos (idioma). Los rótulos 3D de edificios se fijan al crear la escena. */
  setStrings(strings: Partial<SceneStrings>): void {
    this.strings = { ...this.strings, ...strings };
    this.renderer.domElement.setAttribute('aria-label', this.strings.canvasLabel);
    this.labels?.root.setAttribute('aria-label', this.strings.labelsLabel);
    this.applyNote();
    this.refreshLabels();
  }

  private applyNote(): void {
    this.note.textContent = this.manifest.illustrative ? this.strings.noteIllustrative : this.strings.note;
  }

  setFilter(filter: SceneFilter): void {
    this.filter = filter;
    this.applyVisibility();
    this.refreshLabels();
    this.requestRender();
  }

  setSearch(text: string): void {
    this.search = text.trim().toLocaleLowerCase('es');
    this.applyVisibility();
    this.requestRender();
  }

  setMode(mode: SceneMode, instant = false): void {
    this.mode = mode;
    const { target, zoom } = this.modePreset(mode);
    this.flyTo(target, zoom, instant);
    this.applySlotStatuses();
    this.requestRender();
  }

  select(pick: ScenePick | null, focus = false): void {
    this.selection = pick;
    this.applySlotStatuses();
    this.updateSelectionRing();
    this.refreshLabels();
    if (focus && pick) this.focusPick(pick);
    this.emit('select', pick);
    this.requestRender();
  }

  focusDog(dogId: string): void {
    this.select({ kind: 'dog', id: dogId }, true);
  }

  focusLocation(sceneKeyOrLocationId: string): void {
    const slot =
      this.slotBySceneKey.get(sceneKeyOrLocationId) ?? this.slotByLocationId.get(sceneKeyOrLocationId);
    if (slot) {
      this.select({ kind: 'location', id: slot.locationId, sceneKey: slot.sceneKey, code: slot.code }, true);
      return;
    }
    const b = this.buildings.find(
      (x) => x.def.sceneKey === sceneKeyOrLocationId || x.def.id === sceneKeyOrLocationId,
    );
    if (b)
      this.select(
        { kind: 'building', id: b.def.id, sceneKey: b.def.sceneKey, buildingKind: b.def.kind },
        true,
      );
  }

  zoomBy(factor: number): void {
    this.flyTo(this.controls.target.clone(), THREE.MathUtils.clamp(this.camera.zoom * factor, 0.9, 7));
  }

  resetView(): void {
    this.setMode(this.mode);
  }

  getStats(): SceneStats {
    const info = this.renderer.info;
    return {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      fps: this.fps,
      quality: this.quality,
    };
  }

  /** Posición proyectada (px) de un perro: útil para tests E2E de selección. */
  projectDog(dogId: string): { x: number; y: number } | null {
    const v = this.dogVisuals.get(dogId);
    if (!v || !v.mesh.visible) return null;
    const p = v.mesh
      .getWorldPosition(new THREE.Vector3())
      .add(new THREE.Vector3(0, 0.6, 0))
      .project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    if (this.labelTimer) clearInterval(this.labelTimer);
    this.resizeObserver.disconnect();
    this.intersectionObserver?.disconnect();
    for (const fn of this.cleanup) fn();
    this.controls.dispose();
    this.labels?.dispose();
    this.note.remove();
    const geometries = new Set<THREE.BufferGeometry>();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
    });
    for (const g of geometries) g.dispose();
    this.kennels.dispose();
    for (const b of this.buildings) for (const t of b.textures) t.dispose();
    this.mats.dispose();
    releaseCharacterCaches();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.container.classList.remove('cnp-scene');
    this.listeners.clear();
  }

  /* ------------------------------------------------------------- escena */

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xe6f4ff, 0x5d7a45, 2.1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
    sun.position.set(-38, 60, 26);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    const size = this.quality === 'high' ? 2048 : 1024;
    sun.shadow.mapSize.set(size, size);
    const s = 62;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 180 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    this.scene.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xbfe3ff, 0.6);
    fill.position.set(40, 30, 40);
    this.scene.add(fill);
  }

  private applySlotBindings(): void {
    this.slotByLocationId.clear();
    for (const slot of this.kennels.slots.values()) {
      slot.locationId = null;
      slot.code = null;
    }
    const boxes = this.data.locations.filter((l) => l.type === 'BOX');
    const pending: typeof boxes = [];
    for (const loc of boxes) {
      const slot = loc.sceneKey ? this.slotBySceneKey.get(loc.sceneKey) : undefined;
      if (slot && !slot.locationId) {
        slot.locationId = loc.id;
        slot.code = loc.code;
        this.slotByLocationId.set(loc.id, slot);
      } else pending.push(loc);
    }
    // Boxes reales sin sceneKey válida → primeros slots libres del manifest (los bloques
    // principales antes que los de ampliación). Orden estable por código para que un box no
    // cambie de hueco entre refrescos.
    const free = [...this.kennels.slots.values()]
      .filter((s) => !s.locationId)
      .sort((a, b) => Number(a.reserve) - Number(b.reserve));
    pending.sort((a, b) => CODE_COLLATOR.compare(a.code, b.code));
    for (const loc of pending) {
      const slot = free.shift();
      if (!slot) break;
      slot.locationId = loc.id;
      slot.code = loc.code;
      this.slotByLocationId.set(loc.id, slot);
    }
    // Los bloques de ampliación solo se dibujan si alguno de sus huecos tiene un box real.
    const usedBlocks = new Set<string>();
    for (const slot of this.kennels.slots.values()) if (slot.locationId) usedBlocks.add(slot.blockId);
    for (const block of this.manifest.kennelBlocks)
      if (block.reserve) this.kennels.setBlockVisible(block.id, usedBlocks.has(block.id));
    for (const slot of this.kennels.slots.values()) {
      if (slot.locationId) this.kennels.setPlate(slot, shortCode(slot.code ?? ''), false);
      else this.kennels.setPlate(slot, '—', true);
      slot.pick.userData = { pickKind: 'location', sceneKey: slot.sceneKey };
    }
  }

  private slotForDog(d: SceneDogInput & { locationId?: string | null }): KennelSlot | undefined {
    if (d.locationSceneKey) {
      const s = this.slotBySceneKey.get(d.locationSceneKey);
      if (s?.locationId) return s;
    }
    if (d.locationId) return this.slotByLocationId.get(d.locationId);
    return undefined;
  }

  private syncDogs(): void {
    const seen = new Set<string>();
    const perSlot = new Map<KennelSlot, number>();
    const perBuilding = new Map<string, number>();
    let yardIndex = 0;
    const walkingDogIds = new Set<string>();
    for (const w of this.walkVisuals.values())
      for (const id of w.input.dogIds.slice(0, MAX_WALK_DOGS)) walkingDogIds.add(id);

    for (const d of this.data.dogs) {
      seen.add(d.id);
      const walking = walkingDogIds.has(d.id);
      const pose: DogPose = walking ? 'stand' : 'sit';
      let v = this.dogVisuals.get(d.id);
      if (!v) {
        const mesh = new THREE.Mesh(dogGeometry(coatFor(d.id), pose), this.mats.vertex);
        mesh.castShadow = true;
        mesh.userData = { pickKind: 'dog', dogId: d.id };
        const ring = new THREE.Mesh(this.ringGeometry, this.mats.state(STATE_COLORS.walk, 0.85));
        ring.position.y = 0.06;
        ring.scale.setScalar(0.85);
        ring.renderOrder = 2;
        mesh.add(ring);
        this.dogsLayer.add(mesh);
        this.pickables.push(mesh);
        v = { input: d, mesh, pose, ring, faded: false };
        this.dogVisuals.set(d.id, v);
      }
      v.input = d;
      if (v.pose !== pose) {
        v.mesh.geometry = dogGeometry(coatFor(d.id), pose);
        v.pose = pose;
      }
      v.mesh.visible = true;
      // Anillo de estado bajo el perro (además de etiqueta + icono: nunca solo color).
      const ringColor =
        d.sceneState === 'NEEDS_ATTENTION'
          ? STATE_COLORS.alert
          : d.sceneState === 'VET_PENDING'
            ? STATE_COLORS.pending
            : walking
              ? STATE_COLORS.walk
              : d.walkOverdue
                ? STATE_COLORS.overdue
                : null;
      v.ring.visible = ringColor !== null;
      if (ringColor !== null) v.ring.material = this.mats.state(ringColor, 0.85);

      if (walking) continue; // la posición la gestiona la animación del paseo
      const slot = this.slotForDog(d);
      if (slot) {
        const k = perSlot.get(slot) ?? 0;
        perSlot.set(slot, k + 1);
        const spot = slot.dogSpots[k];
        if (!spot) {
          v.mesh.visible = false; // más de 3 perros en el box: se indica en la etiqueta del box
          continue;
        }
        v.mesh.position.copy(spot);
        v.mesh.rotation.set(0, slot.yaw, 0);
        continue;
      }
      const building = d.locationSceneKey
        ? this.buildings.find((b) => b.def.sceneKey === d.locationSceneKey)
        : undefined;
      if (building) {
        const k = perBuilding.get(building.def.id) ?? 0;
        perBuilding.set(building.def.id, k + 1);
        const p = building.center.clone();
        const dir = new THREE.Vector3(
          Math.sin(building.group.rotation.y),
          0,
          Math.cos(building.group.rotation.y),
        );
        const side = new THREE.Vector3(dir.z, 0, -dir.x);
        p.addScaledVector(dir, 2.2 + Math.floor(k / 4) * 1.3).addScaledVector(side, -2.4 + (k % 4) * 1.6);
        p.y = 0;
        v.mesh.position.copy(p);
        v.mesh.rotation.set(0, building.group.rotation.y, 0);
        continue;
      }
      // Patio: perros sin box o con ubicación sin representación.
      const [cx, cz] = this.manifest.yard.center;
      const ang = yardIndex * 2.39996;
      const r = 1.2 + Math.sqrt(yardIndex) * 1.1;
      yardIndex++;
      v.mesh.position.set(cx + Math.cos(ang) * r, 0, cz + Math.sin(ang) * r);
      v.mesh.rotation.set(0, AZIMUTH + (hashString(d.id) % 100) / 100 - 0.5, 0);
    }
    for (const [id, v] of this.dogVisuals) {
      if (!seen.has(id)) {
        this.dogsLayer.remove(v.mesh);
        this.removePickable(v.mesh);
        this.dogVisuals.delete(id);
      }
    }
  }

  private syncWalks(): void {
    const seen = new Set<string>();
    const routes = [...this.routes.values()];
    for (const w of this.data.walks) {
      seen.add(w.id);
      let v = this.walkVisuals.get(w.id);
      if (!v) {
        const parts = createWalker(w.walker.id, this.mats.vertex);
        parts.group.userData = { pickKind: 'walker', walkerId: w.walker.id, walkId: w.id };
        parts.body.userData = parts.group.userData;
        this.walkersLayer.add(parts.group);
        this.pickables.push(parts.body);
        const h = hashString(w.id);
        const route = routes[h % Math.max(1, routes.length)]!;
        const ring = new THREE.Mesh(this.ringGeometry, this.mats.state(STATE_COLORS.walk, 0.55));
        ring.position.y = 0.06;
        ring.renderOrder = 2;
        parts.group.add(ring);
        v = {
          input: w,
          parts,
          route,
          routeLength: route.getLength(),
          u0: (h % 1000) / 1000,
          startedAtMs: Date.parse(w.startedAt) || Date.now(),
          ring,
        };
        this.walkVisuals.set(w.id, v);
      }
      v.input = w;
      v.startedAtMs = Date.parse(w.startedAt) || v.startedAtMs;
    }
    for (const [id, v] of this.walkVisuals) {
      if (!seen.has(id)) {
        this.walkersLayer.remove(v.parts.group);
        this.removePickable(v.parts.body);
        this.walkVisuals.delete(id);
      }
    }
    this.updateWalkers(performance.now() / 1000);
  }

  private removePickable(o: THREE.Object3D): void {
    const i = this.pickables.indexOf(o);
    if (i >= 0) this.pickables.splice(i, 1);
  }

  /** Coloca paseadores y perros sobre su ruta ILUSTRATIVA (determinista según hora de inicio). */
  private updateWalkers(t: number): void {
    const leash = this.leashGeometry.getAttribute('position') as THREE.BufferAttribute;
    let li = 0;
    const now = Date.now();
    const tan = new THREE.Vector3();
    const side = new THREE.Vector3();
    const hand = new THREE.Vector3();
    const collar = new THREE.Vector3();
    for (const w of this.walkVisuals.values()) {
      const elapsed = this.reducedMotion ? 0 : Math.max(0, (now - w.startedAtMs) / 1000);
      const u = (w.u0 + (elapsed * WALK_SPEED) / w.routeLength) % 1;
      const place = (obj: THREE.Object3D, uu: number, lateral: number) => {
        const uw = ((uu % 1) + 1) % 1;
        const p = w.route.getPointAt(uw);
        w.route.getTangentAt(uw, tan);
        side.set(tan.z, 0, -tan.x).normalize();
        obj.position.set(p.x + side.x * lateral, 0, p.z + side.z * lateral);
        obj.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      };
      place(w.parts.group, u, -0.55);
      const phase = this.reducedMotion ? 0 : t * 6.5 + (hashString(w.input.id) % 10);
      w.parts.legL.rotation.x = Math.sin(phase) * 0.5;
      w.parts.legR.rotation.x = -Math.sin(phase) * 0.5;
      w.parts.body.position.y = Math.abs(Math.sin(phase)) * 0.035;
      w.parts.group.updateMatrixWorld(true);
      hand.copy(WALKER_HAND).applyMatrix4(w.parts.group.matrixWorld);
      const dogs = w.input.dogIds.slice(0, MAX_WALK_DOGS);
      dogs.forEach((dogId, i) => {
        const dv = this.dogVisuals.get(dogId);
        if (!dv) return;
        const ahead = (1.6 + Math.floor(i / 2) * 1.1) / w.routeLength;
        const lateral = dogs.length === 1 ? 0.2 : i % 2 === 0 ? 0.55 : -1.1;
        place(dv.mesh, u + ahead, lateral);
        dv.mesh.position.y = this.reducedMotion ? 0 : Math.abs(Math.sin(phase * 1.3 + i)) * 0.05;
        dv.mesh.updateMatrixWorld(true);
        collar.copy(DOG_COLLAR).applyMatrix4(dv.mesh.matrixWorld);
        // Correa con caída (catenaria aproximada)
        let prev = hand.clone();
        for (let s = 1; s <= LEASH_SEGMENTS; s++) {
          const k = s / LEASH_SEGMENTS;
          const p = new THREE.Vector3().lerpVectors(hand, collar, k);
          p.y -= Math.sin(k * Math.PI) * 0.28;
          if (li + 2 <= leash.count) {
            leash.setXYZ(li++, prev.x, prev.y, prev.z);
            leash.setXYZ(li++, p.x, p.y, p.z);
          }
          prev = p;
        }
      });
    }
    leash.needsUpdate = true;
    this.leashGeometry.setDrawRange(0, li);
    this.leashes.visible = li > 0 && this.filter !== 'IN_BOX';
  }

  private applySlotStatuses(): void {
    const alertBySceneKey = new Map<string, SceneAlertInput>();
    for (const a of this.data.alerts)
      if (a.sceneKey) {
        const prev = alertBySceneKey.get(a.sceneKey);
        if (!prev || severityRank(a.severity) > severityRank(prev.severity))
          alertBySceneKey.set(a.sceneKey, a);
      }
    const dogsBySlot = new Map<KennelSlot, SceneDogInput[]>();
    for (const d of this.data.dogs) {
      const slot = this.slotForDog(d);
      if (!slot) continue;
      const list = dogsBySlot.get(slot) ?? [];
      list.push(d);
      dogsBySlot.set(slot, list);
    }
    for (const slot of this.kennels.slots.values()) {
      let status: SlotVisualStatus = slot.locationId ? 'normal' : 'demo';
      if (slot.locationId) {
        const dogs = dogsBySlot.get(slot) ?? [];
        const alert = alertBySceneKey.get(slot.sceneKey);
        const inBox = dogs.filter((d) => d.sceneState !== 'ON_WALK');
        if (
          dogs.some((d) => d.sceneState === 'NEEDS_ATTENTION') ||
          (alert && severityRank(alert.severity) >= 3)
        )
          status = 'attention';
        else if (dogs.some((d) => d.sceneState === 'VET_PENDING') || alert) status = 'pending';
        else if (this.mode === 'boxes' && inBox.length === 0) status = 'free';
      }
      if (
        this.selection?.kind === 'location' &&
        this.selection.sceneKey === slot.sceneKey &&
        status === 'normal'
      )
        status = 'selected';
      this.kennels.setStatus(slot, status, this.mats);
    }
  }

  private matchesSearch(d: SceneDogInput): boolean {
    if (!this.search) return true;
    return (
      d.name.toLocaleLowerCase('es').includes(this.search) ||
      (d.boxCode ?? '').toLocaleLowerCase('es').includes(this.search)
    );
  }

  private applyVisibility(): void {
    const walkingIds = new Set<string>();
    for (const w of this.walkVisuals.values()) for (const id of w.input.dogIds) walkingIds.add(id);
    for (const v of this.dogVisuals.values()) {
      const d = v.input;
      const walking = walkingIds.has(d.id);
      let dim = false;
      if (this.filter === 'ON_WALK') dim = !walking;
      else if (this.filter === 'IN_BOX') dim = walking;
      else if (this.filter === 'ATTENTION')
        dim = d.sceneState !== 'NEEDS_ATTENTION' && d.sceneState !== 'VET_PENDING' && !d.walkOverdue;
      if (d.sceneState === 'UNAVAILABLE') dim = true;
      if (!this.matchesSearch(d)) dim = true;
      v.faded = dim;
      v.mesh.material = dim ? this.mats.fadedVertex : this.mats.vertex;
      v.mesh.castShadow = !dim;
    }
    for (const w of this.walkVisuals.values()) {
      const dim =
        this.filter === 'IN_BOX' ||
        (this.filter === 'ATTENTION' && !w.input.tooLong) ||
        (!!this.search &&
          !w.input.dogIds.some((id) => this.dogVisuals.get(id) && !this.dogVisuals.get(id)!.faded));
      w.parts.body.material = dim ? this.mats.fadedVertex : this.mats.vertex;
      for (const leg of [w.parts.legL, w.parts.legR])
        (leg.children[0] as THREE.Mesh).material = w.parts.body.material;
      w.ring.visible = !dim;
    }
  }

  private dogPosition(dogId: string): THREE.Vector3 | null {
    const v = this.dogVisuals.get(dogId);
    if (!v || !v.mesh.visible) return null;
    return v.mesh.position;
  }

  private refreshLabels(): void {
    if (!this.labels) return;
    const specs: LabelSpec[] = [];
    const dogsById = new Map(this.data.dogs.map((d) => [d.id, d]));
    const alertedDogs = new Set<string>();
    const showWalk = this.filter === 'ALL' || this.filter === 'ON_WALK';
    const showAttention = this.filter === 'ALL' || this.filter === 'ATTENTION';
    const up = (y: number) => (p: THREE.Vector3) => new THREE.Vector3(p.x, p.y + y, p.z);

    if (showAttention) {
      for (const a of this.data.alerts) {
        const critical = severityRank(a.severity) >= 3;
        let anchor: (() => THREE.Vector3) | null = null;
        let target = { kind: 'alert', id: a.id };
        const slot = a.sceneKey ? this.slotBySceneKey.get(a.sceneKey) : undefined;
        const building = a.sceneKey ? this.buildings.find((b) => b.def.sceneKey === a.sceneKey) : undefined;
        if (a.dogId && this.dogPosition(a.dogId) && !slot) {
          const dogId = a.dogId;
          anchor = () => up(1.6)(this.dogPosition(dogId) ?? new THREE.Vector3());
          alertedDogs.add(dogId);
        } else if (slot) anchor = () => slot.anchor;
        else if (building) anchor = () => building.anchor;
        if (a.dogId) alertedDogs.add(a.dogId);
        if (!anchor) continue;
        specs.push({
          id: `alert:${a.id}`,
          kind: critical ? 'alert' : 'pending',
          icon: critical ? 'alert' : a.sceneKey === 'vet' ? 'vet' : 'clock',
          text: a.title,
          priority: critical ? 100 : 80,
          anchor,
          target,
          ariaLabel: `${critical ? this.strings.alert : this.strings.notice}: ${a.title}`,
        });
        target = { kind: 'alert', id: a.id };
      }
      for (const d of this.data.dogs) {
        if (d.sceneState !== 'VET_PENDING' || alertedDogs.has(d.id) || !this.matchesSearch(d)) continue;
        if (!this.dogPosition(d.id)) continue;
        specs.push({
          id: `vet:${d.id}`,
          kind: 'pending',
          icon: 'vet',
          text: `${this.strings.vetPending} · ${d.name}`,
          priority: 60,
          anchor: () => up(1.7)(this.dogPosition(d.id) ?? new THREE.Vector3()),
          target: { kind: 'dog', id: d.id },
        });
      }
    }
    if (showAttention && (this.mode === 'overview' || this.mode === 'boxes')) {
      for (const l of this.data.locations) {
        if (!l.needsCleaning || l.type !== 'BOX') continue;
        const slot = this.slotByLocationId.get(l.id);
        if (!slot) continue;
        specs.push({
          id: `clean:${l.id}`,
          kind: 'cleaning',
          icon: 'broom',
          text: '',
          priority: 30,
          anchor: () => slot.anchor,
          target: { kind: 'location', id: l.id },
          ariaLabel: fill(this.strings.cleaningDue, { code: l.code }),
        });
      }
    }
    if (showWalk) {
      for (const w of this.walkVisuals.values()) {
        const lead = w.input.dogIds.find((id) => this.dogVisuals.has(id));
        if (!lead) continue;
        const names = w.input.dogIds
          .map((id) => dogsById.get(id))
          .filter((d): d is SceneDogInput => !!d)
          .filter((d) => this.matchesSearch(d) || !this.search)
          .map((d) => d.name);
        if (
          this.search &&
          !w.input.dogIds.some((id) => dogsById.get(id) && this.matchesSearch(dogsById.get(id)!))
        )
          continue;
        const mins = Math.max(0, Math.round((Date.now() - w.startedAtMs) / 60000));
        const tooLong = !!w.input.tooLong;
        specs.push({
          id: `walk:${w.input.id}`,
          kind: tooLong ? 'pending' : 'walk',
          icon: tooLong ? 'clock' : 'paw',
          text: `${tooLong ? this.strings.longWalk : this.strings.walking} · ${names.join(', ')} · ${mins} min`,
          priority: tooLong ? 70 : 50,
          anchor: () => up(1.7)(this.dogPosition(lead) ?? w.parts.group.position),
          target: { kind: 'walk', id: w.input.id },
          ariaLabel: fill(this.strings.walkAria, {
            names: names.join(', '),
            walker: w.input.walker.displayName,
            mins,
          }),
        });
      }
    }
    const extra = (pick: ScenePick | null, kind: 'info' | 'selected', priority: number) => {
      if (!pick) return;
      if (pick.kind === 'dog') {
        const d = dogsById.get(pick.id);
        if (!d || !this.dogPosition(d.id)) return;
        specs.push({
          id: `${kind}:dog:${d.id}`,
          kind,
          icon: 'paw',
          text: `${d.boxCode ? shortCode(d.boxCode) + ' · ' : ''}${d.name}`,
          priority,
          anchor: () => up(1.9)(this.dogPosition(d.id) ?? new THREE.Vector3()),
          target: { kind: 'dog', id: d.id },
        });
      } else if (pick.kind === 'location') {
        const slot = this.slotBySceneKey.get(pick.sceneKey);
        if (!slot) return;
        const n = this.data.dogs.filter(
          (d) => this.slotForDog(d) === slot && d.sceneState !== 'ON_WALK',
        ).length;
        specs.push({
          id: `${kind}:loc:${slot.sceneKey}`,
          kind,
          icon: 'box',
          text: slot.locationId
            ? fill(this.strings.boxWithDogs, { code: slot.code ?? '', count: n })
            : this.strings.boxDemo,
          priority,
          anchor: () => slot.anchor,
          target: { kind: 'location', id: slot.locationId ?? slot.sceneKey },
        });
      } else if (pick.kind === 'walker') {
        const w = this.walkVisuals.get(pick.walkId);
        if (!w) return;
        specs.push({
          id: `${kind}:walker:${pick.id}`,
          kind,
          icon: 'walker',
          text: w.input.walker.displayName,
          priority,
          anchor: () => up(2.3)(w.parts.group.position),
          target: { kind: 'walker', id: pick.id },
        });
      } else if (pick.kind === 'building') {
        const b = this.buildings.find((x) => x.def.id === pick.id);
        if (!b) return;
        const name =
          b.def.kind === 'VET'
            ? this.strings.vet
            : b.def.kind === 'DINING'
              ? this.strings.dining
              : this.strings.entrance;
        specs.push({
          id: `${kind}:b:${b.def.id}`,
          kind,
          icon: b.def.kind === 'VET' ? 'vet' : b.def.kind === 'DINING' ? 'fork' : 'box',
          text: name,
          priority,
          anchor: () => b.anchor,
          target: { kind: 'building', id: b.def.id },
        });
      }
    };
    extra(this.selection, 'selected', 150);
    if (this.hover && JSON.stringify(this.hover) !== JSON.stringify(this.selection))
      extra(this.hover, 'info', 200);
    this.labels.set(specs);
    this.requestRender();
  }

  private updateSelectionRing(): void {
    const s = this.selection;
    this.selectionRing.visible = false;
    if (!s) return;
    if (s.kind === 'dog' && this.dogPosition(s.id)) {
      this.selectionRing.visible = true;
      this.selectionRing.scale.setScalar(1.1);
    } else if (s.kind === 'walker' && this.walkVisuals.has(s.walkId)) {
      this.selectionRing.visible = true;
      this.selectionRing.scale.setScalar(1.2);
    } else if (s.kind === 'building') {
      const b = this.buildings.find((x) => x.def.id === s.id);
      if (b) {
        this.selectionRing.visible = true;
        this.selectionRing.position.set(b.center.x, 0.07, b.center.z);
        this.selectionRing.scale.setScalar(2.6);
      }
    }
    this.positionSelectionRing();
  }

  private positionSelectionRing(): void {
    const s = this.selection;
    if (!s || !this.selectionRing.visible) return;
    if (s.kind === 'dog') {
      const p = this.dogPosition(s.id);
      if (p) this.selectionRing.position.set(p.x, 0.08, p.z);
    } else if (s.kind === 'walker') {
      const w = this.walkVisuals.get(s.walkId);
      if (w) this.selectionRing.position.set(w.parts.group.position.x, 0.08, w.parts.group.position.z);
    }
  }

  /* ---------------------------------------------------------- cámara */

  private modePreset(mode: SceneMode): { target: THREE.Vector3; zoom: number } {
    const portrait = this.height > this.width * 1.1;
    const centroid = (pts: THREE.Vector3[]) =>
      pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, pts.length));
    switch (mode) {
      case 'boxes': {
        const c = centroid(
          [...this.kennels.slots.values()]
            .filter((s) => this.kennels.isBlockVisible(s.blockId))
            .map((s) => s.center),
        );
        return { target: c.setY(0).add(new THREE.Vector3(-1, 0, -1)), zoom: portrait ? 1.6 : 1.85 };
      }
      case 'walks': {
        const r = this.manifest.walkRoutes[0];
        const c = r ? centroid(r.points.map(([x, z]) => new THREE.Vector3(x, 0, z))) : new THREE.Vector3();
        return { target: c, zoom: portrait ? 1.6 : 1.9 };
      }
      case 'vet':
      case 'dining': {
        const b = this.buildings.find((x) => x.def.kind === (mode === 'vet' ? 'VET' : 'DINING'));
        return { target: b ? b.center.clone().setY(0) : new THREE.Vector3(), zoom: portrait ? 2.4 : 2.7 };
      }
      default:
        return { target: new THREE.Vector3(-3, 0, -2), zoom: portrait ? 1.35 : 1.7 };
    }
  }

  private focusPick(pick: ScenePick): void {
    let p: THREE.Vector3 | null = null;
    if (pick.kind === 'dog') p = this.dogPosition(pick.id)?.clone() ?? null;
    else if (pick.kind === 'walker')
      p = this.walkVisuals.get(pick.walkId)?.parts.group.position.clone() ?? null;
    else if (pick.kind === 'location') p = this.slotBySceneKey.get(pick.sceneKey)?.center.clone() ?? null;
    else if (pick.kind === 'building')
      p = this.buildings.find((b) => b.def.id === pick.id)?.center.clone() ?? null;
    if (p) this.flyTo(p.setY(0), Math.max(this.camera.zoom, 2.8));
  }

  private setCameraTarget(target: THREE.Vector3, zoom: number): void {
    const offset = new THREE.Vector3().setFromSphericalCoords(CAMERA_DISTANCE, POLAR, AZIMUTH);
    // Conserva la orientación actual si el usuario la ha rotado.
    const current = this.camera.position.clone().sub(this.controls.target);
    if (current.lengthSq() > 1) offset.copy(current.setLength(CAMERA_DISTANCE));
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(offset);
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  private flyTo(target: THREE.Vector3, zoom: number, instant = false): void {
    if (instant || this.reducedMotion) {
      this.tween = null;
      this.setCameraTarget(target, zoom);
      this.requestRender();
      return;
    }
    this.tween = {
      from: this.controls.target.clone(),
      to: target.clone(),
      z0: this.camera.zoom,
      z1: zoom,
      t0: performance.now(),
      ms: 650,
    };
    this.requestRender();
  }

  private stepTween(now: number): boolean {
    if (!this.tween) return false;
    const k = Math.min(1, (now - this.tween.t0) / this.tween.ms);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const t = new THREE.Vector3().lerpVectors(this.tween.from, this.tween.to, e);
    this.setCameraTarget(t, THREE.MathUtils.lerp(this.tween.z0, this.tween.z1, e));
    if (k >= 1) this.tween = null;
    return true;
  }

  private clampTarget(): void {
    const { minX, maxX, minZ, maxZ } = this.manifest.bounds;
    const t = this.controls.target;
    const cx = THREE.MathUtils.clamp(t.x, minX + 4, maxX - 4);
    const cz = THREE.MathUtils.clamp(t.z, minZ + 4, maxZ - 4);
    if (cx !== t.x || cz !== t.z || t.y !== 0) {
      const dx = cx - t.x;
      const dz = cz - t.z;
      const dy = -t.y;
      t.set(cx, 0, cz);
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
    }
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.width = w;
    this.height = h;
    const aspect = w / h;
    const fh = aspect < 1 ? FRUSTUM_H * Math.max(0.75, aspect * 1.2) : FRUSTUM_H;
    this.camera.left = (-fh * aspect) / 2;
    this.camera.right = (fh * aspect) / 2;
    this.camera.top = fh / 2;
    this.camera.bottom = -fh / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.requestRender();
  }

  /* ---------------------------------------------------------- bucle */

  /** Programa un frame. El bucle solo sigue activo mientras haya animación (render bajo demanda). */
  requestRender(): void {
    this.needsRender = true;
    if (!this.raf && !this.disposed) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private isAnimating(): boolean {
    if (this.tween) return true;
    if (this.reducedMotion) return false;
    return this.walkVisuals.size > 0 || this.data.alerts.some((a) => severityRank(a.severity) >= 3);
  }

  private frame(now: number): void {
    this.raf = 0;
    if (this.disposed) return;
    if (!this.visible || (typeof document !== 'undefined' && document.hidden)) {
      this.needsRender = true;
      return; // se reanuda con IntersectionObserver / visibilitychange
    }
    const maxFps = this.quality === 'high' ? 60 : 30;
    const animating = this.isAnimating();
    if (animating && now - this.lastFrame < 1000 / maxFps - 1 && !this.needsRender) {
      this.raf = requestAnimationFrame((t) => this.frame(t));
      return;
    }
    this.lastFrame = now;
    const tweening = this.stepTween(now);
    const damping = this.controls.update();
    this.timer.update(now);
    const t = this.timer.getElapsed();
    if (this.walkVisuals.size > 0) this.updateWalkers(t);
    this.positionSelectionRing();
    if (!this.reducedMotion) {
      const pulse = 0.55 + Math.sin(t * 4) * 0.35;
      for (const slot of this.kennels.slots.values()) {
        if (slot.frame.visible) (slot.frame.material as THREE.MeshBasicMaterial).opacity = pulse + 0.1;
      }
      if (this.selectionRing.visible) this.selectionRing.scale.multiplyScalar(1 + Math.sin(t * 5) * 0.004);
    }
    this.renderNow();
    this.needsRender = false;
    this.fpsFrames++;
    if (now - this.fpsT0 > 1000) {
      this.fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsT0));
      this.fpsFrames = 0;
      this.fpsT0 = now;
    }
    if (animating || tweening || damping) this.raf = requestAnimationFrame((tt) => this.frame(tt));
  }

  private renderNow(): void {
    this.renderer.render(this.scene, this.camera);
    this.labels?.update(this.camera, this.width, this.height);
  }

  /* -------------------------------------------------------- eventos */

  private bindEvents(canvas: HTMLCanvasElement): void {
    type AnyEvents = HTMLElementEventMap & { webglcontextlost: Event; visibilitychange: Event };
    const on = <K extends keyof AnyEvents>(
      el: HTMLElement | Document,
      type: K,
      fn: (e: AnyEvents[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };
    on(canvas, 'pointerdown', (e) => {
      this.pointerDown = { x: e.clientX, y: e.clientY };
    });
    on(canvas, 'pointerup', (e) => {
      const d = this.pointerDown;
      this.pointerDown = null;
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
      this.select(this.pickAt(e.clientX, e.clientY));
    });
    on(canvas, 'pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.pointerDown) return;
      if (this.hoverQueued) return;
      this.hoverQueued = true;
      const x = e.clientX;
      const y = e.clientY;
      requestAnimationFrame(() => {
        this.hoverQueued = false;
        if (this.disposed) return;
        const pick = this.pickAt(x, y);
        canvas.style.cursor = pick ? 'pointer' : 'grab';
        if (JSON.stringify(pick) !== JSON.stringify(this.hover)) {
          this.hover = pick;
          this.emit('hover', pick);
          this.refreshLabels();
        }
      });
    });
    on(canvas, 'pointerleave', () => {
      if (this.hover) {
        this.hover = null;
        this.refreshLabels();
      }
    });
    on(canvas, 'keydown', (e) => {
      if (e.key === '+' || e.key === '=') this.zoomBy(1.25);
      else if (e.key === '-') this.zoomBy(0.8);
      else if (e.key === 'Escape') this.select(null);
      else if (e.key === '0') this.resetView();
    });
    on(canvas, 'webglcontextlost', (e) => {
      e.preventDefault();
      this.emit('error', { message: this.strings.contextLost });
    });
    on(document, 'visibilitychange', () => {
      if (!document.hidden) this.requestRender();
    });
  }

  private pickAt(clientX: number, clientY: number): ScenePick | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(
      this.pickables.filter((o) => o.visible),
      false,
    );
    if (hits.length === 0) return null;
    // Prioriza perros/paseadores aunque estén dentro del volumen de un box.
    const best =
      hits.find(
        (h) => h.object.userData['pickKind'] === 'dog' || h.object.userData['pickKind'] === 'walker',
      ) ?? hits[0]!;
    const u = best.object.userData as Record<string, string>;
    switch (u['pickKind']) {
      case 'dog':
        return { kind: 'dog', id: u['dogId']! };
      case 'walker':
        return { kind: 'walker', id: u['walkerId']!, walkId: u['walkId']! };
      case 'location': {
        const slot = this.slotBySceneKey.get(u['sceneKey']!);
        return {
          kind: 'location',
          id: slot?.locationId ?? null,
          sceneKey: u['sceneKey']!,
          code: slot?.code ?? null,
        };
      }
      case 'building':
        return {
          kind: 'building',
          id: u['buildingId']!,
          sceneKey: u['sceneKey']!,
          buildingKind: u['buildingKind'] as 'VET' | 'DINING' | 'ENTRANCE',
        };
      default:
        return null;
    }
  }

  private onLabelClick(t: { kind: string; id: string }): void {
    this.emit('labelClick', t);
    if (t.kind === 'dog') this.select({ kind: 'dog', id: t.id }, true);
    else if (t.kind === 'walk') {
      const w = this.walkVisuals.get(t.id);
      if (w) this.select({ kind: 'walker', id: w.input.walker.id, walkId: w.input.id }, true);
    } else if (t.kind === 'alert') {
      const a = this.data.alerts.find((x) => x.id === t.id);
      if (a?.dogId && this.dogVisuals.has(a.dogId)) this.select({ kind: 'dog', id: a.dogId }, true);
      else if (a?.sceneKey) this.focusLocation(a.sceneKey);
    } else if (t.kind === 'location') this.focusLocation(t.id);
    else if (t.kind === 'building') this.focusLocation(t.id);
  }

  private emit<K extends keyof SceneEventMap>(event: K, payload: SceneEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) (fn as Listener<K>)(payload);
  }
}

function severityRank(s: SceneAlertInput['severity']): number {
  return { INFO: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 }[s];
}

/** Código corto para la placa del box: «HG-B04» → «04»; «B12» → «12». */
export function shortCode(code: string): string {
  const m = /(\d+)\s*$/.exec(code);
  return m ? m[1]!.padStart(2, '0') : code.slice(-4);
}

function detectQuality(): 'high' | 'low' {
  if (typeof navigator === 'undefined') return 'high';
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (cores <= 4 || mem <= 3 || (coarse && cores <= 6)) return 'low';
  return 'high';
}
