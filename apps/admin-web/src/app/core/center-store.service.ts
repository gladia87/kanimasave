import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  localDate,
  mealShiftAt,
  type AlertDto,
  type CenterDto,
  type DashboardSummaryDto,
  type SceneSnapshotDto,
  type WalkGroupDto,
} from '@kanimasave/shared';
import { Subject, debounceTime } from 'rxjs';
import { Api } from './api.service';
import { Realtime } from './realtime.service';
import { Session } from './session.service';

/**
 * Estado compartido del centro activo (escena, KPIs, alertas, paseos activos).
 * Se recarga por HTTP al recibir eventos en vivo (con antirrebote) o al reconectar.
 */
@Injectable({ providedIn: 'root' })
export class CenterStore {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly realtime = inject(Realtime);

  readonly center = signal<CenterDto | null>(null);
  readonly scene = signal<SceneSnapshotDto | null>(null);
  readonly summary = signal<DashboardSummaryDto | null>(null);
  readonly activeWalks = signal<WalkGroupDto[]>([]);
  readonly loading = signal(false);
  /** Último error de refresco (se traduce en la vista por su código). */
  readonly error = signal<unknown>(null);
  readonly lastUpdated = signal<Date | null>(null);
  /** Se incrementa con cada cambio en vivo: las vistas pueden reaccionar y recargar sus datos. */
  readonly revision = signal(0);
  /**
   * Alertas abiertas que no estaban en el refresco anterior del mismo centro (llegadas en vivo,
   * p. ej. una incidencia notificada desde la app de campo). No emite en la primera carga.
   */
  readonly newAlerts$ = new Subject<AlertDto[]>();
  private seenAlerts: { centerId: string; ids: Set<string> } | null = null;

  readonly alerts = computed<AlertDto[]>(() => this.scene()?.alerts ?? []);
  readonly criticalAlerts = computed(() =>
    this.alerts().filter((a) => a.severity === 'CRITICAL' || a.severity === 'HIGH'),
  );

  constructor() {
    effect(() => {
      const id = this.session.centerId();
      if (id) void this.refresh(id);
    });
    this.realtime.events$.pipe(debounceTime(350)).subscribe(() => {
      const id = this.session.centerId();
      if (id) void this.refresh(id);
    });
    // Al cambiar de turno de comida o de día (hora local del centro) cambian los avisos que
    // dependen de la hora (p. ej. comida de un turno pasado sin registrar): se recarga sin esperar
    // a un evento en vivo.
    setInterval(() => {
      const id = this.session.centerId();
      if (id && this.periodKey && this.periodKey !== this.currentPeriod()) void this.refresh(id);
    }, 30_000);
  }

  /** Día + turno de comida vigentes en el último refresco. */
  private periodKey: string | null = null;

  private currentPeriod(): string | null {
    const tz = this.center()?.timezone;
    if (!tz) return null;
    const now = new Date();
    return `${localDate(now, tz)}|${mealShiftAt(now, tz)}`;
  }

  async refresh(centerId = this.session.centerId()): Promise<void> {
    if (!centerId) return;
    this.loading.set(true);
    try {
      const [center, scene, summary, walks] = await Promise.all([
        this.api.get<CenterDto>(`/centers/${centerId}`),
        this.api.get<SceneSnapshotDto>(`/centers/${centerId}/scene`),
        this.api.get<DashboardSummaryDto>(`/centers/${centerId}/dashboard`),
        this.api.get<WalkGroupDto[]>(`/centers/${centerId}/walks`, { status: 'ACTIVE' }),
      ]);
      if (centerId !== this.session.centerId()) return;
      this.center.set(center);
      this.periodKey = this.currentPeriod();
      this.scene.set(scene);
      this.detectNewAlerts(centerId, scene.alerts);
      this.summary.set(summary);
      this.activeWalks.set(walks);
      this.error.set(null);
      this.lastUpdated.set(new Date());
      this.revision.update((r) => r + 1);
    } catch (e) {
      this.error.set(e);
    } finally {
      this.loading.set(false);
    }
  }

  private detectNewAlerts(centerId: string, alerts: AlertDto[]): void {
    const prev = this.seenAlerts;
    this.seenAlerts = { centerId, ids: new Set(alerts.map((a) => a.id)) };
    if (!prev || prev.centerId !== centerId) return;
    const fresh = alerts.filter((a) => !prev.ids.has(a.id));
    if (fresh.length) this.newAlerts$.next(fresh);
  }
}
