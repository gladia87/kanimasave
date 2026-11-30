import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  TRACKING_STAGES,
  type TrackingNoteDto,
  type TrackingStage,
  type TrackingTaskDto,
  type UserListItemDto,
} from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { assigneeOptions } from '../../shared/assignees';
import { fmtAgo, fmtDateTime } from '../../shared/format';
import {
  EmptyStateComponent,
  ModalComponent,
  PageHeaderComponent,
  SeverityBadgeComponent,
} from '../../shared/ui/ui';

type Scope = 'ALL' | 'MINE';

/** Estilo de cada columna: punto de color, borde superior e icono. */
const STAGE_STYLE: Record<TrackingStage, { dot: string; bar: string; icon: string }> = {
  TODO: { dot: 'bg-slate-400', bar: 'border-t-slate-400', icon: 'ki-note-2' },
  IN_PROGRESS: { dot: 'bg-sky-500', bar: 'border-t-sky-500', icon: 'ki-setting-4' },
  WAITING: { dot: 'bg-amber-400', bar: 'border-t-amber-400', icon: 'ki-time' },
  DONE: { dot: 'bg-emerald-500', bar: 'border-t-emerald-500', icon: 'ki-check-circle' },
};

/**
 * Seguimientos: tablero kanban de las alertas asignadas a las que se ha dado «Hacer seguimiento».
 * Las tarjetas se arrastran entre columnas (o se mueven con los botones, accesibles por teclado);
 * llevarlas a «Resuelta» resuelve la alerta. Cada tarea guarda su historial y notas.
 */
@Component({
  selector: 'cnp-tracking',
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    SeverityBadgeComponent,
    EmptyStateComponent,
    ModalComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'nav.tracking' | t"
      [subtitle]="'tracking.subtitle' | t"
      icon="ki-kanban"
    >
      <input
        type="search"
        class="kt-input w-56"
        [placeholder]="'tracking.searchPlaceholder' | t"
        [attr.aria-label]="'common.search' | t"
        [ngModel]="query()"
        (ngModelChange)="query.set($event)"
        name="q"
      />
    </cnp-page-header>

    <div
      class="cnp-filter-bar mb-3"
      role="toolbar"
      [attr.aria-label]="'tracking.filtersLabel' | t"
      data-tour="tracking-board"
    >
      <span class="text-sm font-medium"
        ><i class="ki-filled ki-filter"></i> {{ 'common.filters' | t }}</span
      >
      <button
        type="button"
        class="cnp-pill"
        [attr.aria-pressed]="scope() === 'ALL'"
        (click)="scope.set('ALL')"
      >
        {{ 'tracking.fAll' | t: { count: activeCount() } }}
      </button>
      <button
        type="button"
        class="cnp-pill"
        [attr.aria-pressed]="scope() === 'MINE'"
        (click)="scope.set('MINE')"
      >
        {{ 'tracking.fMine' | t: { count: mineCount() } }}
      </button>
      <span class="ms-auto flex flex-wrap items-center gap-3 text-xs">
        @for (s of stages; track s) {
          <span class="flex items-center gap-1"
            ><span class="cnp-legend-dot" [class]="style[s].dot"></span
            >{{ 'trackingStage.' + s | t }}</span
          >
        }
      </span>
    </div>

    @if (loaded() && !tasks().length) {
      <div class="kt-card">
        <cnp-empty
          [title]="'tracking.empty' | t"
          [text]="'tracking.emptyText' | t"
          icon="ki-kanban"
        >
          <a routerLink="/alertas" class="kt-btn kt-btn-outline kt-btn-sm">
            <i class="ki-filled ki-notification-status"></i>{{ 'nav.alerts' | t }}
          </a>
        </cnp-empty>
      </div>
    } @else {
      <div
        class="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4"
        [attr.aria-label]="'tracking.boardLabel' | t"
        role="list"
      >
        @for (s of stages; track s) {
          <section
            class="kt-card flex min-h-[320px] flex-col border-t-4 transition-colors"
            [class]="style[s].bar"
            [class.ring-2]="dragOver() === s"
            [class.ring-primary]="dragOver() === s"
            [attr.aria-label]="'trackingStage.' + s | t"
            role="listitem"
            (dragover)="onDragOver($event, s)"
            (dragleave)="onDragLeave($event, s)"
            (drop)="onDrop($event, s)"
          >
            <header class="flex items-center gap-2 border-b border-border px-4 py-3">
              <i class="ki-filled text-muted-foreground" [class]="style[s].icon"></i>
              <h2 class="text-sm font-semibold">{{ 'trackingStage.' + s | t }}</h2>
              <span class="kt-badge kt-badge-sm kt-badge-outline ms-auto">{{
                columns()[s].length
              }}</span>
            </header>
            <div class="flex grow flex-col gap-2 p-3">
              @for (task of columns()[s]; track task.id) {
                <article
                  class="group cursor-pointer rounded-xl border border-border bg-background p-3 shadow-xs transition hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-primary"
                  [class.opacity-60]="dragging() === task.id"
                  [class.border-t-primary]="dropBefore() === task.id"
                  [class.border-t-4]="dropBefore() === task.id"
                  [class.opacity-80]="s === 'DONE'"
                  [attr.draggable]="s !== 'DONE' && canEdit(task)"
                  tabindex="0"
                  [attr.aria-label]="'tracking.openDetail' | t: { title: task.title }"
                  (dragstart)="onDragStart($event, task)"
                  (dragend)="onDragEnd()"
                  (dragover)="onCardDragOver($event, task)"
                  (click)="open(task)"
                  (keydown.enter)="open(task)"
                >
                  <div class="flex items-start justify-between gap-2">
                    <cnp-severity [severity]="task.severity" />
                    <span class="text-[11px] text-muted-foreground">{{
                      'alertKind.' + task.kind | t
                    }}</span>
                  </div>
                  <h3 class="mt-2 text-sm font-semibold leading-snug">{{ task.title }}</h3>
                  @if (task.dogName) {
                    <div class="mt-1 text-xs text-muted-foreground">
                      <i class="ki-filled ki-abstract-26"></i> {{ task.dogName }}
                    </div>
                  }
                  <div
                    class="mt-3 flex items-center gap-2 border-t border-border pt-2 text-xs text-muted-foreground"
                  >
                    <span class="flex min-w-0 items-center gap-1 truncate">
                      <i class="ki-filled ki-user"></i>
                      {{ task.assignedTo?.displayName ?? ('alerts.unassigned' | t) }}
                    </span>
                    <span class="ms-auto flex shrink-0 items-center gap-2">
                      @if (noteCount(task); as n) {
                        <span [attr.title]="'tracking.notesCount' | t: { count: n }"
                          ><i class="ki-filled ki-message-text-2"></i> {{ n }}</span
                        >
                      }
                      <span [attr.title]="dateTime(task.updatedAt)"
                        ><i class="ki-filled ki-time"></i> {{ ago(task.updatedAt) }}</span
                      >
                    </span>
                  </div>
                  @if (s !== 'DONE' && canEdit(task)) {
                    <div
                      class="mt-2 flex justify-end gap-1 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
                    >
                      @if (prev(s); as p) {
                        <button
                          type="button"
                          class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-xs"
                          [attr.aria-label]="'tracking.moveTo' | t: { stage: stageLabel(p) }"
                          [attr.title]="'tracking.moveTo' | t: { stage: stageLabel(p) }"
                          (click)="$event.stopPropagation(); move(task, p)"
                        >
                          <i class="ki-filled ki-left"></i>
                        </button>
                      }
                      @if (next(s); as n) {
                        <button
                          type="button"
                          class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-xs"
                          [attr.aria-label]="'tracking.moveTo' | t: { stage: stageLabel(n) }"
                          [attr.title]="'tracking.moveTo' | t: { stage: stageLabel(n) }"
                          (click)="$event.stopPropagation(); move(task, n)"
                        >
                          <i class="ki-filled ki-right"></i>
                        </button>
                      }
                    </div>
                  }
                </article>
              } @empty {
                <p
                  class="flex grow items-center justify-center rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground"
                >
                  {{ (s === 'DONE' ? 'tracking.dropDone' : 'tracking.columnEmpty') | t }}
                </p>
              }
            </div>
          </section>
        }
      </div>
    }

    <cnp-modal
      [open]="!!selected()"
      [title]="selected()?.title ?? ''"
      width="640px"
      (closed)="close()"
    >
      @if (selected(); as t) {
        <div class="flex flex-col gap-4 text-sm">
          <div class="flex flex-wrap items-center gap-2">
            <cnp-severity [severity]="t.severity" />
            <span class="kt-badge kt-badge-sm kt-badge-outline">{{
              'alertKind.' + t.kind | t
            }}</span>
            <span class="kt-badge kt-badge-sm kt-badge-outline">
              <span class="cnp-legend-dot" [class]="style[t.stage].dot"></span>
              {{ 'trackingStage.' + t.stage | t }}
            </span>
            @if (t.dogId) {
              <a
                class="kt-link kt-link-underlined text-xs"
                [routerLink]="['/perros', t.dogId]"
                (click)="close()"
                ><i class="ki-filled ki-abstract-26"></i> {{ t.dogName }}</a
              >
            }
          </div>
          @if (t.description) {
            <p class="text-muted-foreground">{{ t.description }}</p>
          }
          <div class="text-xs text-muted-foreground">
            {{
              'tracking.createdBy'
                | t: { name: t.createdBy?.displayName ?? '—', date: dateTime(t.createdAt) }
            }}
          </div>

          @if (t.stage === 'DONE') {
            <div
              class="flex flex-col gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3"
              role="status"
            >
              <span class="flex items-center gap-2 font-medium">
                <i class="ki-filled ki-check-circle text-emerald-500"></i>
                {{ 'tracking.closed' | t: { date: dateTime(t.completedAt) } }}
              </span>
              @if (closingNoteOf(t); as cn) {
                <div>
                  <span class="text-xs font-medium text-muted-foreground"
                    >{{ 'tracking.closingNote' | t }} · {{ cn.author?.displayName ?? '—' }}</span
                  >
                  <p class="mt-1 whitespace-pre-line">{{ cn.body }}</p>
                </div>
              }
            </div>
          } @else if (canEdit(t)) {
            <div class="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div>
                <span class="mb-1 block text-xs font-medium">{{ 'common.status' | t }}</span>
                <div class="kt-toggle-group flex flex-wrap gap-1" role="group">
                  @for (s of stages; track s) {
                    <button
                      type="button"
                      class="cnp-pill"
                      [attr.aria-pressed]="t.stage === s"
                      (click)="move(t, s)"
                    >
                      <span class="cnp-legend-dot" [class]="style[s].dot"></span
                      >{{ 'trackingStage.' + s | t }}
                    </button>
                  }
                </div>
              </div>
              @if (session.can('alert.manage')) {
                <label class="flex flex-col gap-1">
                  <span class="text-xs font-medium">{{ 'tracking.owner' | t }}</span>
                  <select
                    class="kt-select kt-select-sm w-48"
                    [ngModel]="t.assignedTo?.id ?? ''"
                    (ngModelChange)="reassign(t, $event)"
                    name="owner"
                  >
                    <option value="">{{ 'alerts.unassigned' | t }}</option>
                    @for (u of assignees(); track u.id) {
                      <option [value]="u.id">{{ u.label }}</option>
                    }
                  </select>
                </label>
              } @else {
                <div class="flex flex-col gap-1">
                  <span class="text-xs font-medium">{{ 'tracking.owner' | t }}</span>
                  <span>{{ t.assignedTo?.displayName ?? ('alerts.unassigned' | t) }}</span>
                </div>
              }
            </div>
          }

          <div>
            <h4 class="cnp-section-title mb-2">
              <i class="ki-filled ki-time"></i>{{ 'tracking.history' | t }}
            </h4>
            <ol class="relative ms-2 flex flex-col gap-3 border-s border-border ps-4">
              @for (n of t.notes; track n.id) {
                <li class="relative">
                  <span
                    class="absolute -start-[21px] top-1 size-2.5 rounded-full ring-2 ring-background"
                    [class]="n.toStage ? style[n.toStage].dot : 'bg-primary'"
                  ></span>
                  <div class="text-xs text-muted-foreground">
                    <b class="text-foreground">{{
                      n.author?.displayName ?? ('tracking.system' | t)
                    }}</b>
                    · {{ dateTime(n.createdAt) }}
                  </div>
                  @if (n.body) {
                    <p class="mt-1 whitespace-pre-line rounded-lg bg-muted/50 p-2">{{ n.body }}</p>
                  } @else {
                    <p class="mt-0.5">{{ historyText(n) }}</p>
                  }
                </li>
              }
            </ol>
          </div>

          @if (t.stage !== 'DONE' && canEdit(t)) {
            <form class="flex flex-col gap-2" (ngSubmit)="addNote(t)">
              <label class="text-xs font-medium" for="tracking-note">{{
                'tracking.addNote' | t
              }}</label>
              <textarea
                id="tracking-note"
                class="kt-textarea"
                rows="3"
                maxlength="2000"
                [placeholder]="'tracking.notePlaceholder' | t"
                [ngModel]="note()"
                (ngModelChange)="note.set($event)"
                name="note"
              ></textarea>
              <div class="flex justify-end">
                <button
                  type="submit"
                  class="kt-btn kt-btn-primary kt-btn-sm"
                  [disabled]="!note().trim() || saving()"
                >
                  <i class="ki-filled ki-message-add"></i>{{ 'tracking.addNote' | t }}
                </button>
              </div>
            </form>
          }
        </div>
      }
      <div footer class="flex w-full justify-between gap-2">
        <a routerLink="/alertas" class="kt-btn kt-btn-ghost kt-btn-sm" (click)="close()">
          <i class="ki-filled ki-notification-status"></i>{{ 'tracking.goToAlerts' | t }}
        </a>
        <button type="button" class="kt-btn kt-btn-outline kt-btn-sm" (click)="close()">
          {{ 'common.close' | t }}
        </button>
      </div>
    </cnp-modal>

    <!-- Aviso de cierre al pasar una tarea a «Resuelta» (con nota de cierre opcional) -->
    <cnp-modal
      [open]="!!closing()"
      [title]="'tracking.closeTitle' | t"
      width="520px"
      (closed)="cancelClose()"
    >
      @if (closing(); as c) {
        <form
          id="tracking-close-form"
          class="flex flex-col gap-4 text-sm"
          (ngSubmit)="confirmClose()"
        >
          <div class="kt-alert kt-alert-warning" role="alert">
            <i class="ki-filled ki-information-2"></i>
            <span>{{ 'tracking.closeWarning' | t: { title: c.task.title } }}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <cnp-severity [severity]="c.task.severity" />
            <span class="font-semibold">{{ c.task.title }}</span>
            @if (c.task.dogName) {
              <span class="text-xs text-muted-foreground"
                ><i class="ki-filled ki-abstract-26"></i> {{ c.task.dogName }}</span
              >
            }
          </div>
          <div class="flex flex-col gap-1">
            <label class="text-xs font-medium" for="tracking-close-note">{{
              'tracking.closeNote' | t
            }}</label>
            <textarea
              id="tracking-close-note"
              class="kt-textarea"
              rows="4"
              maxlength="2000"
              [placeholder]="'tracking.closeNotePlaceholder' | t"
              [ngModel]="closingNote()"
              (ngModelChange)="closingNote.set($event)"
              name="closingNote"
            ></textarea>
          </div>
        </form>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline kt-btn-sm" (click)="cancelClose()">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="submit"
          form="tracking-close-form"
          class="kt-btn kt-btn-primary kt-btn-sm"
          [disabled]="saving()"
        >
          <i class="ki-filled ki-check-circle"></i>{{ 'tracking.closeConfirm' | t }}
        </button>
      </div>
    </cnp-modal>
  `,
})
export class TrackingComponent {
  readonly session = inject(Session);
  private readonly store = inject(CenterStore);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly stages = TRACKING_STAGES;
  readonly style = STAGE_STYLE;
  readonly tasks = signal<TrackingTaskDto[]>([]);
  readonly loaded = signal(false);
  readonly people = signal<UserListItemDto[]>([]);
  readonly scope = signal<Scope>('ALL');
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly note = signal('');
  readonly saving = signal(false);
  /** Tarea pendiente de confirmar su paso a «Resuelta». */
  readonly closing = signal<{ task: TrackingTaskDto } | null>(null);
  readonly closingNote = signal('');
  readonly dragging = signal<string | null>(null);
  readonly dragOver = signal<TrackingStage | null>(null);
  readonly dropBefore = signal<string | null>(null);

  private readonly meId = computed(() => this.session.me()?.user?.id ?? null);
  /** Opciones de responsable: «Yo (nombre)» primero y luego el resto del equipo. */
  readonly assignees = computed(() => {
    const id = this.meId();
    return assigneeOptions(
      this.people(),
      id ? { id, name: this.session.displayName() } : null,
      (name) => this.i18n.t('alerts.assignMe', { name }),
    );
  });
  readonly selected = computed(() => this.tasks().find((t) => t.id === this.selectedId()) ?? null);
  readonly activeCount = computed(() => this.tasks().filter((t) => t.stage !== 'DONE').length);
  readonly mineCount = computed(
    () => this.tasks().filter((t) => t.stage !== 'DONE' && t.assignedTo?.id === this.meId()).length,
  );
  private readonly filtered = computed(() => {
    const q = this.query().trim().toLocaleLowerCase();
    const me = this.meId();
    return this.tasks().filter(
      (t) =>
        (this.scope() === 'ALL' || t.assignedTo?.id === me) &&
        (!q ||
          t.title.toLocaleLowerCase().includes(q) ||
          (t.dogName ?? '').toLocaleLowerCase().includes(q) ||
          (t.assignedTo?.displayName ?? '').toLocaleLowerCase().includes(q)),
    );
  });
  readonly columns = computed(() => {
    const out: Record<TrackingStage, TrackingTaskDto[]> = {
      TODO: [],
      IN_PROGRESS: [],
      WAITING: [],
      DONE: [],
    };
    for (const t of this.filtered()) out[t.stage].push(t);
    for (const s of ['TODO', 'IN_PROGRESS', 'WAITING'] as const)
      out[s].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
    out.DONE.sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
    return out;
  });

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      this.store.revision();
      if (c) void this.load(c);
    });
    effect(() => {
      const c = this.session.centerId();
      if (c && this.session.can('alert.manage'))
        void this.api.get<UserListItemDto[]>(`/centers/${c}/users`).then((u) => this.people.set(u));
    });
    // Enlace directo desde Alertas: /seguimientos?tarea=<id>
    this.route.queryParamMap.subscribe((p) => {
      const id = p.get('tarea');
      if (id) this.selectedId.set(id);
    });
  }

  private async load(centerId: string): Promise<void> {
    try {
      const rows = await this.api.get<TrackingTaskDto[]>(`/centers/${centerId}/tracking`);
      if (centerId !== this.session.centerId()) return;
      this.tasks.set(rows);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.loaded.set(true);
    }
  }

  private reload(): Promise<void> {
    const c = this.session.centerId();
    return c ? this.load(c) : Promise.resolve();
  }

  canEdit(t: TrackingTaskDto): boolean {
    const me = this.meId();
    return this.session.can('alert.manage') || t.assignedTo?.id === me || t.createdBy?.id === me;
  }
  noteCount(t: TrackingTaskDto): number {
    return t.notes.filter((n) => n.body).length;
  }
  prev(s: TrackingStage): TrackingStage | null {
    return this.stages[this.stages.indexOf(s) - 1] ?? null;
  }
  next(s: TrackingStage): TrackingStage | null {
    return this.stages[this.stages.indexOf(s) + 1] ?? null;
  }
  stageLabel(s: TrackingStage): string {
    return this.i18n.t(`trackingStage.${s}`);
  }
  historyText(n: TrackingNoteDto): string {
    if (!n.toStage) return '';
    const first = this.selected()?.notes[0]?.id === n.id;
    return first && n.toStage === 'TODO'
      ? this.i18n.t('tracking.hStarted')
      : this.i18n.t('tracking.hMoved', { stage: this.stageLabel(n.toStage) });
  }

  open(t: TrackingTaskDto): void {
    this.note.set('');
    this.selectedId.set(t.id);
  }
  close(): void {
    this.selectedId.set(null);
    if (this.route.snapshot.queryParamMap.has('tarea'))
      void this.router.navigate([], { queryParams: { tarea: null }, replaceUrl: true });
  }

  /* ------------------------------------------------------------ arrastrar y soltar */

  onDragStart(e: DragEvent, t: TrackingTaskDto): void {
    if (t.stage === 'DONE' || !this.canEdit(t)) {
      e.preventDefault();
      return;
    }
    this.dragging.set(t.id);
    e.dataTransfer?.setData('text/plain', t.id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }
  onDragEnd(): void {
    this.dragging.set(null);
    this.dragOver.set(null);
    this.dropBefore.set(null);
  }
  onDragOver(e: DragEvent, s: TrackingStage): void {
    if (!this.dragging()) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    this.dragOver.set(s);
  }
  onDragLeave(e: DragEvent, s: TrackingStage): void {
    const to = e.relatedTarget as Node | null;
    if (to && (e.currentTarget as HTMLElement).contains(to)) return;
    if (this.dragOver() === s) {
      this.dragOver.set(null);
      this.dropBefore.set(null);
    }
  }
  /** Inserta antes de la tarjeta si el puntero está en su mitad superior; si no, después. */
  onCardDragOver(e: DragEvent, t: TrackingTaskDto): void {
    if (!this.dragging() || t.id === this.dragging()) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.clientY < r.top + r.height / 2) {
      this.dropBefore.set(t.id);
    } else {
      const col = this.columns()[t.stage];
      this.dropBefore.set(col[col.indexOf(t) + 1]?.id ?? null);
    }
  }
  onDrop(e: DragEvent, s: TrackingStage): void {
    e.preventDefault();
    const id = this.dragging() ?? e.dataTransfer?.getData('text/plain');
    const before = this.dropBefore();
    this.onDragEnd();
    const task = this.tasks().find((t) => t.id === id);
    if (task) void this.move(task, s, before);
  }

  /** Posición intermedia entre los vecinos del hueco destino (orden fraccional). */
  private positionFor(s: TrackingStage, movingId: string, beforeId: string | null): number {
    const col = this.columns()[s].filter((t) => t.id !== movingId);
    const idx = beforeId ? col.findIndex((t) => t.id === beforeId) : -1;
    const at = idx < 0 ? col.length : idx;
    const prev = col[at - 1]?.position;
    const next = col[at]?.position;
    if (prev === undefined && next === undefined) return 0;
    if (prev === undefined) return next! - 1;
    if (next === undefined) return prev + 1;
    return (prev + next) / 2;
  }

  /** Nota escrita al cerrar: la primera con texto tras el último paso a «Resuelta». */
  closingNoteOf(t: TrackingTaskDto): TrackingNoteDto | null {
    const i = t.notes.map((n) => n.toStage).lastIndexOf('DONE');
    const n = i >= 0 ? t.notes[i + 1] : undefined;
    return n?.body ? n : null;
  }

  /** Pasar a «Resuelta» no es inmediato: primero se avisa del cierre con un modal. */
  move(t: TrackingTaskDto, stage: TrackingStage, beforeId: string | null = null): Promise<void> {
    if (t.stage === 'DONE') return Promise.resolve();
    if (stage === 'DONE') {
      // Un modal cada vez: el detalle se cierra antes de mostrar el aviso.
      if (this.selectedId()) this.close();
      this.closingNote.set('');
      this.closing.set({ task: t });
      return Promise.resolve();
    }
    return this.applyMove(t, stage, beforeId);
  }

  cancelClose(): void {
    this.closing.set(null);
    this.closingNote.set('');
  }

  async confirmClose(): Promise<void> {
    const c = this.closing();
    if (!c || this.saving()) return;
    this.saving.set(true);
    const note = this.closingNote().trim();
    this.closing.set(null);
    this.closingNote.set('');
    try {
      await this.applyMove(c.task, 'DONE', null, note);
    } finally {
      this.saving.set(false);
    }
  }

  private async applyMove(
    t: TrackingTaskDto,
    stage: TrackingStage,
    beforeId: string | null,
    note = '',
  ): Promise<void> {
    const changesStage = stage !== t.stage;
    const position = stage === 'DONE' ? t.position : this.positionFor(stage, t.id, beforeId);
    if (!changesStage && position === t.position) return;
    // Optimista: la tarjeta cambia de columna al instante; se revierte recargando si falla.
    this.tasks.update((all) =>
      all.map((x) =>
        x.id === t.id
          ? {
              ...x,
              stage,
              position,
              completedAt: stage === 'DONE' ? new Date().toISOString() : x.completedAt,
            }
          : x,
      ),
    );
    try {
      const upd = await this.api.patch<TrackingTaskDto>(`/tracking/${t.id}`, {
        ...(changesStage ? { stage } : {}),
        position,
        ...(note ? { note } : {}),
      });
      this.replace(upd);
      if (changesStage)
        toast(
          stage === 'DONE'
            ? this.i18n.t('tracking.doneToast')
            : this.i18n.t('tracking.moved', { stage: this.stageLabel(stage) }),
          'success',
        );
    } catch (e) {
      toast(this.i18n.error(e), 'error');
      await this.reload();
    }
  }

  async reassign(t: TrackingTaskDto, userId: string): Promise<void> {
    try {
      this.replace(
        await this.api.patch<TrackingTaskDto>(`/tracking/${t.id}`, {
          assignedToId: userId || null,
        }),
      );
    } catch (e) {
      toast(this.i18n.error(e), 'error');
      await this.reload();
    }
  }

  async addNote(t: TrackingTaskDto): Promise<void> {
    const body = this.note().trim();
    if (!body) return;
    this.saving.set(true);
    try {
      this.replace(await this.api.post<TrackingTaskDto>(`/tracking/${t.id}/notes`, { body }));
      this.note.set('');
      toast(this.i18n.t('tracking.noteAdded'), 'success');
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.saving.set(false);
    }
  }

  private replace(t: TrackingTaskDto): void {
    this.tasks.update((all) => all.map((x) => (x.id === t.id ? t : x)));
  }

  ago = fmtAgo;
  dateTime = fmtDateTime;
}
