/**
 * Contratos públicos de la API v1 (transporte JSON, fechas ISO 8601 UTC).
 * Nunca exponer tipos de Prisma al frontend: estos DTOs son la frontera.
 */
import type { CleaningStatus, CenterSettings, WalkAgeColor } from './center-settings.js';
import type {
  AlertKind,
  AlertState,
  DogStatus,
  IncidentStatus,
  LocationType,
  FeedingIntake,
  InventoryArea,
  MealShift,
  Relieved,
  RestrictionKind,
  Role,
  SceneDogState,
  TrackingStage,
  Severity,
  SyncOpStatus,
  SyncOpType,
  VetNoticeStatus,
  WalkStatus,
} from './enums.js';
import type { Permission } from './permissions.js';
import type { PolicyDecision } from './walk-policy.js';

export interface ApiMeta {
  requestId: string;
  serverTime: string;
  nextCursor?: string | null;
}
export interface ApiEnvelope<T> {
  data: T;
  meta: ApiMeta;
}
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown; requestId: string };
}

export interface UserSummaryDto {
  id: string;
  displayName: string;
  photoUrl?: string | null;
}

export interface MembershipDto {
  centerId: string;
  centerName: string;
  centerSlug: string;
  roles: Role[];
  permissions: Permission[];
}

export interface MeDto {
  user: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string | null;
    photoUrl: string | null;
  };
  memberships: MembershipDto[];
  csrfToken: string;
}

export interface CenterDto {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  settings: CenterSettings;
}

/** Persona elegible en el selector de usuarios del login de una tablet registrada. */
export interface LoginRosterUserDto {
  username: string;
  displayName: string;
  photoUrl: string | null;
}

/** Respuesta pública del selector de usuarios (`enabled: false` → la tablet pide escribir el usuario). */
export interface LoginRosterDto {
  enabled: boolean;
  users: LoginRosterUserDto[];
}

export interface LocationDto {
  id: string;
  code: string;
  name: string;
  type: LocationType;
  sceneKey: string | null;
  active: boolean;
  dogIds: string[];
  /** Estado de limpieza (boxes y dependencias). */
  cleaning?: CleaningSummaryDto | null;
  /** Días entre limpiezas propios; `null` = el del centro. */
  cleaningIntervalDays?: number | null;
}

export interface CleaningSummaryDto {
  /** Intervalo propio de la ubicación; `null` = usa el del centro. */
  intervalDays: number | null;
  /** Intervalo aplicado (propio o del centro). */
  effectiveIntervalDays: number;
  lastCleanedAt: string | null;
  nextDue: string | null;
  daysLeft: number | null;
  status: CleaningStatus;
}

export interface CleaningRecordDto {
  id: string;
  cleanedAt: string;
  cleanedBy: { id: string; displayName: string } | null;
  note: string | null;
}

export interface CleaningDetailDto {
  locationId: string;
  code: string;
  name: string;
  type: LocationType;
  summary: CleaningSummaryDto;
  records: CleaningRecordDto[];
}

export interface WalkAgeDto {
  days: number | null;
  color: WalkAgeColor | null;
  hex: string | null;
  label: string;
}

export interface DogFlagsDto {
  hasRestrictions: boolean;
  hasPendingVetNotice: boolean;
  hasOpenAlert: boolean;
  needsCodeReview: boolean;
}

export interface DogListItemDto {
  id: string;
  name: string;
  externalCode: string | null;
  boxCode: string | null;
  locationId: string | null;
  status: DogStatus;
  isGpp: boolean;
  needsEarlyWalk: boolean;
  photoUrl: string | null;
  walkAge: WalkAgeDto;
  activeWalkId: string | null;
  sceneState: SceneDogState;
  flags: DogFlagsDto;
  version: number;
}

export interface DogRestrictionDto {
  id: string;
  kind: RestrictionKind;
  requiredRole: Role | null;
  specificUser: UserSummaryDto | null;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
}

export interface DogHandlingDto {
  muzzleSize: string | null;
  equipment: string | null;
  handlingNote: string | null;
  restrictions: DogRestrictionDto[];
}

export interface DogAuthorizationDto {
  id: string;
  user: UserSummaryDto;
  grantedBy: UserSummaryDto;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  scope: string;
  active: boolean;
}

export interface MovementDto {
  id: string;
  locationCode: string;
  locationName: string;
  validFrom: string;
  validTo: string | null;
  changedBy: UserSummaryDto | null;
}

export interface DogDetailDto extends DogListItemDto {
  suriId: string | null;
  breed: string | null;
  sex: 'M' | 'F' | null;
  birthDate: string | null;
  weightKg: number | null;
  /** Dieta especial (indicación operativa del comedor). */
  dietNote: string | null;
  /** Plan de alimentación. */
  foodItem: { id: string; name: string } | null;
  rationGrams: number | null;
  mealShifts: MealShift[];
  lastWalkEndedAt: string | null;
  /** Solo con permiso `dog.read.handling`. */
  handling?: DogHandlingDto;
  /** Solo con permiso `dog.read.health`. */
  vetNotices?: VetNoticeDto[];
  /** Solo con permiso `authorization.grant` o `walk.read.all`. */
  authorizations?: DogAuthorizationDto[];
  movements?: MovementDto[];
  pairedDogs: { id: string; name: string; boxCode: string | null }[];
  activeWalk: WalkGroupDto | null;
  /** Alertas no resueltas del perro visibles para quien consulta (más graves primero): explican el «Necesita atención». */
  openAlerts: AlertDto[];
  /** Alertas abiertas que existen pero no son visibles para este rol (p. ej. incidencias no asignadas). */
  hiddenAlertCount: number;
}

export interface DailyBoardItemDto extends DogListItemDto {
  priorityRank: number;
}

export interface DailyBoardDto {
  date: string;
  timezone: string;
  settings: Pick<CenterSettings, 'walkAgeBands' | 'targetWalkMinutes'>;
  items: DailyBoardItemDto[];
  totals: { total: number; walkedToday: number; onWalk: number; pending: number; earlyWalk: number };
}

export interface WalkDogDto {
  dogId: string;
  name: string;
  boxCode: string | null;
  photoUrl: string | null;
  relieved: Relieved | null;
  notes: string | null;
}

export interface WalkGroupDto {
  id: string;
  centerId: string;
  walker: UserSummaryDto;
  status: WalkStatus;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number;
  durationCheck: 'SHORT' | 'OK' | 'LONG';
  dogs: WalkDogDto[];
  correctionReason: string | null;
  version: number;
}

export interface StartWalkRequest {
  clientOperationId: string;
  deviceId?: string;
  dogIds: string[];
  startedAtClient?: string;
  clientTimezone?: string;
  /** Confirmación explícita de avisos `confirm` (queda auditada). */
  confirmWarnings?: boolean;
}

export interface StartWalkResponse {
  walk: WalkGroupDto;
  decisions: PolicyDecision[];
}

export interface CompleteWalkRequest {
  clientOperationId: string;
  endedAtClient?: string;
  dogResults: { dogId: string; relieved: Relieved; notes?: string }[];
}

export interface CorrectWalkRequest {
  reason: string;
  startedAt?: string;
  endedAt?: string;
  status?: 'COMPLETED' | 'CANCELLED';
}

export interface AlertDto {
  id: string;
  kind: AlertKind;
  severity: Severity;
  title: string;
  description: string | null;
  entityType: string;
  entityId: string;
  dogId: string | null;
  sceneKey: string | null;
  state: AlertState;
  createdAt: string;
  assignedTo: UserSummaryDto | null;
  resolvedAt: string | null;
  /** Quién marcó la alerta como resuelta (`null` si se cerró automáticamente). */
  resolvedBy: UserSummaryDto | null;
  /** Nota escrita al resolverla. */
  resolutionNote: string | null;
  /** Tarea del tablero «Seguimientos» creada para esta alerta (si existe). */
  tracking: { id: string; stage: TrackingStage } | null;
}

export interface TrackingNoteDto {
  id: string;
  author: UserSummaryDto | null;
  /** Texto libre; `null` en entradas automáticas de cambio de columna. */
  body: string | null;
  /** Columna destino si la entrada registra un movimiento. */
  toStage: TrackingStage | null;
  createdAt: string;
}

export interface TrackingTaskDto {
  id: string;
  alertId: string;
  stage: TrackingStage;
  position: number;
  title: string;
  description: string | null;
  severity: Severity;
  kind: AlertKind;
  alertState: AlertState;
  dogId: string | null;
  dogName: string | null;
  sceneKey: string | null;
  assignedTo: UserSummaryDto | null;
  createdBy: UserSummaryDto | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  notes: TrackingNoteDto[];
}

export interface VetNoticeDto {
  id: string;
  dogId: string;
  dogName: string;
  boxCode: string | null;
  requestedBy: UserSummaryDto;
  requestedAt: string;
  dueAfterWalk: boolean;
  status: VetNoticeStatus;
  fulfilledBy: UserSummaryDto | null;
  fulfilledAt: string | null;
  note: string | null;
}

/** Ración registrada de un perro en un turno. */
export interface FeedingRecordDto {
  id: string;
  dogId: string;
  dogName: string;
  boxCode: string | null;
  day: string;
  shift: MealShift;
  servedAt: string;
  servedBy: UserSummaryDto;
  specialDiet: boolean;
  note: string | null;
  grams: number | null;
  /** Consumo observado tras servir; `null` = aún sin comprobar. */
  intake: FeedingIntake | null;
  intakeAt: string | null;
}

/** Perro del turno de comedor con su estado de ración. */
export interface FeedingDogDto {
  dogId: string;
  name: string;
  boxCode: string | null;
  locationSceneKey: string | null;
  photoUrl: string | null;
  sceneState: SceneDogState;
  /** Dieta especial; `null` = ración estándar. */
  dietNote: string | null;
  food: { id: string; name: string; unit: string } | null;
  rationGrams: number | null;
  mealShifts: MealShift[];
  record: FeedingRecordDto | null;
}

export interface FeedingBoardDto {
  date: string;
  shift: MealShift;
  /** Turno en curso según la hora local del centro. */
  currentShift: MealShift;
  timezone: string;
  dogs: FeedingDogDto[];
}

/* ------------------------------------------------ cuidados veterinarios */

/** Campos sanitarios (`medication`, `dose`, `instructions`…) solo con `dog.read.health`; si no, `null`. */
export interface MedicationPlanDto {
  id: string;
  dogId: string;
  dogName: string;
  boxCode: string | null;
  medication: string | null;
  dose: string | null;
  times: string[];
  withFood: boolean;
  instructions: string | null;
  startDate: string;
  endDate: string | null;
  active: boolean;
  item: { id: string; name: string; unit: string } | null;
  doseAmount: number | null;
  createdBy: UserSummaryDto;
}

export type DoseState = 'GIVEN' | 'SKIPPED' | 'OVERDUE' | 'DUE' | 'UPCOMING';

export interface DoseSlotDto {
  planId: string;
  dogId: string;
  dogName: string;
  boxCode: string | null;
  slot: string;
  medication: string | null;
  dose: string | null;
  withFood: boolean;
  state: DoseState;
  record: {
    id: string;
    status: 'GIVEN' | 'SKIPPED';
    recordedAt: string;
    recordedBy: UserSummaryDto;
    note: string | null;
  } | null;
}

export interface VetFollowUpDto {
  id: string;
  dogId: string;
  dogName: string;
  boxCode: string | null;
  title: string | null;
  detail: string | null;
  dueDate: string;
  status: 'OPEN' | 'DONE' | 'CANCELLED';
  incidentId: string | null;
  createdBy: UserSummaryDto;
  doneBy: UserSummaryDto | null;
  doneAt: string | null;
  outcome: string | null;
}

/** Agenda veterinaria de un día: tomas, incidencias por revisar, seguimientos y avisos. */
export interface VetAgendaDto {
  date: string;
  /** Hora local del centro «HH:MM» (para calcular tomas atrasadas). */
  now: string;
  canSeeHealth: boolean;
  doses: DoseSlotDto[];
  incidents: IncidentDto[];
  followUps: VetFollowUpDto[];
  notices: VetNoticeDto[];
  lowStock: number;
}

/** Cuidados y alimentación de un perro (ficha). Textos sanitarios solo con `dog.read.health`. */
export interface DogCareDto {
  canSeeHealth: boolean;
  date: string;
  /** Tomas de hoy. */
  doses: DoseSlotDto[];
  /** Pautas activas y las últimas finalizadas. */
  plans: MedicationPlanDto[];
  followUps: VetFollowUpDto[];
  /** Incidencias que requieren (o requirieron) veterinario. */
  incidents: IncidentDto[];
  /** Raciones de los últimos 14 días. */
  feeding: FeedingRecordDto[];
}

/* ------------------------------------------------------------ inventario */

export interface InventoryItemDto {
  id: string;
  area: InventoryArea;
  name: string;
  category: string | null;
  unit: string;
  quantity: number;
  minQuantity: number | null;
  expiresAt: string | null;
  place: string | null;
  notes: string | null;
  low: boolean;
  expired: boolean;
  expiringSoon: boolean;
  /** Comida: consumo diario previsto según los planes (en la unidad del artículo) y días de stock. */
  dailyUse: number | null;
  daysLeft: number | null;
  dogsUsing: number;
}

export interface InventoryMovementDto {
  id: string;
  delta: number;
  reason: string;
  note: string | null;
  createdBy: UserSummaryDto;
  createdAt: string;
}

export interface IncidentDto {
  id: string;
  type: string;
  severity: Severity;
  description: string;
  status: IncidentStatus;
  dogId: string | null;
  dogName: string | null;
  walkGroupId: string | null;
  reportedBy: UserSummaryDto;
  assignedTo: UserSummaryDto | null;
  occurredAt: string;
  resolvedAt: string | null;
  /** Requiere revisión veterinaria. */
  needsVet: boolean;
  vetReviewedAt: string | null;
  vetReviewedBy: UserSummaryDto | null;
  /** Resultado de la revisión: solo con `dog.read.health`. */
  vetOutcome: string | null;
  /** Nº de evidencias (fotos y vídeos) adjuntas; solo en el listado de incidencias del centro. */
  evidenceCount?: number;
}

/** Evidencia (foto o vídeo) de una incidencia, guardada en MinIO (URLs firmadas de corta duración). */
export interface IncidentEvidenceDto {
  id: string;
  kind: 'IMAGE' | 'VIDEO';
  mimeType: string;
  size: number;
  /** Miniatura WebP (solo fotos). */
  thumbUrl: string | null;
  fullUrl: string;
  /** Pie de foto opcional escrito al adjuntarla. */
  caption: string | null;
  uploadedBy: UserSummaryDto | null;
  createdAt: string;
}

/**
 * Historial operativo de un perro: incidencias, alertas y avisos veterinarios a lo largo del
 * tiempo (abiertos y cerrados), con la misma visibilidad por rol que sus listados de centro.
 */
export interface DogHistoryDto {
  incidents: IncidentDto[];
  /** Alertas del perro salvo `INCIDENT` y `VET_PENDING` (ya figuran como incidencia o aviso). */
  alerts: AlertDto[];
  /** Avisos veterinarios; la nota solo con `dog.read.health`. */
  vetNotices: VetNoticeDto[];
  /** Registros que existen pero no son visibles para este rol. */
  hiddenCount: number;
}

export interface DashboardSummaryDto {
  dogsPresent: number;
  dogsWalkedToday: number;
  dogsOnWalk: number;
  activeWalkers: number;
  dogsOverdue: number;
  openAlerts: number;
  criticalAlerts: number;
  pendingVetNotices: number;
  openIncidents: number;
  avgWalkMinutesToday: number | null;
}

/** Instantánea completa para la escena 3D del centro. */
export interface SceneSnapshotDto {
  centerId: string;
  generatedAt: string;
  locations: {
    id: string;
    code: string;
    name: string;
    type: LocationType;
    sceneKey: string | null;
    /** Fecha de limpieza pasada sin registrar limpieza. */
    needsCleaning: boolean;
  }[];
  dogs: {
    id: string;
    name: string;
    boxCode: string | null;
    locationId: string | null;
    locationSceneKey: string | null;
    sceneState: SceneDogState;
    photoUrl: string | null;
    isGpp: boolean;
    /** Aviso de lesión o salud: incidencia que requiere veterinario, aviso veterinario pendiente o medicación en curso. */
    healthWarning: boolean;
    /** Turnos de comida ya pasados hoy (hora local del centro) sin ración registrada. */
    missedMeals: MealShift[];
    /** Alerta «Días sin paseo» abierta para el perro. */
    walkOverdue: boolean;
  }[];
  walks: { id: string; walker: UserSummaryDto; dogIds: string[]; startedAt: string; tooLong: boolean }[];
  alerts: AlertDto[];
}

export type RealtimeEventType =
  | 'dog.updated'
  | 'walk.started'
  | 'walk.completed'
  | 'walk.corrected'
  | 'alert.created'
  | 'alert.resolved'
  | 'incident.updated'
  | 'tracking.updated'
  | 'location.changed'
  | 'vet.updated'
  | 'feeding.updated'
  | 'care.updated'
  | 'inventory.updated'
  | 'sync.status';

export interface RealtimeEvent {
  eventId: string;
  type: RealtimeEventType;
  centerId: string;
  entityId: string;
  version: number;
  occurredAt: string;
}

export interface SyncOperationDto {
  id: string;
  opType: SyncOpType;
  centerId: string;
  deviceId: string;
  clientCreatedAt: string;
  /** Para WALK_COMPLETE dentro del mismo lote: id de operación WALK_START de la que depende. */
  dependsOn?: string | null;
  baseVersion?: number | null;
  payload: Record<string, unknown>;
}

export interface SyncOperationResultDto {
  id: string;
  status: SyncOpStatus;
  entityId: string | null;
  version: number | null;
  error?: { code: string; message: string } | null;
}

export interface SyncBatchResponse {
  results: SyncOperationResultDto[];
  serverTime: string;
}

export interface AuthSnapshotDto {
  centerId: string;
  userId: string;
  issuedAt: string;
  expiresAt: string;
  roles: Role[];
  gppLicenses: { validFrom: string; expiresAt: string }[];
  authorizations: { dogId: string; grantedAt: string; expiresAt: string | null }[];
}

export interface FieldCatalogDto {
  center: CenterDto;
  dogs: (DogListItemDto & {
    restrictions: { kind: RestrictionKind; requiredRole: Role | null; specificUserId: string | null }[];
    handlingSummary: string | null;
  })[];
  locations: LocationDto[];
  activeWalks: WalkGroupDto[];
  snapshot: AuthSnapshotDto;
  cursor: string;
}

export interface UserListItemDto {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  status: string;
  roles: Role[];
  photoUrl: string | null;
  hasValidGppLicense: boolean;
  walksLast30d: number;
  onWalk: boolean;
}

export interface UserDetailDto extends UserListItemDto {
  firstName: string;
  lastName: string;
  createdAt: string;
  gppLicenses: {
    id: string;
    licenseRef: string | null;
    validFrom: string;
    expiresAt: string;
    verifiedBy: UserSummaryDto;
  }[];
  authorizations: {
    id: string;
    dogId: string;
    dogName: string;
    boxCode: string | null;
    grantedAt: string;
    expiresAt: string | null;
    active: boolean;
  }[];
  recentWalks: WalkGroupDto[];
  incidents: IncidentDto[];
  permissions: Permission[];
}

export interface RegistrationRequestDto {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string | null;
  requestedRole: Role;
  state: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export interface WalkReportRowDto {
  dogId: string;
  dogName: string;
  boxCode: string | null;
  walks: number;
  totalMinutes: number;
  avgMinutes: number | null;
  lastWalkEndedAt: string | null;
  daysSinceLastWalk: number | null;
}

export interface WalkReportDto {
  from: string;
  to: string;
  totals: {
    walks: number;
    dogsWalked: number;
    avgMinutes: number | null;
    medianMinutes: number | null;
    volunteerHours: number;
    incidents: number;
  };
  byDog: WalkReportRowDto[];
  byWalker: { userId: string; displayName: string; walks: number; minutes: number }[];
  byDay: { date: string; walks: number; minutes: number }[];
}
