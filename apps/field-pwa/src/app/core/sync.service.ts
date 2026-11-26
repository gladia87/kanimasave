import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { SyncBatchResponse } from '@kanimasave/shared';
import { ApiError, api } from './api';
import { db, type LocalEvidence, type PendingOp } from './db';
import { FieldStore } from './field-store.service';
import { Network } from './network.service';
import { Session } from './session.service';

export type SyncStatus = 'offline' | 'pending' | 'syncing' | 'synced' | 'attention';

/** Los cinco estados visibles exigidos (§6.1); su texto está en el catálogo (`sync.<estado>`). */
export const SYNC_STATUSES: readonly SyncStatus[] = [
  'offline',
  'pending',
  'syncing',
  'synced',
  'attention',
];

/** Último error de sincronización: código estable (se traduce en la vista) y texto de respaldo. */
export interface SyncError {
  code: string;
  message: string;
}

const BATCH = 50;

/**
 * Motor de sincronización propio (§6.1): al arrancar, al recuperar red, al volver a primer plano,
 * tras cada acción y manualmente. Backoff exponencial con jitter, timeout y orden causal.
 * Solo envía operaciones de la persona con sesión: la cola de otras personas queda atribuida a ellas.
 */
@Injectable({ providedIn: 'root' })
export class SyncEngine {
  private readonly network = inject(Network);
  private readonly session = inject(Session);
  private readonly store = inject(FieldStore);
  readonly ops = signal<PendingOp[]>([]);
  readonly evidence = signal<LocalEvidence[]>([]);
  readonly running = signal(false);
  readonly lastSyncAt = signal<string | null>(null);
  readonly lastError = signal<SyncError | null>(null);
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  /** Un único reintento inmediato tras recuperar el token CSRF (evita bucles). */
  private csrfRetried = false;

  readonly mine = computed(() =>
    this.ops().filter((o) => o.actorId === this.session.meta()?.userId),
  );
  readonly attention = computed(() => this.mine().filter((o) => o.state === 'NEEDS_ATTENTION'));
  readonly others = computed(() =>
    this.ops().filter((o) => o.actorId !== this.session.meta()?.userId),
  );
  /** Evidencias (fotos y vídeos de incidencias) de la persona con sesión pendientes de subir. */
  readonly evidenceMine = computed(() =>
    this.evidence().filter((e) => e.actorId === this.session.meta()?.userId),
  );
  readonly evidenceAttention = computed(() =>
    this.evidenceMine().filter((e) => e.state === 'NEEDS_ATTENTION'),
  );
  /** Total pendiente de enviar: operaciones + evidencias. */
  readonly pendingCount = computed(() => this.mine().length + this.evidenceMine().length);
  readonly status = computed<SyncStatus>(() => {
    if (this.attention().length || this.evidenceAttention().length) return 'attention';
    if (this.running()) return 'syncing';
    if (!this.network.online()) return 'offline';
    return this.pendingCount() ? 'pending' : 'synced';
  });

  constructor() {
    this.network.onReconnect(() => void this.run());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.run();
    });
    setInterval(() => void this.run(), 60_000);
    effect(() => {
      this.store.queueChanged();
      untracked(() => void this.refresh().then(() => this.run()));
    });
  }

  async refresh(): Promise<void> {
    const [ops, ev] = await Promise.all([
      db.pendingOps.orderBy('seq').toArray(),
      db.evidence.toArray(),
    ]);
    this.ops.set(ops);
    this.evidence.set(ev.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  }

  async run(): Promise<void> {
    if (this.running()) return;
    const meta = this.session.meta();
    const device = this.session.device();
    await this.refresh();
    if (!meta || !device || meta.loggedOut) return;
    if (!this.network.online() && !(await this.network.check())) return;
    this.running.set(true);
    try {
      for (;;) {
        const batch = (await db.pendingOps.orderBy('seq').toArray())
          .filter(
            (o) =>
              o.actorId === meta.userId &&
              o.centerId === meta.centerId &&
              o.state !== 'NEEDS_ATTENTION',
          )
          .slice(0, BATCH);
        if (!batch.length) break;
        const res = await api<SyncBatchResponse>('/sync/batch', {
          method: 'POST',
          timeoutMs: 20_000,
          body: {
            centerId: meta.centerId,
            deviceId: device.deviceId,
            operations: batch.map((o) => ({
              id: o.id,
              opType: o.opType,
              centerId: o.centerId,
              deviceId: o.deviceId,
              clientCreatedAt: o.clientCreatedAt,
              dependsOn: o.dependsOn,
              payload: o.payload,
            })),
          },
        });
        await this.applyResults(batch, res);
        if (batch.length < BATCH) break;
      }
      await this.uploadEvidence(meta.userId, meta.centerId);
      this.failures = 0;
      this.csrfRetried = false;
      this.lastError.set(null);
      this.lastSyncAt.set(new Date().toISOString());
      await this.store.downloadCatalog().catch(() => undefined);
      await this.store.refreshIncidents().catch(() => undefined);
    } catch (e) {
      const err = e as ApiError;
      // Token CSRF desfasado respecto a la cookie (p. ej. la sesión se renovó en otra pestaña):
      // se vuelve a pedir la sesión y se reintenta enseguida en lugar de quedar atascado.
      if (err.code === 'CSRF_INVALID' && !this.csrfRetried) {
        this.csrfRetried = true;
        const recovered = await this.session
          .refreshMe(meta.centerId)
          .then(() => true)
          .catch(() => false);
        if (recovered) {
          setTimeout(() => void this.run(), 0); // tras el `finally` que libera `running`
          return;
        }
      }
      if (err.status === 401)
        this.lastError.set({ code: 'SYNC_SESSION_EXPIRED', message: err.message });
      else if (err.code === 'DEVICE_NOT_AUTHORIZED')
        this.lastError.set({ code: 'SYNC_DEVICE_REVOKED', message: err.message });
      else this.lastError.set({ code: err.code ?? 'UNKNOWN', message: err.message });
      this.scheduleRetry();
    } finally {
      this.running.set(false);
      await this.refresh();
      await this.store.loadLocal();
    }
  }

  private async applyResults(batch: PendingOp[], res: SyncBatchResponse): Promise<void> {
    const byId = new Map(batch.map((o) => [o.id, o]));
    await db.transaction('rw', [db.pendingOps, db.activeWalks, db.evidence], async () => {
      for (const r of res.results) {
        const op = byId.get(r.id);
        if (!op) continue;
        const walkId = op.payload['walkId'] as string | undefined;
        if (r.status === 'APPLIED' || r.status === 'DUPLICATE') {
          await db.pendingOps.delete(op.id);
          // Las fotos de la incidencia pasan a apuntar a su id real para poder subirlas.
          if (op.opType === 'INCIDENT_CREATE' && r.entityId)
            await db.evidence.where('opId').equals(op.id).modify({ incidentId: r.entityId });
          if (op.opType === 'WALK_START' && walkId)
            await db.activeWalks.update(walkId, { sync: 'synced' });
          if (op.opType === 'WALK_COMPLETE' && walkId) await db.activeWalks.delete(walkId);
        } else {
          // CONFLICT / REJECTED: no se sobrescribe nada; queda para revisión supervisada.
          await db.pendingOps.update(op.id, {
            state: 'NEEDS_ATTENTION',
            attempts: op.attempts + 1,
            lastError: r.error ?? { code: r.status, message: r.status },
          });
          if (op.opType === 'WALK_START' && walkId)
            await db.activeWalks.update(walkId, { sync: 'rejected' });
        }
      }
    });
  }

  /**
   * Sube las evidencias cuya incidencia ya existe en el servidor: prepare → PUT firmado → complete.
   * Un rechazo de la API (formato, tamaño, permiso, límite) la deja «requiere intervención»;
   * un fallo de red o del servidor se reintenta con el backoff general.
   */
  private async uploadEvidence(userId: string, centerId: string): Promise<void> {
    const todo = (await db.evidence.where('actorId').equals(userId).toArray()).filter(
      (e) => e.centerId === centerId && e.incidentId && e.state === 'PENDING',
    );
    for (const ev of todo) {
      try {
        const prep = await api<{
          assetId: string;
          uploadUrl: string;
          headers: Record<string, string>;
        }>('/media/uploads/prepare', {
          method: 'POST',
          body: {
            ownerType: 'INCIDENT',
            ownerId: ev.incidentId,
            mimeType: ev.mimeType,
            size: ev.blob.size,
            caption: ev.caption || undefined,
          },
        });
        const put = await fetch(prep.uploadUrl, {
          method: 'PUT',
          body: ev.blob,
          headers: prep.headers,
        });
        if (!put.ok) throw new ApiError(0, 'NETWORK', `Subida fallida (${put.status})`);
        await api('/media/uploads/complete', {
          method: 'POST',
          body: { assetId: prep.assetId },
          // Los vídeos se validan y se copian dentro de MinIO: puede tardar más que una foto.
          timeoutMs: 120_000,
        });
        await db.evidence.delete(ev.id);
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(0, 'NETWORK', String(e));
        const rejected =
          err.status >= 400 && err.status < 500 && ![401, 408, 429].includes(err.status);
        if (!rejected) throw err;
        await db.evidence.update(ev.id, {
          state: 'NEEDS_ATTENTION',
          attempts: ev.attempts + 1,
          lastError: { code: err.code, message: err.message },
        });
      }
    }
  }

  /** Descarta una evidencia rechazada por el servidor (la incidencia sigue registrada). */
  async dismissEvidence(ev: LocalEvidence): Promise<void> {
    await db.evidence.delete(ev.id);
    await this.refresh();
    await this.store.loadIncidentsLocal();
  }

  private scheduleRetry(): void {
    this.failures++;
    const base = Math.min(60_000, 1000 * 2 ** this.failures);
    const delay = base / 2 + Math.random() * (base / 2); // jitter
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.run(), delay);
  }

  /** Descarta localmente una operación ya registrada como conflicto en el servidor (queda auditada allí). */
  async dismiss(op: PendingOp): Promise<void> {
    await db.transaction('rw', [db.pendingOps, db.activeWalks, db.evidence], async () => {
      await db.pendingOps.delete(op.id);
      if (op.opType === 'INCIDENT_CREATE') await db.evidence.where('opId').equals(op.id).delete();
      const walkId = op.payload['walkId'] as string | undefined;
      if (walkId && op.opType === 'WALK_START') {
        await db.activeWalks.delete(walkId);
        const deps = await db.pendingOps.filter((o) => o.dependsOn === op.id).toArray();
        for (const d of deps)
          await db.pendingOps.update(d.id, {
            state: 'NEEDS_ATTENTION',
            lastError: {
              code: 'DEPENDENCY_FAILED',
              message: 'Depende de una operación descartada.',
            },
          });
      }
    });
    await this.refresh();
    await this.store.loadLocal();
  }
}
