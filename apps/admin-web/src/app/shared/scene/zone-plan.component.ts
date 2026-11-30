import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { SceneFilter, ScenePick } from '@kanimasave/scene';
import type { SceneSnapshotDto } from '@kanimasave/shared';

type PlanDog = SceneSnapshotDto['dogs'][number];
import { I18n, TPipe, type TKey } from '../../core/i18n/i18n.service';

const STATE_STYLE: Record<string, string> = {
  IN_BOX: 'bg-cyan-500/15 border-cyan-400/50 text-cyan-100',
  ON_WALK: 'bg-emerald-500/15 border-emerald-400/60 text-emerald-100',
  VET_PENDING: 'bg-amber-500/20 border-amber-400/70 text-amber-100',
  NEEDS_ATTENTION: 'bg-red-500/25 border-red-400/80 text-red-100',
  UNAVAILABLE: 'bg-slate-500/20 border-slate-400/50 text-slate-300',
};
const STATE_ICON: Record<string, string> = {
  IN_BOX: 'ki-home-2',
  ON_WALK: 'ki-route',
  VET_PENDING: 'ki-time',
  NEEDS_ATTENTION: 'ki-information-2',
  UNAVAILABLE: 'ki-minus-circle',
};
/** «Días sin paseo» abierta: amarillo intenso, distinto del ámbar de «revisión pendiente». */
const OVERDUE_STYLE = 'bg-yellow-400/30 border-yellow-300 text-yellow-50';
const OVERDUE_ICON = 'ki-calendar-remove';
/** Estados de aviso: se marcan con color e icono; la fila muestra la ubicación en lugar del texto. */
const WARNING_STATES = new Set(['VET_PENDING', 'NEEDS_ATTENTION']);

/**
 * Plano 2D de zonas: alternativa accesible a la escena 3D (WebGL ausente, movimiento reducido,
 * lectores de pantalla). Misma información y mismas acciones de selección.
 */
@Component({
  selector: 'cnp-zone-plan',
  imports: [NgTemplateOutlet, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block overflow-auto p-4 text-sm',
    role: 'region',
    '[attr.aria-label]': "i18n.t('plan.region')",
  },
  template: `
    <div class="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <i class="ki-filled ki-map"></i> {{ 'plan.intro' | t }}
      <span class="ms-auto flex items-center gap-3">
        <span class="flex items-center gap-1"
          ><ng-container *ngTemplateOutlet="medIcon" />{{ 'plan.legendHealth' | t }}</span
        >
        <span class="flex items-center gap-1"
          ><ng-container *ngTemplateOutlet="mealIcon" />{{ 'plan.legendMeal' | t }}</span
        >
        <span class="flex items-center gap-1"
          ><ng-container *ngTemplateOutlet="overdueIcon" />{{
            'alertKind.DAYS_WITHOUT_WALK' | t
          }}</span
        >
      </span>
    </div>
    <div class="grid gap-2" style="grid-template-columns: repeat(auto-fill, minmax(150px, 1fr))">
      @for (box of boxes(); track box.id) {
        <section
          class="rounded-lg border border-border bg-card p-2"
          [attr.aria-label]="'common.boxN' | t: { code: box.code }"
        >
          <button
            type="button"
            class="mb-1 flex w-full items-center justify-between text-left font-semibold text-foreground hover:text-primary"
            (click)="
              pick.emit({
                kind: 'location',
                id: box.id,
                sceneKey: box.sceneKey ?? box.id,
                code: box.code,
              })
            "
          >
            <span><i class="ki-filled ki-home-2 text-muted-foreground"></i> {{ box.code }}</span>
            @if (box.needsCleaning) {
              <span
                class="ms-auto me-1 flex text-teal-400"
                [title]="'cleaning.overdue' | t"
                [attr.aria-label]="'cleaning.overdue' | t"
                ><i class="ki-filled ki-brush"></i
              ></span>
            }
            @if (box.alert) {
              <span
                class="kt-badge kt-badge-sm kt-badge-destructive"
                [title]="'plan.alert' | t"
                [attr.aria-label]="'plan.alert' | t"
                ><i class="ki-filled ki-information-2"></i
              ></span>
            }
          </button>
          <ul class="flex flex-col gap-1">
            @for (d of box.dogs; track d.id) {
              <li>
                <button
                  type="button"
                  class="flex w-full items-center gap-1.5 rounded-md border px-1.5 py-1 text-left text-xs"
                  [class]="style(d)"
                  [class.opacity-40]="dim(d)"
                  (click)="pick.emit({ kind: 'dog', id: d.id })"
                  [attr.aria-label]="aria(d)"
                >
                  <i class="ki-filled shrink-0" [class]="icon(d)" [title]="label(d.sceneState)"></i>
                  <span class="min-w-[3ch] truncate font-medium">{{ d.name }}</span>
                  <ng-container *ngTemplateOutlet="marks; context: { $implicit: d }" />
                  <span class="ms-auto min-w-0 truncate opacity-80">{{ rowLabel(d) }}</span>
                </button>
              </li>
            } @empty {
              <li class="text-xs text-muted-foreground">{{ 'plan.free' | t }}</li>
            }
          </ul>
        </section>
      }
    </div>
    @if (unplaced().length) {
      <h3 class="mt-4 mb-2 font-semibold">{{ 'plan.yard' | t }}</h3>
      <div class="flex flex-wrap gap-1.5">
        @for (d of unplaced(); track d.id) {
          <button
            type="button"
            class="flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
            [class]="style(d)"
            (click)="pick.emit({ kind: 'dog', id: d.id })"
            [attr.aria-label]="aria(d)"
          >
            {{ d.name }} · {{ rowLabel(d) }}
            <ng-container *ngTemplateOutlet="marks; context: { $implicit: d }" />
          </button>
        }
      </div>
    }
    <h3 class="mt-4 mb-2 font-semibold">
      {{ 'plan.walks' | t }}
      <span class="text-xs font-normal text-muted-foreground">{{ 'plan.notLocation' | t }}</span>
    </h3>
    <ul class="flex flex-col gap-1.5">
      @for (w of snapshot()?.walks ?? []; track w.id) {
        <li>
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-md border border-emerald-400/50 bg-emerald-500/10 px-2 py-1.5 text-left text-xs"
            (click)="pick.emit({ kind: 'walker', id: w.walker.id, walkId: w.id })"
          >
            <i class="ki-filled ki-route text-emerald-300"></i> {{ w.walker.displayName }} ·
            {{ names(w.dogIds) }}
            @if (w.tooLong) {
              <span class="ms-auto kt-badge kt-badge-sm kt-badge-warning">{{
                'alertKind.WALK_TOO_LONG' | t
              }}</span>
            }
          </button>
        </li>
      } @empty {
        <li class="text-xs text-muted-foreground">{{ 'dash.noWalks' | t }}</li>
      }
    </ul>

    <!-- Incidencias de un vistazo: lesión/salud y comida de un turno pasado sin registrar. -->
    <ng-template #marks let-d>
      @if (d.healthWarning || d.missedMeals.length || overdueMark(d)) {
        <span class="flex shrink-0 items-center gap-0.5">
          @if (overdueMark(d)) {
            <span [title]="'alertKind.DAYS_WITHOUT_WALK' | t" class="flex"
              ><ng-container *ngTemplateOutlet="overdueIcon"
            /></span>
          }
          @if (d.healthWarning) {
            <span [title]="'plan.healthWarning' | t" class="flex"
              ><ng-container *ngTemplateOutlet="medIcon"
            /></span>
          }
          @if (d.missedMeals.length) {
            <span [title]="mealTitle(d)" class="flex"
              ><ng-container *ngTemplateOutlet="mealIcon"
            /></span>
          }
        </span>
      }
    </ng-template>
    <ng-template #medIcon>
      <span
        class="inline-flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-white shadow-sm ring-1 ring-red-600/50"
        aria-hidden="true"
        ><svg viewBox="0 0 16 16" class="size-3">
          <path fill="#dc2626" d="M6 1.5h4v4.5h4.5v4H10v4.5H6V10H1.5V6H6z" /></svg
      ></span>
    </ng-template>
    <ng-template #overdueIcon>
      <span
        class="inline-flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-yellow-300 text-[11px] leading-none text-yellow-950 shadow-sm"
        aria-hidden="true"
        ><i class="ki-filled ki-calendar-remove"></i
      ></span>
    </ng-template>
    <ng-template #mealIcon>
      <span
        class="inline-flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-amber-400 text-[11px] leading-none text-amber-950 shadow-sm"
        aria-hidden="true"
        ><i class="ki-filled ki-coffee"></i
      ></span>
    </ng-template>
  `,
})
export class ZonePlanComponent {
  readonly snapshot = input<SceneSnapshotDto | null>(null);
  readonly filter = input<SceneFilter>('ALL');
  readonly pick = output<ScenePick>();
  readonly i18n = inject(I18n);

  readonly boxes = computed(() => {
    const s = this.snapshot();
    if (!s) return [];
    const alerted = new Set(
      s.alerts
        .filter((a) => a.severity === 'CRITICAL' || a.severity === 'HIGH')
        .map((a) => a.sceneKey),
    );
    const collator = new Intl.Collator('es', { numeric: true });
    return s.locations
      .filter((l) => l.type === 'BOX')
      .sort((a, b) => collator.compare(a.code, b.code))
      .map((l) => {
        const dogs = s.dogs.filter((d) => d.boxCode === l.code);
        return {
          ...l,
          // Igual que la escena 3D: un perro «Necesita atención» marca su box aunque la alerta no lo nombre.
          alert:
            (!!l.sceneKey && alerted.has(l.sceneKey)) ||
            dogs.some((d) => d.sceneState === 'NEEDS_ATTENTION'),
          dogs,
        };
      });
  });

  readonly unplaced = computed(() => (this.snapshot()?.dogs ?? []).filter((d) => !d.boxCode));

  mealTitle(d: PlanDog): string {
    const shifts = d.missedMeals
      .map((m) => this.i18n.t(`mealShift.${m}` as TKey).toLowerCase())
      .join(', ');
    return this.i18n.t('plan.missedMeal', { shifts });
  }
  /** Perros que ahora mismo están de paseo (el estado «revisión pendiente» tiene prioridad y lo oculta). */
  private readonly onWalk = computed(
    () => new Set((this.snapshot()?.walks ?? []).flatMap((w) => w.dogIds)),
  );
  /**
   * En estados de aviso (revisión pendiente, necesita atención) la fila indica dónde está el perro
   * (en box o de paseo): el color y el icono ya marcan el aviso y el texto largo no cabe.
   */
  rowLabel(d: PlanDog): string {
    if (!WARNING_STATES.has(d.sceneState)) return this.label(d.sceneState);
    return this.label(this.onWalk().has(d.id) ? 'ON_WALK' : 'IN_BOX');
  }
  aria(d: PlanDog): string {
    const parts = [d.name, this.label(d.sceneState)];
    if (WARNING_STATES.has(d.sceneState)) parts.push(this.rowLabel(d));
    if (d.walkOverdue) parts.push(this.i18n.t('alertKind.DAYS_WITHOUT_WALK'));
    if (d.healthWarning) parts.push(this.i18n.t('plan.healthWarning'));
    if (d.missedMeals.length) parts.push(this.mealTitle(d));
    return parts.join(', ');
  }
  label(s: string): string {
    return this.i18n.tOr(`sceneState.${s}`, s);
  }
  /** El amarillo de «Días sin paseo» se aplica al perro en box; rojo y ámbar (revisión) mandan. */
  private overdueColor(d: PlanDog): boolean {
    return d.walkOverdue && d.sceneState === 'IN_BOX';
  }
  /** Si el color lo marca otro estado, el calendario amarillo sigue indicando «Días sin paseo». */
  overdueMark(d: PlanDog): boolean {
    return d.walkOverdue && !this.overdueColor(d);
  }
  style(d: PlanDog): string {
    return this.overdueColor(d) ? OVERDUE_STYLE : (STATE_STYLE[d.sceneState] ?? '');
  }
  icon(d: PlanDog): string {
    return this.overdueColor(d) ? OVERDUE_ICON : (STATE_ICON[d.sceneState] ?? 'ki-dots-circle');
  }
  dim(d: PlanDog): boolean {
    const s = d.sceneState;
    const f = this.filter();
    if (f === 'ON_WALK') return s !== 'ON_WALK';
    if (f === 'IN_BOX') return s === 'ON_WALK';
    if (f === 'ATTENTION') return s !== 'NEEDS_ATTENTION' && s !== 'VET_PENDING' && !d.walkOverdue;
    return false;
  }
  names(ids: string[]): string {
    const m = new Map((this.snapshot()?.dogs ?? []).map((d) => [d.id, d.name]));
    return ids.map((i) => m.get(i) ?? '—').join(', ');
  }
}
