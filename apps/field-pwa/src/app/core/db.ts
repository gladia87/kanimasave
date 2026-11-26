import Dexie, { type Table } from 'dexie';
import type {
  AuthSnapshotDto,
  CenterDto,
  FieldCatalogDto,
  LocationDto,
  Relieved,
  SyncOpType,
} from '@kanimasave/shared';

export type LocalDog = FieldCatalogDto['dogs'][number] & { centerId: string };

export interface LocalWalk {
  id: string;
  centerId: string;
  walkerId: string;
  walkerName: string;
  dogs: { dogId: string; name: string; boxCode: string | null }[];
  startedAt: string;
  /** `pending` = aún no confirmado por el servidor; `synced` = confirmado. */
  sync: 'pending' | 'synced' | 'rejected';
  /** Cerrado localmente, pendiente de enviar el cierre. */
  closing?: boolean;
}

export type OpState = 'PENDING' | 'SENDING' | 'NEEDS_ATTENTION';

export interface PendingOp {
  id: string;
  seq: number;
  opType: SyncOpType;
  centerId: string;
  deviceId: string;
  actorId: string;
  actorName: string;
  clientCreatedAt: string;
  dependsOn: string | null;
  payload: Record<string, unknown>;
  state: OpState;
  attempts: number;
  lastError: { code: string; message: string } | null;
}

/**
 * Evidencia (foto) de una incidencia guardada en la tablet hasta subirla. Se vincula a la
 * operación `INCIDENT_CREATE` (`opId`) y, cuando el servidor la aplica, al id real (`incidentId`).
 */
export interface LocalEvidence {
  id: string;
  centerId: string;
  actorId: string;
  opId: string | null;
  incidentId: string | null;
  blob: Blob;
  mimeType: string;
  /** Pie de foto opcional. */
  caption?: string | null;
  createdAt: string;
  state: 'PENDING' | 'NEEDS_ATTENTION';
  attempts: number;
  lastError: { code: string; message: string } | null;
}

export interface SessionMeta {
  key: 'session';
  userId: string;
  username: string;
  displayName: string;
  centerId: string;
  centerName: string;
  roles: string[];
  permissions: string[];
  verifiedAt: string;
  /** Hasta cuándo puede operar sin conexión (instantánea de permisos). */
  offlineUntil: string;
  loggedOut: boolean;
}

export interface DeviceMeta {
  key: 'device';
  deviceId: string;
  centerId: string;
  label: string;
}

export interface CompletedLocal {
  walkId: string;
  results: { dogId: string; relieved: Relieved; notes?: string }[];
}

/**
 * Almacenamiento local (§6.2). NO guarda contraseñas ni campos restringidos (el servidor ya los
 * filtra por rol en el catálogo). Se borra al revocar el dispositivo o cambiar de centro.
 */
export class KanimaSaveDB extends Dexie {
  dogs!: Table<LocalDog, string>;
  locations!: Table<LocationDto & { centerId: string }, string>;
  snapshots!: Table<AuthSnapshotDto & { key: string }, string>;
  activeWalks!: Table<LocalWalk, string>;
  pendingOps!: Table<PendingOp, string>;
  kv!: Table<{ key: string; value: unknown }, string>;
  meta!: Table<SessionMeta | DeviceMeta, string>;
  photos!: Table<{ dogId: string; blob: Blob; cachedAt: string }, string>;
  centers!: Table<CenterDto, string>;
  evidence!: Table<LocalEvidence, string>;

  constructor() {
    super('kanimasave-field');
    this.version(1).stores({
      dogs: 'id, centerId, boxCode, name',
      locations: 'id, centerId',
      snapshots: 'key',
      activeWalks: 'id, centerId, walkerId, sync',
      pendingOps: 'id, seq, actorId, centerId, state',
      kv: 'key',
      meta: 'key',
      photos: 'dogId',
      centers: 'id',
    });
    this.version(2).stores({ evidence: 'id, opId, incidentId, actorId, centerId, state' });
  }
}

export const db = new KanimaSaveDB();

let seqCounter = 0;
/** Secuencia monótona para preservar el orden causal de la cola. */
export function nextSeq(): number {
  seqCounter = (seqCounter + 1) % 1000;
  return Date.now() * 1000 + seqCounter;
}

/** Pide almacenamiento persistente (no garantiza que el sistema no lo expulse). */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
