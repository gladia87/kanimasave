import { Injectable, computed, inject, signal } from '@angular/core';
import {
  evaluateWalkStart,
  sortDailyBoard,
  type FieldCatalogDto,
  type IncidentDto,
  type PolicyDecision,
  type Relieved,
  type Role,
  type Severity,
} from '@kanimasave/shared';
import { ApiError, api, uuid } from './api';
import {
  db,
  nextSeq,
  type LocalDog,
  type LocalEvidence,
  type LocalWalk,
  type PendingOp,
} from './db';
import { Session } from './session.service';

/**
 * Datos de campo locales (IndexedDB) y comandos offline-first: cada acción se persiste en una
 * única transacción (estado visible + operación en cola) y después se sincroniza.
 */
/** Evidencia nueva (foto o vídeo) con su pie de foto opcional. */
export interface NewEvidence {
  blob: Blob;
  caption?: string;
}

@Injectable({ providedIn: 'root' })
export class FieldStore {
  private readonly session = inject(Session);
  readonly dogs = signal<LocalDog[]>([]);
  readonly walks = signal<LocalWalk[]>([]);
  readonly photos = signal<Map<string, string>>(new Map());
  readonly catalogAt = signal<string | null>(null);
  readonly snapshotExpiresAt = signal<string | null>(null);
  /** Incidencias visibles para la persona (última copia descargada, disponible sin conexión). */
  readonly incidents = signal<IncidentDto[]>([]);
  readonly incidentsAt = signal<string | null>(null);
  /** Evidencias guardadas en la tablet pendientes de subir (de la persona con sesión). */
  readonly localEvidence = signal<LocalEvidence[]>([]);
  /** URLs locales (`blob:`) de esas evidencias para previsualizarlas. */
  readonly evidenceUrls = signal<Map<string, string>>(new Map());
  /** Se incrementa cuando cambia la cola (para que la sincronización arranque). */
  readonly queueChanged = signal(0);

  readonly activeWalks = computed(() =>
    this.walks().filter((w) => !w.closing && w.sync !== 'rejected'),
  );
  readonly myActiveWalks = computed(() =>
    this.activeWalks().filter((w) => w.walkerId === this.session.meta()?.userId),
  );
  /** Paseos en marcha que se muestran en «Mis paseos» (coordinación ve todos; el resto, los suyos). */
  readonly visibleActiveWalks = computed(() =>
    this.session.can('walk.correct') ? this.activeWalks() : this.myActiveWalks(),
  );
  /**
   * Perros en paseo: los de paseos locales + los que el servidor indica con paseo activo de OTRA
   * persona (el catálogo de voluntariado no incluye paseos ajenos, pero sí `activeWalkId`).
   * Los cerrados localmente y pendientes de enviar dejan de contar.
   */
  readonly dogsOnWalk = computed(() => {
    const closing = new Set(
      this.walks()
        .filter((w) => w.closing)
        .flatMap((w) => w.dogs.map((d) => d.dogId)),
    );
    const set = new Set(this.activeWalks().flatMap((w) => w.dogs.map((d) => d.dogId)));
    for (const d of this.dogs()) if (d.activeWalkId && !closing.has(d.id)) set.add(d.id);
    return set;
  });

  /** Lista priorizada, combinando el catálogo con los paseos locales aún no sincronizados. */
  readonly board = computed(() => {
    const onWalk = this.dogsOnWalk();
    return sortDailyBoard(
      this.dogs().map((d) => ({
        ...d,
        daysSinceLastWalk: d.walkAge.days,
        onWalk: onWalk.has(d.id),
        unavailable: d.status !== 'PRESENT',
      })),
    );
  });

  async loadLocal(): Promise<void> {
    const meta = this.session.meta();
    if (!meta) return;
    const [dogs, walks, photos, cat] = await Promise.all([
      db.dogs.where('centerId').equals(meta.centerId).toArray(),
      db.activeWalks.where('centerId').equals(meta.centerId).toArray(),
      db.photos.toArray(),
      db.kv.get(`catalogAt:${meta.centerId}`),
    ]);
    this.dogs.set(dogs);
    this.walks.set(walks);
    const old = this.photos();
    for (const url of old.values()) URL.revokeObjectURL(url);
    this.photos.set(new Map(photos.map((p) => [p.dogId, URL.createObjectURL(p.blob)])));
    this.catalogAt.set((cat?.value as string) ?? null);
    const snap = await db.snapshots.get(`${meta.centerId}:${meta.userId}`);
    this.snapshotExpiresAt.set(snap?.expiresAt ?? null);
    await this.loadIncidentsLocal();
  }

  /** Incidencias en caché y evidencias pendientes (sin red). */
  async loadIncidentsLocal(): Promise<void> {
    const meta = this.session.meta();
    if (!meta) return;
    const [cached, ev] = await Promise.all([
      db.kv.get(`incidents:${meta.centerId}:${meta.userId}`),
      db.evidence.where('actorId').equals(meta.userId).toArray(),
    ]);
    const v = cached?.value as { at: string; items: IncidentDto[] } | undefined;
    this.incidents.set(v?.items ?? []);
    this.incidentsAt.set(v?.at ?? null);
    const mine = ev.filter((e) => e.centerId === meta.centerId);
    for (const url of this.evidenceUrls().values()) URL.revokeObjectURL(url);
    this.evidenceUrls.set(new Map(mine.map((e) => [e.id, URL.createObjectURL(e.blob)])));
    this.localEvidence.set(mine);
  }

  /** Descarga las incidencias visibles (las propias o asignadas; todas con permiso de gestión). */
  async refreshIncidents(): Promise<void> {
    const meta = this.session.meta();
    if (!meta) return;
    const items = await api<IncidentDto[]>(`/centers/${meta.centerId}/incidents`);
    await db.kv.put({
      key: `incidents:${meta.centerId}:${meta.userId}`,
      value: { at: new Date().toISOString(), items },
    });
    await this.loadIncidentsLocal();
  }

  /** Descarga el catálogo mínimo del centro (perros, boxes, reglas y permisos necesarios). */
  async downloadCatalog(): Promise<FieldCatalogDto> {
    const meta = this.session.meta();
    if (!meta) throw new ApiError(0, 'NO_SESSION', 'Sin sesión');
    const cat = await api<FieldCatalogDto>(`/centers/${meta.centerId}/field-catalog`);
    await db.transaction(
      'rw',
      [db.dogs, db.locations, db.snapshots, db.activeWalks, db.kv, db.centers],
      async () => {
        await db.dogs.where('centerId').equals(meta.centerId).delete();
        await db.dogs.bulkPut(cat.dogs.map((d) => ({ ...d, centerId: meta.centerId })));
        await db.locations.where('centerId').equals(meta.centerId).delete();
        await db.locations.bulkPut(cat.locations.map((l) => ({ ...l, centerId: meta.centerId })));
        await db.snapshots.put({ ...cat.snapshot, key: `${meta.centerId}:${meta.userId}` });
        await db.centers.put(cat.center);
        // Sustituye los paseos confirmados por los del servidor; conserva los locales pendientes.
        const local = await db.activeWalks.where('centerId').equals(meta.centerId).toArray();
        const keep = local.filter((w) => w.sync !== 'synced' || w.closing);
        await db.activeWalks.where('centerId').equals(meta.centerId).delete();
        const serverIds = new Set(cat.activeWalks.map((w) => w.id));
        await db.activeWalks.bulkPut([
          ...cat.activeWalks
            .filter((w) => !keep.some((k) => k.id === w.id))
            .map<LocalWalk>((w) => ({
              id: w.id,
              centerId: meta.centerId,
              walkerId: w.walker.id,
              walkerName: w.walker.displayName,
              dogs: w.dogs.map((d) => ({ dogId: d.dogId, name: d.name, boxCode: d.boxCode })),
              startedAt: w.startedAt,
              sync: 'synced',
            })),
          ...keep.filter((k) => k.sync === 'pending' || k.closing || serverIds.has(k.id)),
        ]);
        await db.kv.put({ key: `catalogAt:${meta.centerId}`, value: new Date().toISOString() });
      },
    );
    await this.session.updateOfflineUntil(cat.snapshot.expiresAt);
    await this.loadLocal();
    void this.cachePhotos(cat);
    return cat;
  }

  /** Miniaturas en IndexedDB para identificar visualmente sin conexión (no son credenciales). */
  private async cachePhotos(cat: FieldCatalogDto): Promise<void> {
    const queue = cat.dogs.filter((d) => d.photoUrl);
    const cached = new Set((await db.photos.toCollection().primaryKeys()) as string[]);
    const todo = queue.filter((d) => !cached.has(d.id));
    let changed = false;
    const worker = async () => {
      for (let d = todo.shift(); d; d = todo.shift()) {
        try {
          const res = await fetch(d.photoUrl!);
          if (res.ok) {
            await db.photos.put({
              dogId: d.id,
              blob: await res.blob(),
              cachedAt: new Date().toISOString(),
            });
            changed = true;
          }
        } catch {
          /* sin foto: se muestra icono */
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (changed) await this.loadLocal();
  }

  /** Evaluación local con la instantánea (feedback offline). El servidor siempre re-evalúa. */
  async evaluate(dogIds: string[]): Promise<PolicyDecision[]> {
    const meta = this.session.meta();
    if (!meta) return [];
    const snap = await db.snapshots.get(`${meta.centerId}:${meta.userId}`);
    const expired = !snap || new Date(snap.expiresAt).getTime() < Date.now();
    const actor = {
      userId: meta.userId,
      roles: (snap?.roles ?? meta.roles) as Role[],
      gppLicenses: (snap?.gppLicenses ?? []).map((l) => ({
        validFrom: new Date(l.validFrom),
        expiresAt: new Date(l.expiresAt),
      })),
      authorizations: (snap?.authorizations ?? []).map((a) => ({
        dogId: a.dogId,
        grantedAt: new Date(a.grantedAt),
        expiresAt: a.expiresAt ? new Date(a.expiresAt) : null,
      })),
    };
    const byId = new Map(this.dogs().map((d) => [d.id, d]));
    return dogIds.map((id) => {
      const d = byId.get(id)!;
      return evaluateWalkStart(
        {
          id,
          isGpp: d.isGpp,
          status: d.status,
          restrictions: d.restrictions.map((r) => ({ ...r, kind: r.kind })),
        },
        actor,
        new Date(),
        { groupSize: dogIds.length, offlineSnapshotExpired: expired },
      );
    });
  }

  private baseOp(
    type: PendingOp['opType'],
    payload: Record<string, unknown>,
    dependsOn: string | null = null,
  ): PendingOp {
    const meta = this.session.meta()!;
    const device = this.session.device()!;
    return {
      id: uuid(),
      seq: nextSeq(),
      opType: type,
      centerId: meta.centerId,
      deviceId: device.deviceId,
      actorId: meta.userId,
      actorName: meta.displayName,
      clientCreatedAt: new Date().toISOString(),
      dependsOn,
      payload,
      state: 'PENDING',
      attempts: 0,
      lastError: null,
    };
  }

  async startWalk(dogIds: string[], confirmWarnings: boolean): Promise<LocalWalk> {
    const meta = this.session.meta();
    if (!meta || !this.session.device())
      throw new ApiError(0, 'NO_SESSION', 'Dispositivo o sesión no válidos.');
    const busy = dogIds.filter((id) => this.dogsOnWalk().has(id));
    if (busy.length)
      throw new ApiError(0, 'DOG_ALREADY_ON_WALK', 'Algún perro ya figura en un paseo activo.');
    const decisions = await this.evaluate(dogIds);
    const block = decisions.flatMap((d) => d.reasons).find((r) => r.level === 'block');
    if (block) throw new ApiError(0, 'WALK_BLOCKED', block.message, block);
    if (decisions.some((d) => d.requiresConfirmation) && !confirmWarnings)
      throw new ApiError(0, 'WALK_CONFIRMATION_REQUIRED', 'Confirme los avisos para continuar.');
    const byId = new Map(this.dogs().map((d) => [d.id, d]));
    const walk: LocalWalk = {
      id: uuid(),
      centerId: meta.centerId,
      walkerId: meta.userId,
      walkerName: meta.displayName,
      dogs: dogIds.map((id) => ({
        dogId: id,
        name: byId.get(id)?.name ?? '—',
        boxCode: byId.get(id)?.boxCode ?? null,
      })),
      startedAt: new Date().toISOString(),
      sync: 'pending',
    };
    const op = this.baseOp('WALK_START', {
      walkId: walk.id,
      dogIds,
      confirmWarnings,
      clientTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    op.clientCreatedAt = walk.startedAt;
    // Estado visible y operación en una ÚNICA transacción IndexedDB.
    await db.transaction('rw', [db.activeWalks, db.pendingOps], async () => {
      await db.activeWalks.add(walk);
      await db.pendingOps.add(op);
    });
    await this.loadLocal();
    this.queueChanged.update((n) => n + 1);
    return walk;
  }

  async completeWalk(
    walk: LocalWalk,
    results: { dogId: string; relieved: Relieved; notes?: string }[],
  ): Promise<void> {
    const startOp = await db.pendingOps
      .filter((o) => o.opType === 'WALK_START' && o.payload['walkId'] === walk.id)
      .first();
    const op = this.baseOp(
      'WALK_COMPLETE',
      { walkId: walk.id, dogResults: results },
      startOp?.id ?? null,
    );
    await db.transaction('rw', [db.activeWalks, db.pendingOps], async () => {
      await db.activeWalks.update(walk.id, { closing: true });
      await db.pendingOps.add(op);
    });
    await this.loadLocal();
    this.queueChanged.update((n) => n + 1);
  }

  /**
   * Alta de incidencia offline-first: operación en cola y evidencias en la MISMA transacción.
   * Las fotos se suben cuando el servidor confirma la incidencia (ver `SyncEngine`).
   */
  async reportIncident(input: {
    walkId?: string;
    dogId?: string;
    type: string;
    severity: Severity;
    description: string;
    evidence?: NewEvidence[];
  }): Promise<void> {
    const { evidence = [], ...payload } = input;
    const startOp = payload.walkId
      ? await db.pendingOps
          .filter((o) => o.opType === 'WALK_START' && o.payload['walkId'] === payload.walkId)
          .first()
      : undefined;
    const op = this.baseOp('INCIDENT_CREATE', { ...payload }, startOp?.id ?? null);
    await db.transaction('rw', [db.pendingOps, db.evidence], async () => {
      await db.pendingOps.add(op);
      if (evidence.length)
        await db.evidence.bulkAdd(evidence.map((e) => this.evidenceRow(e, op.id, null)));
    });
    await this.loadIncidentsLocal();
    this.queueChanged.update((n) => n + 1);
  }

  /** Añade evidencias a una incidencia ya registrada en el servidor. */
  async addEvidence(incidentId: string, items: NewEvidence[]): Promise<void> {
    if (!items.length) return;
    await db.evidence.bulkAdd(items.map((e) => this.evidenceRow(e, null, incidentId)));
    await this.loadIncidentsLocal();
    this.queueChanged.update((n) => n + 1);
  }

  private evidenceRow(
    { blob, caption }: NewEvidence,
    opId: string | null,
    incidentId: string | null,
  ): LocalEvidence {
    const meta = this.session.meta()!;
    return {
      id: uuid(),
      centerId: meta.centerId,
      actorId: meta.userId,
      opId,
      incidentId,
      blob,
      mimeType: blob.type || 'image/jpeg',
      caption: caption?.trim() || null,
      createdAt: new Date().toISOString(),
      state: 'PENDING',
      attempts: 0,
      lastError: null,
    };
  }

  photo(dogId: string): string | null {
    return this.photos().get(dogId) ?? null;
  }
}
