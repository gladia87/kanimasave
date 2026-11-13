import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { InteriorData, InteriorOccupant, InteriorPick } from '@kanimasave/scene';
import { hhmmToMinutes } from '@kanimasave/shared';
import type {
  CenterDto,
  FeedingBoardDto,
  FeedingDogDto,
  FeedingIntake,
  FeedingRecordDto,
  InventoryItemDto,
  MealShift,
} from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe, type TKey } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtTime } from '../../shared/format';
import { InventoryPanelComponent } from '../../shared/inventory/inventory-panel.component';
import { InteriorCanvasComponent } from '../../shared/scene/interior-canvas.component';
import { AvatarComponent, EmptyStateComponent, ModalComponent } from '../../shared/ui/ui';

type DiningTab = '3d' | 'rations' | 'plan' | 'inventory' | 'history';
/** pending/special = sin servir; served = servida sin comprobar; ate/partial/none = consumo observado. */
type RowState = 'none' | 'special' | 'pending' | 'partial' | 'served' | 'ate';

interface Row {
  dog: FeedingDogDto;
  state: RowState;
}

/** Formulario del horario de comidas y márgenes de alerta (ajustes del centro). */
interface MealConfig {
  times: Record<MealShift, string>;
  alertOn: boolean;
  alertMinutes: number;
  incidentOn: boolean;
  incidentMinutes: number;
}

interface PlanDraft {
  foodItemId: string;
  rationGrams: number | null;
  mealShifts: MealShift[];
  dietNote: string;
}

const SHIFTS: MealShift[] = ['MORNING', 'MIDDAY', 'EVENING'];
const STATIONS = 6;
const PANEL_ROWS = 6;
/** Orden operativo: primero lo que requiere atención. */
const RANK: Record<RowState, number> = {
  none: 0,
  special: 1,
  pending: 2,
  partial: 3,
  served: 4,
  ate: 5,
};

function stateOf(d: FeedingDogDto): RowState {
  const r = d.record;
  if (!r) return d.dietNote ? 'special' : 'pending';
  if (r.intake === 'ALL') return 'ate';
  if (r.intake === 'PARTIAL') return 'partial';
  if (r.intake === 'NONE') return 'none';
  return 'served';
}

/** Orden operativo de un tablero: primero lo que requiere atención. */
function ranked(dogs: FeedingDogDto[]): Row[] {
  return dogs
    .map((dog) => ({ dog, state: stateOf(dog) }))
    .sort(
      (a, b) =>
        RANK[a.state] - RANK[b.state] ||
        (b.dog.record?.servedAt ?? '').localeCompare(a.dog.record?.servedAt ?? '') ||
        a.dog.name.localeCompare(b.dog.name, 'es'),
    );
}

/**
 * Comedor: quién ha comido en cada turno, ración y dieta de cada perro (plan de alimentación) e
 * inventario de comida enlazado (cada ración servida descuenta del pienso asignado).
 */
@Component({
  selector: 'cnp-dining',
  imports: [
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    InteriorCanvasComponent,
    InventoryPanelComponent,
    AvatarComponent,
    EmptyStateComponent,
    ModalComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="cnp-crumbs" [attr.aria-label]="'common.breadcrumb' | t">
      <a routerLink="/"><i class="ki-filled ki-home-2"></i>{{ 'crumb.center' | t }}</a>
      <span>/</span>
      <span class="font-semibold text-foreground">{{ 'nav.dining' | t }}</span>
    </nav>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div class="cnp-tabs" role="tablist">
        @for (t of tabs; track t.id) {
          <button
            type="button"
            role="tab"
            class="cnp-tab"
            [attr.aria-selected]="tab() === t.id"
            (click)="tab.set(t.id)"
          >
            <i class="ki-filled" [class]="t.icon"></i>{{ t.label | t }}
            @if (t.id === 'inventory' && lowFood().length) {
              <span class="kt-badge kt-badge-sm kt-badge-destructive">{{ lowFood().length }}</span>
            }
          </button>
        }
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        @if (tab() !== 'plan' && tab() !== 'inventory') {
          <div
            class="flex flex-wrap items-center gap-1.5"
            role="group"
            [attr.aria-label]="'dining.shift' | t"
          >
            @for (s of shifts; track s) {
              <button
                type="button"
                class="cnp-pill"
                [attr.aria-pressed]="board()?.shift === s"
                (click)="shift.set(s)"
              >
                {{ 'mealShift.' + s | t }}
                @if (mealTimes(); as mt) {
                  <span class="text-[11px] text-muted-foreground">{{ mt[s] }}</span>
                }
                @if (board()?.currentShift === s) {
                  <span class="cnp-legend-dot bg-emerald-400" [title]="'dining.current' | t"></span>
                }
              </button>
            }
          </div>
        }
        @if (session.can('center.settings')) {
          <button
            type="button"
            class="kt-btn kt-btn-outline kt-btn-sm"
            data-testid="dining-config"
            (click)="openConfig()"
          >
            <i class="ki-filled ki-setting-2"></i>{{ 'dining.config' | t }}
          </button>
        }
      </div>
    </div>

    @switch (tab()) {
      @case ('3d') {
        <div class="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_460px]">
          <section
            class="cnp-scene-frame h-[calc(100vh-210px)] min-h-[460px]"
            [attr.aria-label]="'dining.region' | t"
          >
            <cnp-interior-canvas
              kind="DINING"
              [data]="sceneData()"
              [highlight]="selectedDogId()"
              (picked)="onPick($event)"
            />
          </section>

          <aside class="flex flex-col gap-3 xl:h-[calc(100vh-210px)] xl:overflow-y-auto">
            <div class="kt-card p-4">
              <h1 class="flex items-center gap-2 text-lg font-bold">
                <i class="ki-filled ki-coffee text-2xl text-primary"></i>{{ 'nav.dining' | t }}
                <span class="font-semibold text-muted-foreground">· {{ shiftTitle() }}</span>
              </h1>
              <div class="mt-3 grid grid-cols-5 gap-1.5">
                <div class="cnp-stat border-cyan-500/40 bg-cyan-500/10">
                  <b class="text-xl">{{ rows().length }}</b
                  ><span class="text-[11px]">{{ 'dining.statRations' | t }}</span>
                </div>
                <div class="cnp-stat border-sky-500/40 bg-sky-500/10">
                  <b class="text-xl">{{ served() }}</b
                  ><span class="text-[11px]">{{ 'dining.statServed' | t }}</span>
                </div>
                <div class="cnp-stat border-emerald-500/40 bg-emerald-500/10">
                  <b class="text-xl">{{ count('ate') + count('partial') }}</b
                  ><span class="text-[11px] leading-tight">{{ 'dining.statAte' | t }}</span>
                </div>
                <div class="cnp-stat border-red-500/40 bg-red-500/10">
                  <b class="text-xl">{{ count('none') }}</b
                  ><span class="text-[11px] leading-tight">{{ 'dining.statNone' | t }}</span>
                </div>
                <div class="cnp-stat border-amber-500/40 bg-amber-500/10">
                  <b class="text-xl">{{ count('pending') + count('special') }}</b
                  ><span class="text-[11px]">{{ 'dining.statPending' | t }}</span>
                </div>
              </div>
              <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span
                  ><i class="ki-filled ki-basket"></i>
                  {{ 'dining.shiftFood' | t: { kg: kg(shiftGrams()) } }}</span
                >
                <span
                  ><i class="ki-filled ki-star text-amber-300"></i>
                  {{ 'dining.dietsCount' | t: { count: diets().length } }}</span
                >
                @if (noPlan()) {
                  <button type="button" class="text-amber-300 underline" (click)="tab.set('plan')">
                    {{ 'dining.noPlanCount' | t: { count: noPlan() } }}
                  </button>
                }
              </div>
              @if (lowFood().length) {
                <button
                  type="button"
                  class="mt-2 flex w-full items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-start text-xs"
                  (click)="tab.set('inventory')"
                >
                  <i class="ki-filled ki-package text-red-400"></i
                  >{{ 'dining.lowFood' | t: { items: lowFoodNames() } }}
                </button>
              }
            </div>

            <div class="kt-card" data-testid="dining-dogs">
              <div class="kt-card-header min-h-12">
                <h2 class="kt-card-title">{{ 'dining.dogsOfShift' | t }}</h2>
                <span class="text-sm text-muted-foreground">{{
                  'dining.total' | t: { count: rows().length }
                }}</span>
              </div>
              <div class="kt-card-content flex flex-col gap-1.5 p-2">
                @for (r of panelRows(); track r.dog.dogId) {
                  <ng-container *ngTemplateOutlet="dogRow; context: { $implicit: r }" />
                } @empty {
                  <cnp-empty [title]="'dining.empty' | t" icon="ki-coffee" />
                }
              </div>
              @if (rows().length > panelSize) {
                <div class="p-2 pt-0">
                  <button
                    type="button"
                    class="kt-btn kt-btn-outline w-full justify-center"
                    (click)="tab.set('rations')"
                  >
                    <i class="ki-filled ki-row-horizontal"></i>{{ 'dining.seeAll' | t }}
                  </button>
                </div>
              }
            </div>
            <p class="px-1 text-xs text-muted-foreground">
              {{ 'dining.stationsHint' | t }} {{ 'dining.scopeNote' | t }}
            </p>
          </aside>
        </div>
      }

      @case ('rations') {
        <div class="kt-card">
          <div class="kt-card-header flex-wrap gap-2">
            <h1 class="kt-card-title">{{ 'dining.rations' | t }} · {{ shiftTitle() }}</h1>
            <div class="flex flex-wrap gap-1.5">
              @for (f of filters; track f.id) {
                <button
                  type="button"
                  class="cnp-pill"
                  [attr.aria-pressed]="filter() === f.id"
                  (click)="filter.set(f.id)"
                >
                  {{ f.label | t }} ({{ f.id === 'all' ? rows().length : countGroup(f.id) }})
                </button>
              }
              <input
                class="kt-input kt-input-sm w-48"
                type="search"
                [ngModel]="search()"
                (ngModelChange)="search.set($event)"
                name="q"
                [placeholder]="'dining.search' | t"
                [attr.aria-label]="'dining.search' | t"
              />
            </div>
          </div>
          <div class="kt-card-content flex flex-col gap-1.5 p-3">
            @for (r of filtered(); track r.dog.dogId) {
              <ng-container *ngTemplateOutlet="dogRow; context: { $implicit: r }" />
            } @empty {
              <cnp-empty [title]="'common.noResults' | t" />
            }
          </div>
        </div>
      }

      @case ('plan') {
        <div class="kt-card">
          <div class="kt-card-header flex-wrap gap-2">
            <h1 class="kt-card-title">{{ 'dining.planTitle' | t }}</h1>
            <input
              class="kt-input kt-input-sm w-56"
              type="search"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              name="qp"
              [placeholder]="'dining.search' | t"
              [attr.aria-label]="'dining.search' | t"
            />
          </div>
          @if (foodSummary().length) {
            <div class="flex flex-wrap gap-2 border-b border-border px-5 py-3">
              @for (f of foodSummary(); track f.id) {
                <span class="kt-badge kt-badge-outline">
                  {{ f.name }} · {{ 'inv.dogsUsing' | t: { count: f.dogsUsing } }} ·
                  {{
                    f.dailyUse === null
                      ? '—'
                      : qty(f.dailyUse) + ' ' + f.unit + '/' + ('dining.day' | t)
                  }}
                  @if (f.daysLeft !== null) {
                    · {{ 'inv.days' | t: { count: f.daysLeft } }}
                  }
                </span>
              }
            </div>
          }
          <div class="kt-card-table overflow-x-auto">
            <table class="kt-table">
              <thead>
                <tr>
                  <th>{{ 'common.dog' | t }}</th>
                  <th>{{ 'dining.food' | t }}</th>
                  <th>{{ 'dining.grams' | t }}</th>
                  <th>{{ 'dining.shifts' | t }}</th>
                  <th>{{ 'dining.special' | t }}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (d of planRows(); track d.dogId) {
                  @let draft = draftOf(d);
                  <tr>
                    <td class="whitespace-nowrap">
                      <a class="flex items-center gap-2" [routerLink]="['/perros', d.dogId]">
                        <cnp-avatar [src]="d.photoUrl" [alt]="d.name" [size]="30" />
                        <span class="font-medium">{{ d.name }}</span>
                        <span class="text-xs text-muted-foreground">{{ d.boxCode ?? '—' }}</span>
                      </a>
                    </td>
                    <td>
                      <select
                        class="kt-select kt-select-sm min-w-40"
                        [ngModel]="draft.foodItemId"
                        (ngModelChange)="edit(d, { foodItemId: $event })"
                        [name]="'f' + d.dogId"
                        [disabled]="!canPlan()"
                        [attr.aria-label]="'dining.food' | t"
                      >
                        <option value="">—</option>
                        @for (i of foods(); track i.id) {
                          <option [value]="i.id">{{ i.name }}</option>
                        }
                      </select>
                    </td>
                    <td>
                      <input
                        class="kt-input kt-input-sm w-24"
                        type="number"
                        min="0"
                        max="5000"
                        step="10"
                        [ngModel]="draft.rationGrams"
                        (ngModelChange)="edit(d, { rationGrams: $event })"
                        [name]="'g' + d.dogId"
                        [disabled]="!canPlan()"
                        [attr.aria-label]="'dining.grams' | t"
                      />
                    </td>
                    <td class="whitespace-nowrap">
                      @for (s of shifts; track s) {
                        <button
                          type="button"
                          class="cnp-pill me-1"
                          [attr.aria-pressed]="draft.mealShifts.includes(s)"
                          [disabled]="!canPlan()"
                          (click)="toggleShift(d, s)"
                        >
                          {{ 'mealShift.' + s | t }}
                        </button>
                      }
                    </td>
                    <td>
                      <input
                        class="kt-input kt-input-sm min-w-48"
                        [ngModel]="draft.dietNote"
                        (ngModelChange)="edit(d, { dietNote: $event })"
                        [name]="'n' + d.dogId"
                        maxlength="300"
                        [disabled]="!canPlan()"
                        [placeholder]="'dining.standard' | t"
                        [attr.aria-label]="'dining.special' | t"
                      />
                    </td>
                    <td class="text-end">
                      @if (dirty(d)) {
                        <button
                          type="button"
                          class="kt-btn kt-btn-primary kt-btn-sm"
                          (click)="savePlan(d)"
                        >
                          {{ 'common.save' | t }}
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6"><cnp-empty [title]="'dining.empty' | t" /></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="px-5 py-3 text-xs text-muted-foreground">{{ 'dining.planHint' | t }}</p>
        </div>
      }

      @case ('inventory') {
        <cnp-inventory-panel area="DINING" />
      }

      @case ('history') {
        <div class="kt-card">
          <div class="kt-card-content flex flex-col gap-2 p-3">
            @for (r of history(); track r.id) {
              <div class="cnp-list-item">
                <span class="kt-badge kt-badge-outline">{{ 'mealShift.' + r.shift | t }}</span>
                <div class="min-w-0 grow">
                  <div class="truncate text-sm font-semibold">
                    {{ r.boxCode ?? '—' }} · {{ r.dogName }}
                    @if (r.grams) {
                      <span class="font-normal text-muted-foreground">· {{ r.grams }} g</span>
                    }
                    @if (r.specialDiet) {
                      <i
                        class="ki-filled ki-star text-amber-300"
                        [title]="'dining.special' | t"
                      ></i>
                    }
                  </div>
                  <div class="text-xs text-muted-foreground">
                    {{
                      'dining.servedAt'
                        | t: { time: time(r.servedAt), name: r.servedBy.displayName }
                    }}
                  </div>
                </div>
                @if (r.intake) {
                  <span class="kt-badge kt-badge-sm" [class]="intakeBadge(r.intake)">{{
                    'intake.' + r.intake | t
                  }}</span>
                }
              </div>
            } @empty {
              <cnp-empty [title]="'dining.historyEmpty' | t" icon="ki-time" />
            }
          </div>
        </div>
      }
    }

    <!-- CONFIGURACIÓN: hora de cada turno y márgenes para alerta / incidencia -->
    <cnp-modal
      [open]="!!config()"
      [title]="'dining.configTitle' | t"
      width="560px"
      (closed)="config.set(null)"
    >
      @if (config(); as c) {
        <h4 class="mb-2 text-sm font-semibold">{{ 'dining.configTimes' | t }}</h4>
        <div class="grid grid-cols-3 gap-2">
          @for (s of shifts; track s) {
            <label class="flex flex-col gap-1 text-sm"
              >{{ 'mealShift.' + s | t }}
              <input
                type="time"
                class="kt-input"
                required
                [ngModel]="c.times[s]"
                (ngModelChange)="setTime(s, $event)"
                [name]="'mt' + s"
            /></label>
          }
        </div>

        <h4 class="mt-5 mb-2 text-sm font-semibold">{{ 'dining.configAlerts' | t }}</h4>
        <label class="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            class="kt-checkbox kt-checkbox-sm"
            [ngModel]="c.alertOn"
            (ngModelChange)="patchConfig({ alertOn: $event })"
            name="mAlertOn"
          />{{ 'dining.configAlertOn' | t }}
        </label>
        @if (c.alertOn) {
          <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div class="flex flex-col gap-1 text-sm">
              <label for="mAlert">{{ 'dining.configAlertAfter' | t }}</label>
              <div class="flex items-center gap-2">
                <input
                  id="mAlert"
                  type="number"
                  class="kt-input"
                  min="5"
                  max="1440"
                  step="15"
                  [ngModel]="c.alertMinutes"
                  (ngModelChange)="patchConfig({ alertMinutes: $event })"
                  name="mAlert"
                />
                <span class="text-xs text-muted-foreground">{{ 'dining.min' | t }}</span>
              </div>
              <span class="text-xs text-muted-foreground">{{ dur(c.alertMinutes) }}</span>
            </div>
            <div class="flex flex-col gap-1 text-sm">
              <label class="flex items-center gap-2">
                <input
                  type="checkbox"
                  class="kt-checkbox kt-checkbox-sm"
                  [ngModel]="c.incidentOn"
                  (ngModelChange)="patchConfig({ incidentOn: $event })"
                  name="mIncOn"
                />{{ 'dining.configIncidentAfter' | t }}
              </label>
              <div class="flex items-center gap-2">
                <input
                  type="number"
                  class="kt-input"
                  min="5"
                  max="1440"
                  step="15"
                  [disabled]="!c.incidentOn"
                  [ngModel]="c.incidentMinutes"
                  (ngModelChange)="patchConfig({ incidentMinutes: $event })"
                  name="mInc"
                  [attr.aria-label]="'dining.configIncidentAfter' | t"
                />
                <span class="text-xs text-muted-foreground">{{ 'dining.min' | t }}</span>
              </div>
              @if (c.incidentOn) {
                <span class="text-xs text-muted-foreground">{{ dur(c.incidentMinutes) }}</span>
              }
            </div>
          </div>

          <div class="mt-4 rounded-lg border border-border p-3 text-xs">
            <div class="mb-1.5 font-semibold">{{ 'dining.configPreview' | t }}</div>
            @for (s of shifts; track s) {
              <div class="flex flex-wrap gap-x-3 py-0.5">
                <span class="w-28 font-medium">{{ 'mealShift.' + s | t }} · {{ c.times[s] }}</span>
                <span class="text-amber-400"
                  ><i class="ki-filled ki-notification-on"></i>
                  {{ 'dining.previewAlert' | t: { time: plus(c.times[s], c.alertMinutes) } }}</span
                >
                @if (c.incidentOn) {
                  <span class="text-red-400"
                    ><i class="ki-filled ki-information-2"></i>
                    {{
                      'dining.previewIncident' | t: { time: plus(c.times[s], c.incidentMinutes) }
                    }}</span
                  >
                }
              </div>
            }
          </div>
        }
        @if (configError(); as err) {
          <p class="mt-3 text-sm text-red-400">{{ err | t }}</p>
        }
        <p class="mt-3 text-xs text-muted-foreground">{{ 'dining.configHint' | t }}</p>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="config.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="!!configError() || savingConfig()"
          (click)="saveConfig()"
        >
          <i class="ki-filled ki-check"></i>{{ 'common.save' | t }}
        </button>
      </div>
    </cnp-modal>

    <ng-template #dogRow let-r>
      <div
        class="cnp-list-item flex-wrap"
        [class.border-primary]="r.dog.dogId === selectedDogId()"
        (click)="selectedDogId.set(r.dog.dogId)"
        (keydown.enter)="selectedDogId.set(r.dog.dogId)"
        tabindex="0"
        role="button"
      >
        <cnp-avatar
          [src]="r.dog.photoUrl"
          [alt]="'common.photoOf' | t: { name: r.dog.name }"
          [size]="44"
        />
        <div class="min-w-0 grow">
          <div class="flex items-baseline gap-2">
            <a
              class="truncate font-semibold hover:text-primary hover:underline"
              [routerLink]="['/perros', r.dog.dogId]"
              (click)="$event.stopPropagation()"
              (keydown.enter)="$event.stopPropagation()"
              >{{ r.dog.name }}</a
            >
            <span class="shrink-0 text-xs text-muted-foreground">{{
              'common.boxN' | t: { code: r.dog.boxCode ?? '—' }
            }}</span>
          </div>
          <div class="truncate text-xs text-muted-foreground">
            @if (r.dog.rationGrams || r.dog.food) {
              {{ r.dog.rationGrams ? r.dog.rationGrams + ' g' : ''
              }}{{ r.dog.rationGrams && r.dog.food ? ' · ' : '' }}{{ r.dog.food?.name ?? '' }}
            } @else {
              <span class="text-amber-300">{{ 'dining.noPlan' | t }}</span>
            }
            @if (r.dog.dietNote) {
              ·
              <span class="text-amber-300"
                ><i class="ki-filled ki-star"></i> {{ r.dog.dietNote }}</span
              >
            }
          </div>
          <div class="mt-1 flex flex-wrap gap-1">
            <span class="kt-badge kt-badge-sm" [class]="stateBadge(r.state)">{{
              stateLabel(r.state) | t
            }}</span>
            @if (r.dog.sceneState === 'ON_WALK') {
              <span class="kt-badge kt-badge-sm kt-badge-info"
                ><i class="ki-filled ki-route"></i>{{ 'sceneState.ON_WALK' | t }}</span
              >
            }
          </div>
        </div>
        @if (session.can('feeding.write')) {
          @if (!r.dog.record) {
            <button
              type="button"
              class="kt-btn kt-btn-primary kt-btn-sm"
              [disabled]="busy() === r.dog.dogId"
              (click)="$event.stopPropagation(); serve(r.dog)"
            >
              <i class="ki-filled ki-coffee"></i>{{ 'dining.register' | t }}
            </button>
          } @else if (r.dog.record.intake && editingId() !== r.dog.dogId) {
            <button
              type="button"
              class="kt-btn kt-btn-outline kt-btn-xs"
              [attr.data-edit-intake-for]="r.dog.dogId"
              (click)="$event.stopPropagation(); editIntake(r.dog.dogId)"
            >
              <i class="ki-filled ki-notepad-edit"></i>{{ 'common.edit' | t }}
            </button>
          } @else {
            <div
              class="flex items-center gap-1"
              role="group"
              [attr.data-intake-for]="r.dog.dogId"
              [attr.aria-label]="'dining.intakeQ' | t"
            >
              @for (i of intakes; track i) {
                <button
                  type="button"
                  class="kt-btn kt-btn-xs"
                  [class]="r.dog.record.intake === i ? intakeBtn(i) : 'kt-btn-outline'"
                  [attr.aria-pressed]="r.dog.record.intake === i"
                  [title]="'intake.' + i | t"
                  (click)="$event.stopPropagation(); setIntake(r.dog, i)"
                >
                  {{ 'intakeShort.' + i | t }}
                </button>
              }
              <button
                type="button"
                class="kt-btn kt-btn-ghost kt-btn-xs"
                [title]="'dining.undo' | t"
                [attr.aria-label]="'dining.undo' | t"
                (click)="$event.stopPropagation(); undo(r.dog)"
              >
                <i class="ki-filled ki-arrow-circle-left"></i>
              </button>
            </div>
          }
        }
      </div>
    </ng-template>
  `,
})
export class DiningComponent {
  readonly store = inject(CenterStore);
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly tabs: { id: DiningTab; label: TKey; icon: string }[] = [
    { id: '3d', label: 'tab.view3d', icon: 'ki-cube-2' },
    { id: 'rations', label: 'dining.rations', icon: 'ki-row-horizontal' },
    { id: 'plan', label: 'dining.planTab', icon: 'ki-clipboard' },
    { id: 'inventory', label: 'dining.inventoryTab', icon: 'ki-basket' },
    { id: 'history', label: 'tab.history', icon: 'ki-time' },
  ];
  readonly filters: { id: 'all' | 'todo' | 'served' | 'none'; label: TKey }[] = [
    { id: 'all', label: 'filter.all' },
    { id: 'todo', label: 'dining.statPending' },
    { id: 'served', label: 'dining.statServed' },
    { id: 'none', label: 'dining.statNone' },
  ];
  readonly shifts = SHIFTS;
  readonly intakes: FeedingIntake[] = ['ALL', 'PARTIAL', 'NONE'];
  readonly panelSize = PANEL_ROWS;
  readonly tab = signal<DiningTab>('3d');
  /** `null` = turno en curso según la hora local del centro. */
  readonly shift = signal<MealShift | null>(null);
  readonly board = signal<FeedingBoardDto | null>(null);
  readonly allDogs = signal<FeedingDogDto[]>([]);
  readonly foods = signal<InventoryItemDto[]>([]);
  readonly history = signal<FeedingRecordDto[]>([]);
  readonly selectedDogId = signal<string | null>(null);
  readonly busy = signal<string | null>(null);
  /** Perro cuya ración ya marcada se está corrigiendo (vuelven a verse «Todo / Parte / Nada»). */
  readonly editingId = signal<string | null>(null);
  readonly search = signal('');
  readonly filter = signal<'all' | 'todo' | 'served' | 'none'>('all');
  readonly drafts = signal<Record<string, PlanDraft>>({});
  readonly config = signal<MealConfig | null>(null);
  readonly savingConfig = signal(false);
  /**
   * Orden de la lista fijado al abrir el turno: registrar una ración o marcar el consumo no
   * mueve la fila (no se pierde de vista ni el foco). Se recalcula al cambiar de turno/día.
   */
  private readonly order = signal<string[]>([]);
  private orderKey = '';

  /** Hora configurada de cada turno (ajustes del centro). */
  readonly mealTimes = computed(() => this.store.center()?.settings.mealShiftTimes ?? null);

  /** Validación local del formulario de configuración (clave i18n del error o `null`). */
  readonly configError = computed<TKey | null>(() => {
    const c = this.config();
    if (!c) return null;
    const m = SHIFTS.map((s) => hhmmToMinutes(c.times[s]));
    if (m.some((x) => x === null)) return 'dining.errTime';
    if (!(m[0]! < m[1]! && m[1]! < m[2]!)) return 'error.INVALID_MEAL_TIMES';
    const ok = (n: number) => Number.isInteger(Number(n)) && +n >= 5 && +n <= 1440;
    if (c.alertOn && !ok(c.alertMinutes)) return 'dining.errMinutes';
    if (c.alertOn && c.incidentOn) {
      if (!ok(c.incidentMinutes)) return 'dining.errMinutes';
      if (+c.incidentMinutes <= +c.alertMinutes) return 'error.INVALID_MEAL_THRESHOLDS';
    }
    return null;
  });

  readonly canPlan = computed(
    () => this.session.can('feeding.plan') || this.session.can('dog.write'),
  );

  readonly rows = computed<Row[]>(() => {
    const idx = new Map(this.order().map((id, i) => [id, i]));
    const pos = (r: Row) => idx.get(r.dog.dogId) ?? Number.MAX_SAFE_INTEGER;
    return ranked(this.board()?.dogs ?? []).sort((a, b) => pos(a) - pos(b));
  });
  readonly panelRows = computed(() => this.rows().slice(0, PANEL_ROWS));
  readonly served = computed(() => this.rows().filter((r) => r.dog.record).length);
  readonly diets = computed(() => this.rows().filter((r) => r.dog.dietNote));
  readonly noPlan = computed(
    () => this.rows().filter((r) => !r.dog.rationGrams || !r.dog.food).length,
  );
  readonly shiftGrams = computed(() =>
    this.rows().reduce((s, r) => s + (r.dog.rationGrams ?? 0), 0),
  );
  readonly lowFood = computed(() =>
    this.foods().filter((f) => f.low || (f.daysLeft !== null && f.daysLeft < 3)),
  );
  readonly lowFoodNames = computed(() =>
    this.lowFood()
      .map((f) => f.name)
      .join(', '),
  );
  readonly foodSummary = computed(() => this.foods().filter((f) => f.dogsUsing > 0));

  readonly shiftTitle = computed(() => {
    const s = this.board()?.shift;
    return s
      ? this.i18n.t('dining.shiftTitle', {
          shift: this.i18n.t(`mealShift.${s}` as TKey).toLowerCase(),
        })
      : '';
  });

  readonly filtered = computed(() => {
    const q = this.search().trim().toLocaleLowerCase('es');
    const f = this.filter();
    return this.rows().filter((r) => {
      if (f !== 'all' && this.group(r.state) !== f) return false;
      return (
        !q ||
        r.dog.name.toLocaleLowerCase('es').includes(q) ||
        (r.dog.boxCode ?? '').toLocaleLowerCase('es').includes(q)
      );
    });
  });

  readonly planRows = computed(() => {
    const q = this.search().trim().toLocaleLowerCase('es');
    return this.allDogs().filter(
      (d) =>
        !q ||
        d.name.toLocaleLowerCase('es').includes(q) ||
        (d.boxCode ?? '').toLocaleLowerCase('es').includes(q),
    );
  });

  /** Comederos 01-06: primero quien necesita atención (sin comer, pendientes) y luego las últimas raciones. */
  readonly sceneData = computed<InteriorData>(() => {
    const t = (k: TKey) => this.i18n.t(k);
    // Hasta 4 perros que requieren atención y, al menos, 2 de los que ya han comido.
    const here = this.rows().filter((r) => r.dog.sceneState !== 'ON_WALK');
    const todo = here.filter(
      (r) => r.state === 'none' || r.state === 'special' || r.state === 'pending',
    );
    const done = here.filter((r) => !todo.includes(r));
    const shown = done.slice(0, Math.min(2, done.length));
    const picks = [...todo.slice(0, STATIONS - shown.length), ...shown];
    if (picks.length < STATIONS)
      picks.push(...done.slice(shown.length, shown.length + STATIONS - picks.length));
    const occupants: InteriorOccupant[] = picks.map((r, slot): InteriorOccupant => {
      const d = r.dog;
      const base = { slot, dogId: d.dogId };
      switch (r.state) {
        case 'ate':
          return {
            ...base,
            label: `${d.name} · ${t('intake.ALL')}`,
            tone: 'walk',
            status: 'ok',
            pose: 'stand',
          };
        case 'partial':
          return {
            ...base,
            label: `${d.name} · ${t('intake.PARTIAL')}`,
            tone: 'pending',
            status: 'special',
            pose: 'stand',
            food: true,
          };
        case 'none':
          return {
            ...base,
            label: `${d.name} · ${t('intake.NONE')}`,
            tone: 'alert',
            icon: 'alert',
            status: 'alert',
            food: true,
          };
        case 'served':
          return {
            ...base,
            label: `${d.name} · ${d.rationGrams ? d.rationGrams + ' g' : t('dining.served')}`,
            tone: 'info',
            status: 'active',
            pose: 'stand',
            food: true,
          };
        case 'special':
          return {
            ...base,
            label: `${d.name} · ${t('dining.special')}`,
            tone: 'pending',
            icon: 'paw',
            status: 'special',
          };
        default:
          return {
            ...base,
            label: `${d.name} · ${t('dining.mealPending')}`,
            tone: 'alert',
            icon: 'clock',
            status: 'pending',
          };
      }
    });
    return { occupants };
  });

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      const s = this.shift();
      this.store.revision();
      if (c) void this.load(c, s);
    });
    effect(() => {
      const c = this.session.centerId();
      this.store.revision();
      if (c)
        void this.api
          .get<InventoryItemDto[]>(`/centers/${c}/inventory`, { area: 'DINING' })
          .then((i) => this.foods.set(i))
          .catch(() => undefined);
    });
    effect(() => {
      const c = this.session.centerId();
      const tab = this.tab();
      this.store.revision();
      if (c && tab === 'plan')
        void this.api
          .get<FeedingBoardDto>(`/centers/${c}/feeding`, { all: 'true' })
          .then((b) => this.allDogs.set(b.dogs));
      const date = this.board()?.date;
      if (c && date && tab === 'history')
        void this.api
          .get<FeedingRecordDto[]>(`/centers/${c}/feeding/records`, { date })
          .then((r) => this.history.set(r));
    });
  }

  private async load(centerId: string, shift: MealShift | null): Promise<void> {
    try {
      const b = await this.api.get<FeedingBoardDto>(
        `/centers/${centerId}/feeding`,
        shift ? { shift } : undefined,
      );
      if (centerId !== this.session.centerId()) return;
      const ids = ranked(b.dogs).map((r) => r.dog.dogId);
      const key = `${centerId}|${b.date}|${b.shift}`;
      if (key !== this.orderKey) {
        this.orderKey = key;
        this.order.set(ids);
      } else {
        // Mismo turno: se conserva el orden y los perros nuevos van al final.
        const keep = this.order().filter((id) => ids.includes(id));
        this.order.set([...keep, ...ids.filter((id) => !keep.includes(id))]);
      }
      this.board.set(b);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  private reload(): Promise<void> {
    return this.load(this.session.centerId()!, this.shift());
  }

  count(state: RowState): number {
    return this.rows().filter((r) => r.state === state).length;
  }

  private group(s: RowState): 'todo' | 'served' | 'none' {
    if (s === 'pending' || s === 'special') return 'todo';
    return s === 'none' ? 'none' : 'served';
  }

  countGroup(g: 'todo' | 'served' | 'none'): number {
    return this.rows().filter((r) => this.group(r.state) === g).length;
  }

  stateLabel(s: RowState): TKey {
    const map: Record<RowState, TKey> = {
      none: 'intake.NONE',
      special: 'dining.special',
      pending: 'dining.pending',
      partial: 'intake.PARTIAL',
      served: 'dining.servedNoCheck',
      ate: 'intake.ALL',
    };
    return map[s];
  }

  stateBadge(s: RowState): string {
    const map: Record<RowState, string> = {
      none: 'kt-badge-destructive',
      special: 'kt-badge-warning',
      pending: 'kt-badge-destructive kt-badge-outline',
      partial: 'kt-badge-warning',
      served: 'kt-badge-info',
      ate: 'kt-badge-success',
    };
    return map[s];
  }

  intakeBadge(i: FeedingIntake): string {
    return i === 'ALL'
      ? 'kt-badge-success'
      : i === 'PARTIAL'
        ? 'kt-badge-warning'
        : 'kt-badge-destructive';
  }

  intakeBtn(i: FeedingIntake): string {
    return i === 'ALL'
      ? 'kt-btn-success'
      : i === 'PARTIAL'
        ? 'kt-btn-warning'
        : 'kt-btn-destructive';
  }

  kg(grams: number): string {
    return new Intl.NumberFormat(this.i18n.intl(), { maximumFractionDigits: 2 }).format(
      grams / 1000,
    );
  }

  qty(n: number): string {
    return new Intl.NumberFormat(this.i18n.intl(), { maximumFractionDigits: 3 }).format(n);
  }

  onPick(p: InteriorPick | null): void {
    this.selectedDogId.set(p?.kind === 'dog' ? p.id : null);
  }

  async serve(d: FeedingDogDto): Promise<void> {
    const b = this.board();
    if (!b) return;
    this.busy.set(d.dogId);
    try {
      await this.api.post(`/centers/${this.session.centerId()}/feeding`, {
        dogId: d.dogId,
        shift: b.shift,
        date: b.date,
      });
      toast(this.i18n.t('dining.registered', { name: d.name }), 'success');
      this.selectedDogId.set(d.dogId);
      await this.reload();
      // El botón «Registrar» desaparece: el foco pasa a «Todo» de la misma fila.
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLButtonElement>(`[data-intake-for="${d.dogId}"] button`)
            ?.focus(),
        { injector: this.injector },
      );
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.busy.set(null);
    }
  }

  /** Abre de nuevo «Todo / Parte / Nada» de una ración ya marcada, con el foco en la opción actual. */
  editIntake(dogId: string): void {
    this.editingId.set(dogId);
    afterNextRender(
      () => {
        const group = this.host.nativeElement.querySelector(`[data-intake-for="${dogId}"]`);
        (
          group?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ??
          group?.querySelector<HTMLButtonElement>('button')
        )?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Marcar cuánto ha comido cierra el registro; para cambiarlo se usa «Editar». */
  async setIntake(d: FeedingDogDto, intake: FeedingIntake): Promise<void> {
    if (!d.record) return;
    try {
      if (d.record.intake !== intake)
        await this.api.patch(`/feeding/${d.record.id}/intake`, { intake });
      this.editingId.set(null);
      await this.reload();
      this.focusEdit(d.dogId);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  private focusEdit(dogId: string): void {
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLButtonElement>(`[data-edit-intake-for="${dogId}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  async undo(d: FeedingDogDto): Promise<void> {
    if (!d.record) return;
    try {
      await this.api.delete(`/feeding/${d.record.id}`);
      this.editingId.set(null);
      toast(this.i18n.t('dining.undone'), 'success');
      await this.reload();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  /* -------------------------------------------------------------- plan */

  draftOf(d: FeedingDogDto): PlanDraft {
    return (
      this.drafts()[d.dogId] ?? {
        foodItemId: d.food?.id ?? '',
        rationGrams: d.rationGrams,
        mealShifts: d.mealShifts,
        dietNote: d.dietNote ?? '',
      }
    );
  }

  edit(d: FeedingDogDto, patch: Partial<PlanDraft>): void {
    this.drafts.update((m) => ({ ...m, [d.dogId]: { ...this.draftOf(d), ...patch } }));
  }

  toggleShift(d: FeedingDogDto, s: MealShift): void {
    const cur = this.draftOf(d).mealShifts;
    this.edit(d, {
      mealShifts: cur.includes(s)
        ? cur.filter((x) => x !== s)
        : SHIFTS.filter((x) => x === s || cur.includes(x)),
    });
  }

  dirty(d: FeedingDogDto): boolean {
    const x = this.drafts()[d.dogId];
    if (!x) return false;
    return (
      x.foodItemId !== (d.food?.id ?? '') ||
      (x.rationGrams ?? null) !== (d.rationGrams ?? null) ||
      x.mealShifts.join() !== d.mealShifts.join() ||
      x.dietNote.trim() !== (d.dietNote ?? '')
    );
  }

  async savePlan(d: FeedingDogDto): Promise<void> {
    const x = this.draftOf(d);
    try {
      await this.api.patch(`/dogs/${d.dogId}/feeding-plan`, {
        foodItemId: x.foodItemId || null,
        rationGrams:
          x.rationGrams === null || (x.rationGrams as unknown) === ''
            ? null
            : Number(x.rationGrams),
        mealShifts: x.mealShifts,
        dietNote: x.dietNote.trim() || null,
      });
      toast(this.i18n.t('dining.planSaved', { name: d.name }), 'success');
      this.drafts.update((m) => {
        const { [d.dogId]: _, ...rest } = m;
        return rest;
      });
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  /* ---------------------------------------------------- configuración */

  openConfig(): void {
    const s = this.store.center()?.settings;
    if (!s) return;
    this.config.set({
      times: { ...s.mealShiftTimes },
      alertOn: s.mealAlertMinutes !== null,
      alertMinutes: s.mealAlertMinutes ?? 120,
      incidentOn: s.mealIncidentMinutes !== null,
      incidentMinutes: s.mealIncidentMinutes ?? 240,
    });
  }

  patchConfig(patch: Partial<MealConfig>): void {
    this.config.update((c) => (c ? { ...c, ...patch } : c));
  }

  setTime(shift: MealShift, value: string): void {
    this.config.update((c) => (c ? { ...c, times: { ...c.times, [shift]: value } } : c));
  }

  async saveConfig(): Promise<void> {
    const c = this.config();
    if (!c || this.configError()) return;
    this.savingConfig.set(true);
    try {
      await this.api.patch<CenterDto>(`/centers/${this.session.centerId()}/settings`, {
        mealShiftTimes: c.times,
        mealAlertMinutes: c.alertOn ? Number(c.alertMinutes) : null,
        mealIncidentMinutes: c.alertOn && c.incidentOn ? Number(c.incidentMinutes) : null,
      });
      toast(this.i18n.t('dining.configSaved'), 'success');
      this.config.set(null);
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.savingConfig.set(false);
    }
  }

  /** 120 → «2 h», 90 → «1 h 30 min». */
  dur(minutes: number): string {
    const n = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(n / 60);
    const m = n % 60;
    const min = this.i18n.t('dining.min');
    return [h ? `${h} h` : '', m ? `${m} ${min}` : ''].filter(Boolean).join(' ');
  }

  /** Hora «HH:MM» + minutos («+1 d» si pasa de medianoche). */
  plus(hhmm: string, minutes: number): string {
    const base = hhmmToMinutes(hhmm);
    if (base === null) return '—';
    const t = base + Math.max(0, Math.round(Number(minutes) || 0));
    const p = (x: number) => String(x).padStart(2, '0');
    const hm = `${p(Math.floor(t / 60) % 24)}:${p(t % 60)}`;
    return t >= 1440 ? `${hm} (+1 d)` : hm;
  }

  time = fmtTime;
}
