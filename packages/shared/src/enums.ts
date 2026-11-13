/** Estados administrativos del perro (el estado de paseo es derivado, nunca un campo manual). */
export const DogStatus = {
  PRESENT: 'PRESENT',
  UNAVAILABLE: 'UNAVAILABLE',
  LEFT: 'LEFT',
  ADOPTED: 'ADOPTED',
} as const;
export type DogStatus = (typeof DogStatus)[keyof typeof DogStatus];

export const WalkStatus = {
  ACTIVE: 'ACTIVE',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  CORRECTION_REQUIRED: 'CORRECTION_REQUIRED',
} as const;
export type WalkStatus = (typeof WalkStatus)[keyof typeof WalkStatus];

export const Role = {
  ADMIN: 'ADMIN',
  COORDINATOR: 'COORDINATOR',
  WALKER_CMS: 'WALKER_CMS',
  VOLUNTEER: 'VOLUNTEER',
  ETHOLOGY: 'ETHOLOGY',
  VET: 'VET',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const LocationType = {
  BOX: 'BOX',
  VET: 'VET',
  DINING: 'DINING',
  YARD: 'YARD',
  OTHER: 'OTHER',
} as const;
export type LocationType = (typeof LocationType)[keyof typeof LocationType];

export const Severity = {
  INFO: 'INFO',
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
} as const;
export type Severity = (typeof Severity)[keyof typeof Severity];

export const AlertState = {
  OPEN: 'OPEN',
  ACKNOWLEDGED: 'ACKNOWLEDGED',
  RESOLVED: 'RESOLVED',
} as const;
export type AlertState = (typeof AlertState)[keyof typeof AlertState];

export const AlertKind = {
  DAYS_WITHOUT_WALK: 'DAYS_WITHOUT_WALK',
  WALK_TOO_LONG: 'WALK_TOO_LONG',
  VET_PENDING: 'VET_PENDING',
  INCIDENT: 'INCIDENT',
  MANUAL: 'MANUAL',
  SYNC_CONFLICT: 'SYNC_CONFLICT',
  MEAL_MISSED: 'MEAL_MISSED',
} as const;
export type AlertKind = (typeof AlertKind)[keyof typeof AlertKind];

/** Columnas del tablero «Seguimientos». */
export const TrackingStage = {
  TODO: 'TODO',
  IN_PROGRESS: 'IN_PROGRESS',
  WAITING: 'WAITING',
  DONE: 'DONE',
} as const;
export type TrackingStage = (typeof TrackingStage)[keyof typeof TrackingStage];
export const TRACKING_STAGES: readonly TrackingStage[] = ['TODO', 'IN_PROGRESS', 'WAITING', 'DONE'];

export const VetNoticeStatus = {
  PENDING: 'PENDING',
  ACKNOWLEDGED: 'ACKNOWLEDGED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type VetNoticeStatus = (typeof VetNoticeStatus)[keyof typeof VetNoticeStatus];

export const MealShift = {
  MORNING: 'MORNING',
  MIDDAY: 'MIDDAY',
  EVENING: 'EVENING',
} as const;
export type MealShift = (typeof MealShift)[keyof typeof MealShift];

export const FeedingIntake = {
  ALL: 'ALL',
  PARTIAL: 'PARTIAL',
  NONE: 'NONE',
} as const;
export type FeedingIntake = (typeof FeedingIntake)[keyof typeof FeedingIntake];

export const InventoryArea = {
  VET: 'VET',
  DINING: 'DINING',
} as const;
export type InventoryArea = (typeof InventoryArea)[keyof typeof InventoryArea];

/** Motivos de movimiento de inventario (FEEDING y DOSE los genera el sistema). */
export const InventoryReason = {
  IN: 'IN',
  USE: 'USE',
  ADJUST: 'ADJUST',
  EXPIRED: 'EXPIRED',
  FEEDING: 'FEEDING',
  DOSE: 'DOSE',
} as const;
export type InventoryReason = (typeof InventoryReason)[keyof typeof InventoryReason];

/** Tipos de incidencia que, por defecto, se marcan como «requiere veterinario». */
export const VET_INCIDENT_TYPES: readonly string[] = ['Lesión o salud observada', 'Mordedura', 'Pelea'];

export const IncidentStatus = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  RESOLVED: 'RESOLVED',
} as const;
export type IncidentStatus = (typeof IncidentStatus)[keyof typeof IncidentStatus];

export const Relieved = { YES: 'YES', NO: 'NO', UNKNOWN: 'UNKNOWN' } as const;
export type Relieved = (typeof Relieved)[keyof typeof Relieved];

export const RestrictionKind = {
  /** Solo personas con un rol concreto pueden sacarlo. */
  ROLE_REQUIRED: 'ROLE_REQUIRED',
  /** Solo una persona concreta puede sacarlo. */
  SPECIFIC_USER: 'SPECIFIC_USER',
  /** Requiere autorización individual vigente (antiguo «AUTO/AUTORIZADO»). */
  AUTHORIZATION_REQUIRED: 'AUTHORIZATION_REQUIRED',
  /** No sale en pareja / grupo. */
  NO_GROUP_WALK: 'NO_GROUP_WALK',
} as const;
export type RestrictionKind = (typeof RestrictionKind)[keyof typeof RestrictionKind];

/** Estado visual derivado para la escena 3D (§7.2). */
export const SceneDogState = {
  IN_BOX: 'IN_BOX',
  ON_WALK: 'ON_WALK',
  UNAVAILABLE: 'UNAVAILABLE',
  NEEDS_ATTENTION: 'NEEDS_ATTENTION',
  VET_PENDING: 'VET_PENDING',
} as const;
export type SceneDogState = (typeof SceneDogState)[keyof typeof SceneDogState];

export const SyncOpStatus = {
  APPLIED: 'APPLIED',
  DUPLICATE: 'DUPLICATE',
  REJECTED: 'REJECTED',
  CONFLICT: 'CONFLICT',
} as const;
export type SyncOpStatus = (typeof SyncOpStatus)[keyof typeof SyncOpStatus];

export const SyncOpType = {
  WALK_START: 'WALK_START',
  WALK_COMPLETE: 'WALK_COMPLETE',
  INCIDENT_CREATE: 'INCIDENT_CREATE',
} as const;
export type SyncOpType = (typeof SyncOpType)[keyof typeof SyncOpType];
