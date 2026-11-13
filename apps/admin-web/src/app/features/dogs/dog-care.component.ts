import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type {
  DogCareDto,
  DogDetailDto,
  DoseSlotDto,
  FeedingIntake,
  FeedingRecordDto,
  InventoryItemDto,
  MealShift,
  VetFollowUpDto,
} from '@kanimasave/shared';
import { localDate, localTime } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtDate, fmtDateTime, fmtTime } from '../../shared/format';
import { EmptyStateComponent, SeverityBadgeComponent } from '../../shared/ui/ui';

const SHIFTS: MealShift[] = ['MORNING', 'MIDDAY', 'EVENING'];

/**
 * Cuidados y alimentación en la ficha del perro: tomas de hoy, pautas, seguimientos, incidencias
 * para veterinaria, plan de alimentación y comidas de los últimos 14 días.
 */
@Component({
  selector: 'cnp-dog-care',
  imports: [
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    EmptyStateComponent,
    SeverityBadgeComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = care();
    @switch (view()) {
      @case ('today') {
        <div class="kt-card" data-testid="dog-care-today">
          <div class="kt-card-header min-h-12">
            <h2 class="kt-card-title text-sm">{{ 'dogCare.today' | t }}</h2>
            <a routerLink="/veterinaria" class="kt-btn kt-btn-ghost kt-btn-sm">{{
              'nav.vet' | t
            }}</a>
          </div>
          <div class="kt-card-content flex flex-col gap-2 text-sm">
            @for (s of c?.doses ?? []; track s.planId + s.slot) {
              <ng-container
                [ngTemplateOutlet]="doseRow"
                [ngTemplateOutletContext]="{ $implicit: s }"
              />
            }
            @for (sh of todayMeals(); track sh.shift) {
              <div class="cnp-list-item flex-wrap" [attr.data-testid]="'meal-' + sh.shift">
                <span class="w-11 shrink-0 font-mono font-bold" [class.text-amber-300]="sh.late">{{
                  sh.time
                }}</span>
                <i class="ki-filled ki-coffee text-primary"></i>
                <span class="grow">{{ 'mealShift.' + sh.shift | t }}</span>
                @if (sh.record; as r) {
                  @if (!session.can('feeding.write') || (r.intake && editingShift() !== sh.shift)) {
                    <span class="kt-badge kt-badge-sm" [class]="intakeBadge(r.intake)">{{
                      (r.intake ? 'intake.' + r.intake : 'dining.servedNoCheck') | t
                    }}</span>
                    @if (session.can('feeding.write')) {
                      <button
                        type="button"
                        class="kt-btn kt-btn-outline kt-btn-xs"
                        [attr.data-edit-intake-for]="sh.shift"
                        (click)="editIntake(sh.shift)"
                      >
                        <i class="ki-filled ki-notepad-edit"></i>{{ 'common.edit' | t }}
                      </button>
                    }
                  } @else {
                    <div
                      class="flex items-center gap-1"
                      role="group"
                      [attr.data-intake-for]="sh.shift"
                      [attr.aria-label]="'dining.intakeQ' | t"
                    >
                      @for (i of intakes; track i) {
                        <button
                          type="button"
                          class="kt-btn kt-btn-xs"
                          [class]="r.intake === i ? intakeBtn(i) : 'kt-btn-outline'"
                          [attr.aria-pressed]="r.intake === i"
                          [title]="'intake.' + i | t"
                          [disabled]="busyShift() === sh.shift"
                          (click)="setIntake(r, i, sh.shift)"
                        >
                          {{ 'intakeShort.' + i | t }}
                        </button>
                      }
                      <button
                        type="button"
                        class="kt-btn kt-btn-ghost kt-btn-xs"
                        [title]="'dining.undo' | t"
                        [attr.aria-label]="'dining.undo' | t"
                        [disabled]="busyShift() === sh.shift"
                        (click)="undoMeal(r, sh.shift)"
                      >
                        <i class="ki-filled ki-arrow-circle-left"></i>
                      </button>
                    </div>
                  }
                } @else {
                  <span
                    class="kt-badge kt-badge-sm"
                    [class]="sh.late ? 'kt-badge-warning' : 'kt-badge-outline'"
                    >{{ 'dining.pending' | t }}</span
                  >
                  @if (session.can('feeding.write')) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-primary kt-btn-xs"
                      [disabled]="busyShift() === sh.shift"
                      (click)="serveMeal(sh.shift)"
                    >
                      <i class="ki-filled ki-coffee"></i>{{ 'dining.register' | t }}
                    </button>
                  }
                }
              </div>
            }
            @for (i of openIncidents(); track i.id) {
              <div class="cnp-list-item border-red-500/40">
                <cnp-severity [severity]="i.severity" />
                <span class="grow"
                  >{{ incidentType(i.type) }} · {{ 'dogCare.pendingVet' | t }}</span
                >
              </div>
            }
            @for (f of openFollowUps(); track f.id) {
              <div class="cnp-list-item">
                <i class="ki-filled ki-calendar-tick text-cyan-300"></i>
                <span class="grow">{{ f.title ?? ('care.followUpHidden' | t) }}</span>
                <span
                  class="text-xs"
                  [class]="
                    f.dueDate <= (c?.date ?? '') ? 'text-amber-300' : 'text-muted-foreground'
                  "
                  >{{ date(f.dueDate) }}</span
                >
              </div>
            }
            @if (
              c &&
              !c.doses.length &&
              !todayMeals().length &&
              !openIncidents().length &&
              !openFollowUps().length
            ) {
              <p class="text-muted-foreground">{{ 'dogCare.nothing' | t }}</p>
            }
          </div>
        </div>
      }

      @case ('care') {
        <div class="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <h2 class="kt-card-title text-sm">{{ 'care.medsToday' | t }}</h2>
            </div>
            <div class="kt-card-content flex flex-col gap-2 text-sm">
              @for (s of c?.doses ?? []; track s.planId + s.slot) {
                <ng-container
                  [ngTemplateOutlet]="doseRow"
                  [ngTemplateOutletContext]="{ $implicit: s }"
                />
              } @empty {
                <p class="text-muted-foreground">{{ 'care.noDoses' | t }}</p>
              }
            </div>
          </div>
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <h2 class="kt-card-title text-sm">{{ 'dogCare.plans' | t }}</h2>
            </div>
            <div class="kt-card-content flex flex-col gap-2 text-sm">
              @for (p of c?.plans ?? []; track p.id) {
                <div class="cnp-list-item items-start" [class.opacity-60]="!p.active">
                  <i
                    class="ki-filled ki-capsule"
                    [class]="p.active ? 'text-amber-300' : 'text-muted-foreground'"
                  ></i>
                  <div class="grow">
                    <div class="font-semibold">
                      {{ p.medication ?? ('care.medHidden' | t) }}
                      @if (!p.active) {
                        <span class="kt-badge kt-badge-sm kt-badge-outline">{{
                          'dogCare.ended' | t
                        }}</span>
                      }
                    </div>
                    <div class="text-xs text-muted-foreground">
                      {{ p.dose ?? '' }} · {{ p.times.join(', ')
                      }}{{ p.withFood ? ' · ' + ('care.withFood' | t) : '' }}
                    </div>
                    <div class="text-xs text-muted-foreground">
                      {{
                        'care.range'
                          | t
                            : {
                                from: date(p.startDate),
                                to: p.endDate ? date(p.endDate) : ('care.noEnd' | t),
                              }
                      }}
                    </div>
                    @if (p.instructions) {
                      <div class="mt-0.5 text-xs">{{ p.instructions }}</div>
                    }
                  </div>
                </div>
              } @empty {
                <p class="text-muted-foreground">{{ 'care.noPlans' | t }}</p>
              }
            </div>
          </div>
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <h2 class="kt-card-title text-sm">{{ 'care.followUps' | t }}</h2>
            </div>
            <div class="kt-card-content flex flex-col gap-2 text-sm">
              @for (f of c?.followUps ?? []; track f.id) {
                <div class="cnp-list-item items-start">
                  <i
                    class="ki-filled"
                    [class]="
                      f.status === 'DONE'
                        ? 'ki-check-circle text-emerald-400'
                        : 'ki-calendar-tick text-cyan-300'
                    "
                  ></i>
                  <div class="grow">
                    <div class="font-medium">{{ f.title ?? ('care.followUpHidden' | t) }}</div>
                    <div class="text-xs text-muted-foreground">
                      @if (f.status === 'DONE') {
                        {{ f.outcome ? f.outcome + ' · ' : '' }}{{ f.doneBy?.displayName ?? '' }} ·
                        {{ f.doneAt ? dateTime(f.doneAt) : '' }}
                      } @else {
                        {{ 'care.dueOn' | t: { date: date(f.dueDate) } }}
                      }
                    </div>
                  </div>
                  @if (f.status === 'OPEN' && session.can('vet.care.manage')) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-outline kt-btn-xs"
                      (click)="followUpDone(f)"
                    >
                      <i class="ki-filled ki-check"></i>{{ 'care.done' | t }}
                    </button>
                  }
                </div>
              } @empty {
                <p class="text-muted-foreground">{{ 'care.noFollowUps' | t }}</p>
              }
            </div>
          </div>
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <h2 class="kt-card-title text-sm">{{ 'care.incidents' | t }}</h2>
            </div>
            <div class="kt-card-content flex flex-col gap-2 text-sm">
              @for (i of c?.incidents ?? []; track i.id) {
                <div class="cnp-list-item items-start" [class.border-red-500/40]="!i.vetReviewedAt">
                  <cnp-severity [severity]="i.severity" />
                  <div class="grow">
                    <div class="font-medium">
                      {{ incidentType(i.type) }} · {{ date(i.occurredAt) }}
                    </div>
                    <div class="text-xs">{{ i.description }}</div>
                    <div class="text-xs text-muted-foreground">
                      @if (i.vetReviewedAt) {
                        {{ 'dogCare.reviewed' | t }}: {{ i.vetOutcome ?? '' }} ·
                        {{ i.vetReviewedBy?.displayName ?? '' }}
                      } @else {
                        {{ 'dogCare.pendingVet' | t }}
                      }
                    </div>
                  </div>
                </div>
              } @empty {
                <p class="text-muted-foreground">{{ 'care.noIncidents' | t }}</p>
              }
            </div>
          </div>
        </div>
        @if (c && !c.canSeeHealth) {
          <p class="mt-2 text-xs text-muted-foreground">
            <i class="ki-filled ki-lock"></i> {{ 'detail.healthRestricted' | t }}
          </p>
        }
      }

      @case ('feeding') {
        <div class="grid grid-cols-1 gap-3 lg:grid-cols-[380px_1fr]">
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <h2 class="kt-card-title text-sm">{{ 'dining.planTab' | t }}</h2>
            </div>
            <div class="kt-card-content flex flex-col gap-3 text-sm">
              <label class="flex flex-col gap-1"
                >{{ 'dining.food' | t }}
                <select
                  class="kt-select"
                  [(ngModel)]="plan.foodItemId"
                  name="pf"
                  [disabled]="!canPlan()"
                >
                  <option value="">—</option>
                  @for (i of foods(); track i.id) {
                    <option [value]="i.id">{{ i.name }}</option>
                  }
                </select></label
              >
              <label class="flex flex-col gap-1"
                >{{ 'dining.grams' | t
                }}<input
                  class="kt-input"
                  type="number"
                  min="0"
                  max="5000"
                  step="10"
                  [(ngModel)]="plan.rationGrams"
                  name="pg"
                  [disabled]="!canPlan()"
              /></label>
              <div class="flex flex-col gap-1">
                {{ 'dining.shifts' | t }}
                <div class="flex gap-1.5">
                  @for (s of shifts; track s) {
                    <button
                      type="button"
                      class="cnp-pill"
                      [attr.aria-pressed]="plan.mealShifts.includes(s)"
                      [disabled]="!canPlan()"
                      (click)="toggleShift(s)"
                    >
                      {{ 'mealShift.' + s | t }}
                    </button>
                  }
                </div>
              </div>
              <label class="flex flex-col gap-1"
                >{{ 'dining.special' | t
                }}<input
                  class="kt-input"
                  [(ngModel)]="plan.dietNote"
                  name="pd"
                  maxlength="300"
                  [disabled]="!canPlan()"
                  [placeholder]="'dining.standard' | t"
              /></label>
              <p class="text-xs text-muted-foreground">
                {{
                  'dogCare.dailyTotal'
                    | t: { grams: (plan.rationGrams ?? 0) * plan.mealShifts.length }
                }}
              </p>
              @if (canPlan()) {
                <button
                  type="button"
                  class="kt-btn kt-btn-primary justify-center"
                  (click)="savePlan()"
                >
                  {{ 'common.save' | t }}
                </button>
              }
            </div>
          </div>
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <h2 class="kt-card-title text-sm">{{ 'dogCare.lastMeals' | t }}</h2>
              <span class="text-xs text-muted-foreground">{{
                'dogCare.ateRatio' | t: ateRatio()
              }}</span>
            </div>
            <div class="kt-card-table overflow-x-auto">
              <table class="kt-table">
                <thead>
                  <tr>
                    <th>{{ 'common.date' | t }}</th>
                    @for (s of shifts; track s) {
                      <th>{{ 'mealShift.' + s | t }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of mealGrid(); track row.day) {
                    <tr>
                      <td class="whitespace-nowrap text-sm">{{ date(row.day) }}</td>
                      @for (cell of row.cells; track $index) {
                        <td>
                          @if (cell; as r) {
                            <span
                              class="kt-badge kt-badge-sm"
                              [class]="intakeBadge(r.intake)"
                              [title]="servedTitle(r)"
                            >
                              {{ (r.intake ? 'intakeShort.' + r.intake : 'dining.served') | t
                              }}{{ r.grams ? ' · ' + r.grams + ' g' : '' }}
                            </span>
                          } @else {
                            <span class="text-muted-foreground">—</span>
                          }
                        </td>
                      }
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="4">
                        <cnp-empty [title]="'dining.historyEmpty' | t" icon="ki-coffee" />
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }
    }

    <ng-template #doseRow let-s>
      <div class="cnp-list-item flex-wrap">
        <span class="w-11 shrink-0 font-mono font-bold">{{ s.slot }}</span>
        <div class="min-w-36 grow">
          <div class="font-medium">{{ s.medication ?? ('care.medHidden' | t) }}</div>
          <div class="truncate text-xs text-muted-foreground">
            {{ s.dose ?? '' }}{{ s.withFood ? ' · ' + ('care.withFood' | t) : '' }}
          </div>
        </div>
        @if (s.record) {
          <span
            class="kt-badge kt-badge-sm"
            [class]="s.state === 'GIVEN' ? 'kt-badge-success' : 'kt-badge-secondary'"
            >{{ 'doseState.' + s.state | t }} · {{ time(s.record.recordedAt) }}</span
          >
        } @else {
          <span
            class="kt-badge kt-badge-sm"
            [class]="
              s.state === 'OVERDUE'
                ? 'kt-badge-destructive'
                : s.state === 'DUE'
                  ? 'kt-badge-warning'
                  : 'kt-badge-outline'
            "
            >{{ 'doseState.' + s.state | t }}</span
          >
          @if (session.can('medication.administer')) {
            <button
              type="button"
              class="kt-btn kt-btn-primary kt-btn-xs"
              (click)="dose(s, 'GIVEN')"
            >
              <i class="ki-filled ki-check"></i>{{ 'care.give' | t }}
            </button>
          }
        }
      </div>
    </ng-template>
  `,
  host: { class: 'block' },
})
export class DogCareComponent {
  readonly dogId = input.required<string>();
  readonly dog = input<DogDetailDto | null>(null);
  readonly view = input<'today' | 'care' | 'feeding'>('today');
  private readonly api = inject(Api);
  private readonly store = inject(CenterStore);
  private readonly i18n = inject(I18n);
  readonly session = inject(Session);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly shifts = SHIFTS;
  readonly intakes: FeedingIntake[] = ['ALL', 'PARTIAL', 'NONE'];
  readonly care = signal<DogCareDto | null>(null);
  readonly foods = signal<InventoryItemDto[]>([]);
  plan = {
    foodItemId: '',
    rationGrams: null as number | null,
    mealShifts: [] as MealShift[],
    dietNote: '',
  };

  readonly canPlan = computed(
    () => this.session.can('feeding.plan') || this.session.can('dog.write'),
  );
  readonly openIncidents = computed(() =>
    (this.care()?.incidents ?? []).filter((i) => !i.vetReviewedAt),
  );
  readonly openFollowUps = computed(() =>
    (this.care()?.followUps ?? []).filter((f) => f.status === 'OPEN'),
  );
  readonly busyShift = signal<MealShift | null>(null);
  /** Turno de hoy ya marcado que se está corrigiendo (vuelven a verse «Todo / Parte / Nada»). */
  readonly editingShift = signal<MealShift | null>(null);
  /** Reloj de minuto para marcar las comidas pendientes cuya hora ya ha pasado. */
  private readonly now = signal(new Date());
  /**
   * Turnos del plan de hoy con su hora prevista (ajustes del centro), su ración registrada
   * (si la hay) y si ya van con retraso.
   */
  readonly todayMeals = computed(() => {
    const c = this.care();
    const d = this.dog();
    if (!c || !d) return [];
    const center = this.store.center();
    const times = center?.settings.mealShiftTimes;
    const tz = center?.timezone;
    const now = this.now();
    const isToday = !!tz && localDate(now, tz) === c.date;
    const nowTime = tz ? localTime(now, tz) : '';
    return d.mealShifts.map((shift) => {
      const record = c.feeding.find((r) => r.day === c.date && r.shift === shift) ?? null;
      const time = times?.[shift] ?? '';
      return {
        shift,
        time,
        record,
        late: !record && isToday && !!time && nowTime >= time,
      };
    });
  });
  readonly mealGrid = computed(() => {
    const byDay = new Map<string, (FeedingRecordDto | null)[]>();
    for (const r of this.care()?.feeding ?? []) {
      const row = byDay.get(r.day) ?? [null, null, null];
      row[SHIFTS.indexOf(r.shift)] = r;
      byDay.set(r.day, row);
    }
    return [...byDay.entries()].map(([day, cells]) => ({ day, cells }));
  });
  readonly ateRatio = computed(() => {
    const checked = (this.care()?.feeding ?? []).filter((r) => r.intake);
    return { ate: checked.filter((r) => r.intake !== 'NONE').length, total: checked.length };
  });

  constructor() {
    const tick = setInterval(() => this.now.set(new Date()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
    effect(() => {
      const id = this.dogId();
      this.store.revision();
      void this.api
        .get<DogCareDto>(`/dogs/${id}/care`)
        .then((c) => this.care.set(c))
        .catch(() => undefined);
    });
    effect(() => {
      const d = this.dog();
      if (d)
        this.plan = {
          foodItemId: d.foodItem?.id ?? '',
          rationGrams: d.rationGrams,
          mealShifts: [...d.mealShifts],
          dietNote: d.dietNote ?? '',
        };
    });
    effect(() => {
      const c = this.session.centerId();
      if (c && this.view() === 'feeding' && !this.foods().length)
        void this.api
          .get<InventoryItemDto[]>(`/centers/${c}/inventory`, { area: 'DINING' })
          .then((i) => this.foods.set(i))
          .catch(() => undefined);
    });
  }

  toggleShift(s: MealShift): void {
    const cur = this.plan.mealShifts;
    this.plan = {
      ...this.plan,
      mealShifts: cur.includes(s)
        ? cur.filter((x) => x !== s)
        : SHIFTS.filter((x) => x === s || cur.includes(x)),
    };
  }

  async savePlan(): Promise<void> {
    try {
      await this.api.patch(`/dogs/${this.dogId()}/feeding-plan`, {
        foodItemId: this.plan.foodItemId || null,
        rationGrams: this.plan.rationGrams === null ? null : Number(this.plan.rationGrams),
        mealShifts: this.plan.mealShifts,
        dietNote: this.plan.dietNote.trim() || null,
      });
      toast(this.i18n.t('dining.planSaved', { name: this.dog()?.name ?? '' }), 'success');
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  /** Registra la ración de hoy para un turno, igual que desde el comedor. */
  async serveMeal(shift: MealShift): Promise<void> {
    const c = this.care();
    if (!c || this.busyShift()) return;
    this.busyShift.set(shift);
    try {
      await this.api.post(`/centers/${this.session.centerId()}/feeding`, {
        dogId: this.dogId(),
        shift,
        date: c.date,
      });
      toast(this.i18n.t('dining.registered', { name: this.dog()?.name ?? '' }), 'success');
      await this.loadCare();
      void this.store.refresh();
      // El botón «Registrar» desaparece: el foco pasa a «Todo» del mismo turno.
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLButtonElement>(`[data-intake-for="${shift}"] button`)
            ?.focus(),
        { injector: this.injector },
      );
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.busyShift.set(null);
    }
  }

  /** Abre de nuevo «Todo / Parte / Nada» de un turno ya marcado, con el foco en la opción actual. */
  editIntake(shift: MealShift): void {
    this.editingShift.set(shift);
    afterNextRender(
      () => {
        const group = this.host.nativeElement.querySelector(`[data-intake-for="${shift}"]`);
        (
          group?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ??
          group?.querySelector<HTMLButtonElement>('button')
        )?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Marcar cuánto ha comido cierra el registro (como en el comedor); para cambiarlo, «Editar». */
  async setIntake(r: FeedingRecordDto, intake: FeedingIntake, shift: MealShift): Promise<void> {
    if (this.busyShift()) return;
    this.busyShift.set(shift);
    try {
      if (r.intake !== intake) await this.api.patch(`/feeding/${r.id}/intake`, { intake });
      this.editingShift.set(null);
      await this.loadCare();
      void this.store.refresh();
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLButtonElement>(`[data-edit-intake-for="${shift}"]`)
            ?.focus(),
        { injector: this.injector },
      );
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.busyShift.set(null);
    }
  }

  async undoMeal(r: FeedingRecordDto, shift: MealShift): Promise<void> {
    if (this.busyShift()) return;
    this.busyShift.set(shift);
    try {
      await this.api.delete(`/feeding/${r.id}`);
      this.editingShift.set(null);
      toast(this.i18n.t('dining.undone'), 'success');
      await this.loadCare();
      void this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.busyShift.set(null);
    }
  }

  private async loadCare(): Promise<void> {
    this.care.set(await this.api.get<DogCareDto>(`/dogs/${this.dogId()}/care`));
  }

  intakeBtn(i: FeedingIntake): string {
    return i === 'ALL'
      ? 'kt-btn-success'
      : i === 'PARTIAL'
        ? 'kt-btn-warning'
        : 'kt-btn-destructive';
  }

  async dose(s: DoseSlotDto, status: 'GIVEN' | 'SKIPPED'): Promise<void> {
    try {
      await this.api.post(`/centers/${this.session.centerId()}/medication-doses`, {
        planId: s.planId,
        slot: s.slot,
        date: this.care()?.date,
        status,
      });
      toast(this.i18n.t('care.saved'), 'success');
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  async followUpDone(f: VetFollowUpDto): Promise<void> {
    try {
      await this.api.patch(`/vet/follow-ups/${f.id}`, { status: 'DONE' });
      toast(this.i18n.t('care.saved'), 'success');
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  intakeBadge(i: FeedingIntake | null): string {
    if (i === 'ALL') return 'kt-badge-success';
    if (i === 'PARTIAL') return 'kt-badge-warning';
    if (i === 'NONE') return 'kt-badge-destructive';
    return 'kt-badge-info';
  }

  servedTitle(r: FeedingRecordDto): string {
    return this.i18n.t('dining.servedAt', {
      time: fmtTime(r.servedAt),
      name: r.servedBy.displayName,
    });
  }

  incidentType(type: string): string {
    return this.i18n.tOr(`incidentType.${type}`, type);
  }

  date = fmtDate;
  dateTime = fmtDateTime;
  time = fmtTime;
}
