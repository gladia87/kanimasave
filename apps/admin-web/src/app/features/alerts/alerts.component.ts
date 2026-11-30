import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { ScenePick } from '@kanimasave/scene';
import type {
  AlertDto,
  IncidentDto,
  IncidentEvidenceDto,
  TrackingStage,
  UserListItemDto,
} from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { assigneeOptions } from '../../shared/assignees';
import { fmtAgo, fmtDateTime } from '../../shared/format';
import { ResolveAlertModalComponent } from '../../shared/alerts/resolve-alert-modal.component';
import { SceneCanvasComponent } from '../../shared/scene/scene-canvas.component';
import { DogDrawerComponent } from '../dogs/dog-drawer.component';
import { EmptyStateComponent, ModalComponent, SeverityBadgeComponent } from '../../shared/ui/ui';
import { WalkDialogs } from '../../shared/walks/walk-dialogs.component';

type View = 'OPEN' | 'CRITICAL' | 'PENDING' | 'RESOLVED';

/** Centro de alertas e incidencias (§7.3.8): mapa, asignación, seguimiento y resolución auditada. */
@Component({
  selector: 'cnp-alerts',
  imports: [
    FormsModule,
    RouterLink,
    SceneCanvasComponent,
    SeverityBadgeComponent,
    EmptyStateComponent,
    ModalComponent,
    ResolveAlertModalComponent,
    DogDrawerComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_440px]">
      <section
        class="cnp-scene-frame h-[calc(100vh-200px)] min-h-[440px]"
        [attr.aria-label]="'alerts.map' | t"
      >
        <cnp-scene-canvas
          [snapshot]="store.scene()"
          mode="overview"
          filter="ATTENTION"
          [focus]="focus()"
          (picked)="onPick($event)"
        />
      </section>
      <aside
        class="flex flex-col gap-3 xl:h-[calc(100vh-200px)] xl:overflow-y-auto"
        data-tour="alerts-list"
      >
        @if (selectedCount()) {
          <div
            class="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-primary/60 bg-card px-3 py-2 shadow-lg"
            role="toolbar"
            [attr.aria-label]="'bulk.toolbar' | t"
            data-testid="bulk-bar"
          >
            <i class="ki-filled ki-check-squared text-primary"></i>
            <span class="text-sm font-semibold">{{
              'bulk.selected' | t: { count: selectedCount() }
            }}</span>
            <span class="text-xs text-muted-foreground">{{ selectionSummary() }}</span>
            <span class="ms-auto flex gap-1.5">
              <button
                type="button"
                class="kt-btn kt-btn-ghost kt-btn-sm"
                (click)="clearSelection()"
              >
                {{ 'bulk.clear' | t }}
              </button>
              <button type="button" class="kt-btn kt-btn-primary kt-btn-sm" (click)="openBulk()">
                <i class="ki-filled ki-check"></i>{{ 'bulk.resolve' | t }}
              </button>
            </span>
          </div>
        }
        <div class="grid grid-cols-3 gap-2">
          <div class="cnp-stat border-red-500/40 bg-red-500/10">
            <i class="ki-filled ki-information-2 text-red-400"></i
            ><b class="text-xl">{{ critical().length }}</b
            ><span class="text-xs">{{ 'alerts.criticalHigh' | t }}</span>
          </div>
          <div class="cnp-stat border-amber-500/40 bg-amber-500/10">
            <i class="ki-filled ki-time text-amber-300"></i
            ><b class="text-xl">{{ pending().length }}</b
            ><span class="text-xs">{{ 'vet.pending' | t }}</span>
          </div>
          <div class="cnp-stat border-emerald-500/40 bg-emerald-500/10">
            <i class="ki-filled ki-check-circle text-emerald-400"></i
            ><b class="text-xl">{{ resolvedToday() }}</b
            ><span class="text-xs">{{ 'alerts.resolvedToday' | t }}</span>
          </div>
        </div>
        <div class="kt-card">
          <div class="kt-card-header min-h-12">
            <div class="flex items-center gap-2.5">
              @if (canBulkAlerts() && openVisible().length) {
                <input
                  type="checkbox"
                  class="kt-checkbox kt-checkbox-sm"
                  [checked]="allAlertsSelected()"
                  [indeterminate]="someAlertsSelected()"
                  (change)="toggleAllAlerts()"
                  [title]="'bulk.selectAllAlerts' | t"
                  [attr.aria-label]="'bulk.selectAllAlerts' | t"
                />
              }
              <h1 class="kt-card-title text-sm">
                {{ 'alerts.title' | t: { count: visible().length } }}
              </h1>
            </div>
            @if (session.can('incident.create')) {
              <button
                type="button"
                class="kt-btn kt-btn-outline kt-btn-sm"
                (click)="dialogs.openIncident({})"
              >
                <i class="ki-filled ki-plus"></i>{{ 'walk.incident' | t }}
              </button>
            }
          </div>
          <div class="kt-card-content flex flex-col gap-2 p-3">
            @for (a of visible(); track a.id) {
              <article
                class="rounded-xl border p-3"
                [class]="
                  a.state === 'RESOLVED'
                    ? 'border-border opacity-70'
                    : a.severity === 'CRITICAL' || a.severity === 'HIGH'
                      ? 'border-red-500/60 bg-red-500/5'
                      : 'border-amber-500/40 bg-amber-500/5'
                "
                [class.ring-2]="selAlerts().has(a.id)"
                [class.ring-primary]="selAlerts().has(a.id)"
              >
                <div class="flex items-start justify-between gap-2">
                  @if (canBulkAlerts() && a.state !== 'RESOLVED') {
                    <input
                      type="checkbox"
                      class="kt-checkbox kt-checkbox-sm mt-0.5 shrink-0"
                      [checked]="selAlerts().has(a.id)"
                      (change)="toggleAlert(a.id)"
                      [attr.aria-label]="'bulk.selectItem' | t: { name: a.title }"
                    />
                  }
                  <button
                    type="button"
                    class="grow text-start font-semibold hover:text-primary"
                    (click)="locate(a)"
                  >
                    {{ a.title }}
                  </button>
                  <cnp-severity [severity]="a.severity" />
                </div>
                @if (a.description) {
                  <p class="mt-1 text-sm text-muted-foreground">{{ a.description }}</p>
                }
                <div class="mt-1 text-xs text-muted-foreground">
                  <i class="ki-filled ki-time"></i> {{ ago(a.createdAt) }} ·
                  <i class="ki-filled ki-user"></i>
                  {{ a.assignedTo?.displayName ?? ('alerts.unassigned' | t) }} ·
                  {{ 'alertKind.' + a.kind | t }}
                </div>
                @if (a.state === 'RESOLVED' && (a.resolvedBy || a.resolutionNote)) {
                  <div
                    class="mt-2 rounded-md border-s-2 border-emerald-500/60 bg-emerald-500/5 px-2.5 py-1.5 text-sm"
                  >
                    <div class="text-xs font-medium text-emerald-400">
                      <i class="ki-filled ki-check-circle"></i>
                      {{
                        a.resolvedBy
                          ? ('detail.resolvedBy' | t: { name: a.resolvedBy.displayName })
                          : ('alertState.RESOLVED' | t)
                      }}
                      @if (a.resolvedAt) {
                        · {{ dateTime(a.resolvedAt) }}
                      }
                    </div>
                    @if (a.resolutionNote) {
                      <p class="mt-0.5 whitespace-pre-line">{{ a.resolutionNote }}</p>
                    }
                  </div>
                }
                @if (a.state !== 'RESOLVED') {
                  <div class="mt-2 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      class="kt-btn kt-btn-outline kt-btn-sm"
                      (click)="locate(a)"
                    >
                      <i class="ki-filled ki-focus"></i>{{ 'alerts.locate' | t }}
                    </button>
                    @if (session.can('alert.manage')) {
                      <select
                        class="kt-select kt-select-sm w-40"
                        [ngModel]="a.assignedTo?.id ?? ''"
                        (ngModelChange)="assign(a, $event)"
                        [name]="'as' + a.id"
                        [attr.aria-label]="'alerts.assignLabel' | t"
                      >
                        <option value="">{{ 'alerts.assign' | t }}</option>
                        @for (u of assignees(); track u.id) {
                          <option [value]="u.id">{{ u.label }}</option>
                        }
                      </select>
                    }
                    @if (a.tracking) {
                      <a
                        class="kt-btn kt-btn-outline kt-btn-sm"
                        routerLink="/seguimientos"
                        [queryParams]="{ tarea: a.tracking.id }"
                      >
                        <i class="ki-filled ki-kanban"></i
                        >{{
                          'alerts.viewTracking'
                            | t: { stage: ('trackingStage.' + a.tracking.stage | t) }
                        }}
                      </a>
                    } @else if (canFollow(a)) {
                      <button
                        type="button"
                        class="kt-btn kt-btn-outline kt-btn-sm"
                        [disabled]="following() === a.id"
                        (click)="startFollow(a)"
                      >
                        <i class="ki-filled ki-kanban"></i>{{ 'alerts.follow' | t }}
                      </button>
                    }
                    <button
                      type="button"
                      class="kt-btn kt-btn-primary kt-btn-sm"
                      (click)="resolvingAlert.set(a)"
                    >
                      <i class="ki-filled ki-check"></i>{{ 'alerts.resolve' | t }}
                    </button>
                  </div>
                }
              </article>
            } @empty {
              <cnp-empty [title]="'alerts.empty' | t" icon="ki-check-circle" />
            }
          </div>
        </div>
        @if (incidents().length) {
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <div class="flex items-center gap-2.5">
                @if (canBulkIncidents()) {
                  <input
                    type="checkbox"
                    class="kt-checkbox kt-checkbox-sm"
                    [checked]="allIncidentsSelected()"
                    [indeterminate]="someIncidentsSelected()"
                    (change)="toggleAllIncidents()"
                    [title]="'bulk.selectAllIncidents' | t"
                    [attr.aria-label]="'bulk.selectAllIncidents' | t"
                  />
                }
                <h2 class="kt-card-title text-sm">{{ 'alerts.openIncidents' | t }}</h2>
              </div>
            </div>
            <div class="kt-card-content flex flex-col gap-2 p-3 text-sm">
              @for (i of incidents(); track i.id) {
                <div
                  class="cnp-list-item"
                  [class.ring-2]="selIncidents().has(i.id)"
                  [class.ring-primary]="selIncidents().has(i.id)"
                >
                  @if (canBulkIncidents()) {
                    <input
                      type="checkbox"
                      class="kt-checkbox kt-checkbox-sm shrink-0"
                      [checked]="selIncidents().has(i.id)"
                      (change)="toggleIncident(i.id)"
                      [attr.aria-label]="
                        'bulk.selectItem' | t: { name: ('incidentType.' + i.type | t) }
                      "
                    />
                  }
                  <cnp-severity [severity]="i.severity" />
                  <div class="grow">
                    <div class="font-medium">
                      {{ 'incidentType.' + i.type | t }} {{ i.dogName ? '· ' + i.dogName : '' }}
                    </div>
                    <div class="text-xs text-muted-foreground">
                      {{ i.description }} · {{ dateTime(i.occurredAt) }}
                    </div>
                    @if (i.evidenceCount) {
                      <button
                        type="button"
                        class="kt-btn kt-btn-ghost kt-btn-xs mt-1"
                        (click)="toggleEvidence(i)"
                        [attr.aria-expanded]="evidence().has(i.id)"
                      >
                        <i class="ki-filled ki-paper-clip"></i
                        >{{ 'alerts.incidentEvidence' | t: { count: i.evidenceCount } }}
                      </button>
                      @if (evidence().get(i.id); as ev) {
                        <div class="mt-2 flex flex-wrap gap-2">
                          @for (e of ev; track e.id; let n = $index) {
                            <figure class="m-0 flex max-w-56 flex-col gap-1">
                              @if (e.kind === 'VIDEO') {
                                <video
                                  [src]="e.fullUrl"
                                  controls
                                  playsinline
                                  preload="metadata"
                                  class="h-32 max-w-full rounded-md bg-black"
                                  [attr.aria-label]="
                                    e.caption || ('alerts.incidentVideoAlt' | t: { n: n + 1 })
                                  "
                                ></video>
                              } @else {
                                <a [href]="e.fullUrl" target="_blank" rel="noopener">
                                  <img
                                    [src]="e.thumbUrl"
                                    [alt]="
                                      e.caption || ('alerts.incidentEvidenceAlt' | t: { n: n + 1 })
                                    "
                                    class="size-16 rounded-md object-cover"
                                  />
                                </a>
                              }
                              @if (e.caption) {
                                <figcaption class="text-xs text-muted-foreground break-words">
                                  {{ e.caption }}
                                </figcaption>
                              }
                            </figure>
                          }
                        </div>
                      }
                    }
                  </div>
                  @if (
                    session.can('incident.resolve') || i.reportedBy.id === session.me()?.user?.id
                  ) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-ghost kt-btn-sm"
                      (click)="resolveIncident(i)"
                    >
                      {{ 'alerts.resolveIncident' | t }}
                    </button>
                  }
                </div>
              }
            </div>
          </div>
        }
      </aside>
    </div>
    <div
      class="cnp-filter-bar mt-3"
      role="toolbar"
      [attr.aria-label]="'alerts.filtersLabel' | t"
      data-tour="alerts-filters"
    >
      <span class="text-sm font-medium"
        ><i class="ki-filled ki-filter"></i> {{ 'common.filters' | t }}</span
      >
      @for (f of filters(); track f.v) {
        <button
          type="button"
          class="cnp-pill"
          [attr.aria-pressed]="view() === f.v"
          (click)="setView(f.v)"
        >
          {{ f.label | t: { count: f.count } }}
        </button>
      }
      <span class="ms-auto flex items-center gap-3 text-xs"
        ><span class="flex items-center gap-1"
          ><span class="cnp-legend-dot bg-red-500"></span>{{ 'severity.CRITICAL' | t }}</span
        ><span class="flex items-center gap-1"
          ><span class="cnp-legend-dot bg-amber-400"></span>{{ 'vetStatus.PENDING' | t }}</span
        ><span class="flex items-center gap-1"
          ><span class="cnp-legend-dot bg-emerald-400"></span>{{ 'alertState.RESOLVED' | t }}</span
        ></span
      >
    </div>

    <!-- HACER SEGUIMIENTO (alerta sin responsable): elegir persona -->
    <cnp-modal
      [open]="!!followTarget()"
      [title]="'alerts.follow' | t"
      width="440px"
      (closed)="followTarget.set(null)"
    >
      @if (followTarget(); as a) {
        <p class="mb-3 text-sm font-medium">{{ a.title }}</p>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'alerts.followAssignee' | t }}
          <select class="kt-select" [(ngModel)]="followAssignee" name="fas">
            <option value="">{{ 'alerts.assign' | t }}</option>
            @for (u of assignees(); track u.id) {
              <option [value]="u.id">{{ u.label }}</option>
            }
          </select>
        </label>
        <p class="mt-2 text-xs text-muted-foreground">{{ 'alerts.followAssigneeHint' | t }}</p>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="followTarget.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="!followAssignee || !!following()"
          (click)="confirmFollow()"
        >
          <i class="ki-filled ki-kanban"></i>{{ 'alerts.follow' | t }}
        </button>
      </div>
    </cnp-modal>

    <!-- ALERTA RESUELTA: nota obligatoria; queda quién y la nota en el historial -->
    <cnp-resolve-alert [alert]="resolvingAlert()" (closed)="resolvingAlert.set(null)" />
    <cnp-dog-drawer [dogId]="drawerDog()" (closed)="drawerDog.set(null)" />

    <!-- RESOLVER EN BLOQUE: una nota para todas las alertas e incidencias seleccionadas -->
    <cnp-modal
      [open]="bulkOpen()"
      [title]="'bulk.title' | t: { count: selectedCount() }"
      width="520px"
      (closed)="bulkOpen.set(false)"
    >
      <p class="mb-2 text-sm font-medium">{{ selectionSummary() }}</p>
      <ul class="mb-3 flex max-h-40 flex-col gap-1 overflow-y-auto text-xs text-muted-foreground">
        @for (a of selectedAlerts(); track a.id) {
          <li class="flex items-center gap-1.5">
            <i class="ki-filled ki-notification-on text-amber-300"></i>{{ a.title }}
          </li>
        }
        @for (i of selectedIncidents(); track i.id) {
          <li class="flex items-center gap-1.5">
            <i class="ki-filled ki-information-2 text-red-400"></i
            >{{ 'incidentType.' + i.type | t }}
            {{ i.dogName ? '· ' + i.dogName : '' }}
          </li>
        }
      </ul>
      <label class="flex flex-col gap-1 text-sm"
        >{{ 'bulk.note' | t
        }}<textarea
          class="kt-textarea"
          rows="4"
          maxlength="2000"
          [placeholder]="'alerts.resolveNotePlaceholder' | t"
          [(ngModel)]="bulkNote"
          name="bulkNote"
        ></textarea>
      </label>
      <p class="mt-2 text-xs text-muted-foreground">
        <i class="ki-filled ki-user"></i>
        {{ 'bulk.hint' | t: { name: session.displayName() } }}
      </p>
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="bulkOpen.set(false)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="bulkBusy() || !bulkNote.trim() || !selectedCount()"
          (click)="confirmBulk()"
          data-testid="bulk-confirm"
        >
          <i class="ki-filled ki-check"></i>{{ 'bulk.confirm' | t: { count: selectedCount() } }}
        </button>
      </div>
    </cnp-modal>

    <!-- RESOLVER INCIDENCIA -->
    <cnp-modal
      [open]="!!resolving()"
      [title]="'alerts.resolveIncidentTitle' | t"
      (closed)="resolving.set(null)"
    >
      @if (resolving(); as i) {
        <div class="mb-3 flex items-start gap-2 text-sm">
          <cnp-severity [severity]="i.severity" />
          <div>
            <div class="font-medium">
              {{ 'incidentType.' + i.type | t }} {{ i.dogName ? '· ' + i.dogName : '' }}
            </div>
            <div class="text-xs text-muted-foreground">
              {{ i.description }} · {{ dateTime(i.occurredAt) }}
            </div>
          </div>
        </div>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'alerts.resolutionPrompt' | t
          }}<textarea
            class="kt-textarea"
            rows="4"
            maxlength="2000"
            [(ngModel)]="resolution"
            name="ires"
          ></textarea>
        </label>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="resolving.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="resolvingBusy() || !resolution.trim()"
          (click)="confirmResolveIncident()"
        >
          <i class="ki-filled ki-check"></i>{{ 'alerts.resolveIncident' | t }}
        </button>
      </div>
    </cnp-modal>
  `,
})
export class AlertsComponent {
  readonly store = inject(CenterStore);
  readonly session = inject(Session);
  readonly dialogs = inject(WalkDialogs);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  readonly view = signal<View>('OPEN');
  readonly all = signal<AlertDto[]>([]);
  readonly incidents = signal<IncidentDto[]>([]);
  /** Fotos de evidencia desplegadas por incidencia (URLs firmadas de corta duración). */
  readonly evidence = signal<ReadonlyMap<string, IncidentEvidenceDto[]>>(new Map());
  readonly people = signal<UserListItemDto[]>([]);
  /** Opciones de «Asignar…»: «Yo (nombre)» primero y luego el resto del equipo. */
  readonly assignees = computed(() => {
    const u = this.session.me()?.user;
    return assigneeOptions(
      this.people(),
      u ? { id: u.id, name: this.session.displayName() } : null,
      (name) => this.i18n.t('alerts.assignMe', { name }),
    );
  });
  /** Alerta cuyo seguimiento se está creando (evita dobles pulsaciones). */
  readonly following = signal<string | null>(null);
  /** Alerta sin responsable para la que se está eligiendo persona antes de hacer seguimiento. */
  readonly followTarget = signal<AlertDto | null>(null);
  followAssignee = '';
  /** Perro cuya ficha está abierta en el drawer lateral (pulsado en el plano 2D). */
  readonly drawerDog = signal<string | null>(null);
  private readonly canvas = viewChild(SceneCanvasComponent);
  /** Alerta abierta en el modal «Alerta Resuelta». */
  readonly resolvingAlert = signal<AlertDto | null>(null);
  /** Incidencia que se está resolviendo en el modal. */
  readonly resolving = signal<IncidentDto | null>(null);
  readonly resolvingBusy = signal(false);
  resolution = '';
  readonly focus = signal<{ kind: 'dog' | 'location'; id: string } | null>(null);

  /* ---- Selección múltiple y resolución en bloque (coordinación / administración) ---- */
  readonly selAlerts = signal<ReadonlySet<string>>(new Set());
  readonly selIncidents = signal<ReadonlySet<string>>(new Set());
  readonly bulkOpen = signal(false);
  readonly bulkBusy = signal(false);
  bulkNote = '';
  readonly canBulkAlerts = computed(() => this.session.can('alert.manage'));
  readonly canBulkIncidents = computed(() => this.session.can('incident.resolve'));
  /** Alertas abiertas de la vista actual: las únicas seleccionables. */
  readonly openVisible = computed(() => this.visible().filter((a) => a.state !== 'RESOLVED'));
  /** La selección se limita a lo que sigue abierto y visible (lo resuelto en otro sitio sale solo). */
  readonly selectedAlerts = computed(() => {
    const sel = this.selAlerts();
    return this.openVisible().filter((a) => sel.has(a.id));
  });
  readonly selectedIncidents = computed(() => {
    const sel = this.selIncidents();
    return this.incidents().filter((i) => sel.has(i.id));
  });
  readonly selectedCount = computed(
    () => this.selectedAlerts().length + this.selectedIncidents().length,
  );
  readonly selectionSummary = computed(() =>
    this.i18n.t('bulk.summary', {
      alerts: this.selectedAlerts().length,
      incidents: this.selectedIncidents().length,
    }),
  );
  readonly allAlertsSelected = computed(
    () =>
      this.openVisible().length > 0 && this.selectedAlerts().length === this.openVisible().length,
  );
  readonly someAlertsSelected = computed(
    () => this.selectedAlerts().length > 0 && !this.allAlertsSelected(),
  );
  readonly allIncidentsSelected = computed(
    () =>
      this.incidents().length > 0 && this.selectedIncidents().length === this.incidents().length,
  );
  readonly someIncidentsSelected = computed(
    () => this.selectedIncidents().length > 0 && !this.allIncidentsSelected(),
  );

  readonly critical = computed(() =>
    this.all().filter(
      (a) => a.state !== 'RESOLVED' && (a.severity === 'CRITICAL' || a.severity === 'HIGH'),
    ),
  );
  readonly pending = computed(() =>
    this.all().filter(
      (a) => a.state !== 'RESOLVED' && !(a.severity === 'CRITICAL' || a.severity === 'HIGH'),
    ),
  );
  readonly resolvedToday = computed(() => {
    const today = new Date().toDateString();
    return this.all().filter((a) => a.resolvedAt && new Date(a.resolvedAt).toDateString() === today)
      .length;
  });
  readonly visible = computed(() => {
    switch (this.view()) {
      case 'CRITICAL':
        return this.critical();
      case 'PENDING':
        return this.pending();
      case 'RESOLVED':
        return this.all()
          .filter((a) => a.state === 'RESOLVED')
          .slice(0, 50);
      default:
        return this.all().filter((a) => a.state !== 'RESOLVED');
    }
  });
  readonly filters = computed(() => [
    {
      v: 'OPEN' as View,
      label: 'alerts.fOpen' as const,
      count: this.critical().length + this.pending().length,
    },
    { v: 'CRITICAL' as View, label: 'alerts.fCritical' as const, count: this.critical().length },
    { v: 'PENDING' as View, label: 'alerts.fPending' as const, count: this.pending().length },
    { v: 'RESOLVED' as View, label: 'alerts.fResolved' as const, count: 0 },
  ]);

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      this.store.revision();
      if (!c) return;
      void this.api
        .get<AlertDto[]>(`/centers/${c}/alerts`, { state: 'ALL' })
        .then((a) => this.all.set(a));
      void this.api
        .get<IncidentDto[]>(`/centers/${c}/incidents`, { status: 'OPEN' })
        .then((i) => this.incidents.set(i));
    });
    effect(() => {
      const c = this.session.centerId();
      if (c && this.session.can('alert.manage'))
        void this.api.get<UserListItemDto[]>(`/centers/${c}/users`).then((u) => this.people.set(u));
    });
  }

  onPick(p: ScenePick | null): void {
    if (p?.kind === 'dog' && this.canvas()?.use2d()) this.drawerDog.set(p.id);
  }
  toggleAlert(id: string): void {
    this.selAlerts.update((s) => toggled(s, id));
  }
  toggleIncident(id: string): void {
    this.selIncidents.update((s) => toggled(s, id));
  }
  toggleAllAlerts(): void {
    this.selAlerts.set(
      this.allAlertsSelected() ? new Set() : new Set(this.openVisible().map((a) => a.id)),
    );
  }
  toggleAllIncidents(): void {
    this.selIncidents.set(
      this.allIncidentsSelected() ? new Set() : new Set(this.incidents().map((i) => i.id)),
    );
  }
  clearSelection(): void {
    this.selAlerts.set(new Set());
    this.selIncidents.set(new Set());
  }
  openBulk(): void {
    this.bulkNote = '';
    this.bulkOpen.set(true);
  }
  /**
   * Resuelve todo lo seleccionado con la misma nota. Primero las incidencias (su nota pasa también
   * a la alerta que generaron) y después las alertas que sigan abiertas.
   */
  async confirmBulk(): Promise<void> {
    const c = this.session.centerId();
    const note = this.bulkNote.trim();
    const incidentIds = this.selectedIncidents().map((i) => i.id);
    const alertIds = this.selectedAlerts().map((a) => a.id);
    if (!c || !note || !(incidentIds.length + alertIds.length)) return;
    this.bulkBusy.set(true);
    try {
      let count = 0;
      if (incidentIds.length)
        count += (
          await this.api.post<{ resolved: number }>(`/centers/${c}/incidents/resolve`, {
            ids: incidentIds,
            note,
          })
        ).resolved;
      if (alertIds.length)
        count += (
          await this.api.post<{ resolved: number }>(`/centers/${c}/alerts/resolve`, {
            ids: alertIds,
            note,
          })
        ).resolved;
      toast(this.i18n.t('bulk.resolvedToast', { count }), 'success');
      this.clearSelection();
      this.bulkOpen.set(false);
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.bulkBusy.set(false);
    }
  }
  setView(v: View): void {
    this.view.set(v);
  }
  locate(a: AlertDto): void {
    if (a.dogId) this.focus.set({ kind: 'dog', id: a.dogId });
    else if (a.sceneKey) this.focus.set({ kind: 'location', id: a.sceneKey });
  }
  canFollow(a: AlertDto): boolean {
    return this.session.can('alert.manage') || a.assignedTo?.id === this.session.me()?.user?.id;
  }
  /** El seguimiento necesita responsable: si la alerta no tiene, se elige en un modal. */
  startFollow(a: AlertDto): void {
    if (a.assignedTo) {
      void this.follow(a);
      return;
    }
    this.followAssignee = '';
    this.followTarget.set(a);
  }
  async confirmFollow(): Promise<void> {
    const a = this.followTarget();
    if (!a || !this.followAssignee) return;
    this.following.set(a.id);
    try {
      await this.api.patch(`/alerts/${a.id}`, { assignedToId: this.followAssignee });
    } catch (e) {
      toast(this.i18n.error(e), 'error');
      this.following.set(null);
      return;
    }
    this.followTarget.set(null);
    await this.follow(a);
  }
  /** «Hacer seguimiento»: crea la tarea en el tablero kanban de Seguimientos. */
  async follow(a: AlertDto): Promise<void> {
    this.following.set(a.id);
    try {
      const task = await this.api.post<{ id: string; stage: TrackingStage }>(
        `/alerts/${a.id}/tracking`,
      );
      this.all.update((list) =>
        list.map((x) =>
          x.id === a.id
            ? {
                ...x,
                state: x.state === 'OPEN' ? 'ACKNOWLEDGED' : x.state,
                tracking: { id: task.id, stage: task.stage },
              }
            : x,
        ),
      );
      toast(this.i18n.t('alerts.followCreated'), 'success');
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.following.set(null);
    }
  }
  async assign(a: AlertDto, userId: string): Promise<void> {
    await this.api
      .patch(`/alerts/${a.id}`, { assignedToId: userId || null })
      .catch((e: Error) => toast(this.i18n.error(e), 'error'));
    await this.store.refresh();
  }
  async toggleEvidence(i: IncidentDto): Promise<void> {
    if (this.evidence().has(i.id)) {
      this.evidence.update((m) => {
        const n = new Map(m);
        n.delete(i.id);
        return n;
      });
      return;
    }
    try {
      const ev = await this.api.get<IncidentEvidenceDto[]>(`/incidents/${i.id}/evidence`);
      this.evidence.update((m) => new Map(m).set(i.id, ev));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }
  resolveIncident(i: IncidentDto): void {
    this.resolution = '';
    this.resolving.set(i);
  }
  async confirmResolveIncident(): Promise<void> {
    const i = this.resolving();
    const resolution = this.resolution.trim();
    if (!i || !resolution) return;
    this.resolvingBusy.set(true);
    try {
      await this.api.patch(`/incidents/${i.id}`, { status: 'RESOLVED', resolution });
      this.resolving.set(null);
      toast(this.i18n.t('alerts.incidentResolved'), 'success');
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.resolvingBusy.set(false);
    }
  }
  ago = fmtAgo;
  dateTime = fmtDateTime;
}

function toggled(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
