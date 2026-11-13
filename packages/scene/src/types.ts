/** Punto 2D en el plano del suelo: [x, z] en metros de escena. */
export type XZ = [number, number];

export type Facing = 'x+' | 'x-' | 'z+' | 'z-';

export interface KennelBlockDef {
  id: string;
  /** Esquina frontal-izquierda del bloque (vista desde el frente). */
  origin: XZ;
  facing: Facing;
  slots: number;
  /**
   * Bloque de ampliación: no se dibuja hasta que algún box real queda asignado a uno de sus huecos
   * (p. ej. al dar de alta más boxes de los que caben en los bloques principales).
   */
  reserve?: boolean;
}

export type BuildingKind = 'VET' | 'DINING' | 'ENTRANCE';

export interface BuildingDef {
  id: string;
  kind: BuildingKind;
  /** Enlaza con `Location.sceneKey` (p. ej. la consulta veterinaria). */
  sceneKey: string;
  center: XZ;
  facing: Facing;
  width: number;
  depth: number;
}

export type DecorKind = 'bench' | 'lamp' | 'aframe' | 'tunnel' | 'hurdle' | 'table' | 'rock' | 'bush';

export interface DecorDef {
  kind: DecorKind;
  at: XZ;
  rotation?: number;
  scale?: number;
}

export interface PathDef {
  points: XZ[];
  width: number;
  closed?: boolean;
}

export interface WalkRouteDef {
  id: string;
  name: string;
  points: XZ[];
}

/**
 * Manifest de recinto VERSIONADO (§7.2). Los datos de negocio referencian `locationId`/`sceneKey`,
 * nunca coordenadas 3D. Este manifest es la única fuente de posiciones de escena.
 */
export interface SceneManifest {
  sceneVersion: string;
  /** `true` si el recinto no reproduce un plano real (debe mostrarse como ilustrativo). */
  illustrative: boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  kennelBlocks: KennelBlockDef[];
  buildings: BuildingDef[];
  paths: PathDef[];
  walkRoutes: WalkRouteDef[];
  fences: { points: XZ[] }[];
  decor: DecorDef[];
  pond?: { center: XZ; radius: number };
  /** Zona para perros sin box asignado o ubicados en patio. */
  yard: { sceneKey: string; center: XZ; radius: number };
  trees: { seed: number; count: number; exclusions: { min: XZ; max: XZ }[] };
}

/* ---------------------------------------------------------------- estado */

export type SceneDogState = 'IN_BOX' | 'ON_WALK' | 'UNAVAILABLE' | 'NEEDS_ATTENTION' | 'VET_PENDING';

export interface SceneLocationInput {
  id: string;
  code: string;
  name: string;
  type: 'BOX' | 'VET' | 'DINING' | 'YARD' | 'OTHER';
  sceneKey: string | null;
  /** Limpieza vencida sin registrar: marcador con escoba sobre el box. */
  needsCleaning?: boolean;
}

export interface SceneDogInput {
  id: string;
  name: string;
  boxCode: string | null;
  locationId?: string | null;
  locationSceneKey: string | null;
  sceneState: SceneDogState;
  /** Alerta «Días sin paseo» abierta: anillo amarillo bajo el perro. */
  walkOverdue?: boolean;
}

export interface SceneWalkInput {
  id: string;
  walker: { id: string; displayName: string };
  dogIds: string[];
  startedAt: string;
  tooLong?: boolean;
}

export interface SceneAlertInput {
  id: string;
  severity: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  sceneKey: string | null;
  dogId: string | null;
}

export interface SceneDataInput {
  locations: SceneLocationInput[];
  dogs: SceneDogInput[];
  walks: SceneWalkInput[];
  alerts: SceneAlertInput[];
}

export type SceneFilter = 'ALL' | 'ON_WALK' | 'IN_BOX' | 'ATTENTION';

export type SceneMode = 'overview' | 'boxes' | 'walks' | 'vet' | 'dining';

export type ScenePick =
  | { kind: 'dog'; id: string }
  | { kind: 'walker'; id: string; walkId: string }
  | { kind: 'location'; id: string | null; sceneKey: string; code: string | null }
  | { kind: 'building'; id: string; sceneKey: string; buildingKind: BuildingKind };

export type SceneEventMap = {
  select: ScenePick | null;
  hover: ScenePick | null;
  ready: { ms: number };
  error: { message: string };
  labelClick: { kind: string; id: string };
};

export interface SceneOptions {
  manifest?: SceneManifest;
  /** Limita el devicePixelRatio (rendimiento). */
  maxPixelRatio?: number;
  /** Calidad: `auto` detecta dispositivos modestos. */
  quality?: 'auto' | 'high' | 'low';
  /** Desactiva animaciones (prefers-reduced-motion se respeta automáticamente). */
  reducedMotion?: boolean;
  /** Muestra etiquetas HTML flotantes. */
  labels?: boolean;
  /** Controles táctiles tipo mapa (un dedo desplaza). */
  touchMapControls?: boolean;
  initialMode?: SceneMode;
  /** Textos traducidos (por defecto, castellano). */
  strings?: Partial<import('./strings.js').SceneStrings>;
}

export interface SceneStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  fps: number;
  quality: 'high' | 'low';
}
