import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { InteriorData, InteriorOccupant, InteriorPick } from '@kanimasave/scene';
import type {
  DogListItemDto,
  DoseSlotDto,
  IncidentDto,
  InventoryItemDto,
  MedicationPlanDto,
  VetAgendaDto,
  VetFollowUpDto,
  VetNoticeDto,
} from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe, type TKey } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtAgo, fmtDate, fmtDateTime, fmtTime } from '../../shared/format';
import { InventoryPanelComponent } from '../../shared/inventory/inventory-panel.component';
import { InteriorCanvasComponent } from '../../shared/scene/interior-canvas.component';
import {
  AvatarComponent,
  EmptyStateComponent,
  ModalComponent,
  SeverityBadgeComponent,
} from '../../shared/ui/ui';

type VetTab = '3d' | 'meds' | 'incidents' | 'followups' | 'notices' | 'inventory';
type Reason = 'incident' | 'overdue' | 'due' | 'followup' | 'notice' | 'upcoming';

interface DogCare {
  dogId: string;
  name: string;
  boxCode: string | null;
  doses: DoseSlotDto[];
  incidents: IncidentDto[];
  followUps: VetFollowUpDto[];
  notices: VetNoticeDto[];
  reason: Reason;
  rank: number;
  /** Primera toma pendiente (para la etiqueta). */
  nextDose: DoseSlotDto | null;
}

const RANK: Record<Reason, number> = {
  incident: 0,
  overdue: 1,
  due: 2,
  followup: 3,
  notice: 4,
  upcoming: 5,
};
const WAITING_SLOTS = 5;

/**
 * Veterinaria: agenda de cuidados del día (medicación, incidencias que requieren veterinario,
 * seguimientos y avisos de consulta), interior 3D y botiquín. Operativo, no historia clínica.
 */
@Component({
  selector: 'cnp-vet',
  imports: [
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    InteriorCanvasComponent,
    InventoryPanelComponent,
    AvatarComponent,
    EmptyStateComponent,
    ModalComponent,
    SeverityBadgeComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="cnp-crumbs" [attr.aria-label]="'common.breadcrumb' | t">
      <a routerLink="/"><i class="ki-filled ki-home-2"></i>{{ 'crumb.center' | t }}</a>
      <span>/</span>
      <span class="font-semibold text-foreground">{{ 'nav.vet' | t }}</span>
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
            @if (t.count && t.count()) {
              <span class="kt-badge kt-badge-sm kt-badge-destructive">{{ t.count() }}</span>
            }
          </button>
        }
      </div>
      <div class="flex flex-wrap gap-2">
        @if (session.can('vet.care.manage')) {
          <button type="button" class="kt-btn kt-btn-outline kt-btn-sm" (click)="openPlan()">
            <i class="ki-filled ki-capsule"></i>{{ 'care.newPlan' | t }}
          </button>
          <button type="button" class="kt-btn kt-btn-outline kt-btn-sm" (click)="openFollowUp()">
            <i class="ki-filled ki-calendar-add"></i>{{ 'care.newFollowUp' | t }}
          </button>
        }
        @if (session.can('vet.notice.create')) {
          <button
            type="button"
            class="kt-btn kt-btn-outline kt-btn-sm"
            (click)="noticeOpen.set(true)"
          >
            <i class="ki-filled ki-plus"></i>{{ 'vet.new' | t }}
          </button>
        }
      </div>
    </div>

    @switch (tab()) {
      @case ('3d') {
        <div class="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_420px]">
          <section
            class="cnp-scene-frame h-[calc(100vh-210px)] min-h-[460px]"
            [attr.aria-label]="'vet.region' | t"
          >
            <div class="cnp-scene-title">
              <span
                class="flex size-10 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400"
                ><i class="ki-filled ki-plus-squared text-2xl"></i
              ></span>
              <div class="text-lg font-bold">
                {{ 'nav.vet' | t }}
                <span class="font-semibold text-muted-foreground"
                  >› {{ 'vet.room' | t: { n: 1 } }}</span
                >
              </div>
            </div>
            <cnp-interior-canvas
              kind="VET"
              [data]="sceneData()"
              [highlight]="selectedDogId()"
              (picked)="onPick($event)"
            />
          </section>

          <aside class="flex flex-col gap-3 xl:h-[calc(100vh-210px)] xl:overflow-y-auto">
            <div class="kt-card p-4">
              <h1 class="flex items-center gap-2 text-lg font-bold">
                <i class="ki-filled ki-plus-squared text-2xl text-primary"></i>{{ 'vet.care' | t }}
                <span class="ms-auto text-xs font-normal text-muted-foreground"
                  >{{ 'care.today' | t }} · {{ agenda()?.now }}</span
                >
              </h1>
              <div class="mt-3 grid grid-cols-4 gap-2">
                <button
                  type="button"
                  class="cnp-stat border-amber-500/40 bg-amber-500/10"
                  (click)="tab.set('meds')"
                >
                  <i class="ki-filled ki-capsule text-lg text-amber-300"></i>
                  <b class="text-xl">{{ pendingDoses().length }}</b>
                  <span class="text-[11px] leading-tight">{{ 'care.statMeds' | t }}</span>
                </button>
                <button
                  type="button"
                  class="cnp-stat border-red-500/40 bg-red-500/10"
                  (click)="tab.set('incidents')"
                >
                  <i class="ki-filled ki-information-2 text-lg text-red-400"></i>
                  <b class="text-xl">{{ agenda()?.incidents?.length ?? 0 }}</b>
                  <span class="text-[11px] leading-tight">{{ 'care.statIncidents' | t }}</span>
                </button>
                <button
                  type="button"
                  class="cnp-stat border-cyan-500/40 bg-cyan-500/10"
                  (click)="tab.set('followups')"
                >
                  <i class="ki-filled ki-calendar-tick text-lg text-cyan-300"></i>
                  <b class="text-xl">{{ dueFollowUps().length }}</b>
                  <span class="text-[11px] leading-tight">{{ 'care.statFollowUps' | t }}</span>
                </button>
                <button
                  type="button"
                  class="cnp-stat border-violet-500/40 bg-violet-500/10"
                  (click)="tab.set('notices')"
                >
                  <i class="ki-filled ki-pulse text-lg text-violet-300"></i>
                  <b class="text-xl">{{ agenda()?.notices?.length ?? 0 }}</b>
                  <span class="text-[11px] leading-tight">{{ 'vet.reviews' | t }}</span>
                </button>
              </div>
              @if (agenda()?.lowStock) {
                <button
                  type="button"
                  class="mt-2 flex w-full items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-start text-xs"
                  (click)="tab.set('inventory')"
                >
                  <i class="ki-filled ki-package text-red-400"></i>
                  {{ 'care.lowStock' | t: { count: agenda()!.lowStock } }}
                </button>
              }
            </div>

            <div class="kt-card p-4" data-testid="vet-selected">
              @if (selected(); as c) {
                @let d = dogOf(c.dogId);
                <div class="flex items-start gap-3">
                  <cnp-avatar
                    [src]="d?.photoUrl"
                    [alt]="'common.photoOf' | t: { name: c.name }"
                    [size]="84"
                  />
                  <div class="min-w-0 grow">
                    <div class="text-xl font-bold leading-tight">{{ c.name }}</div>
                    <div class="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <i class="ki-filled ki-home-2"></i
                      >{{ 'common.boxN' | t: { code: c.boxCode ?? '—' } }}
                    </div>
                    <div class="mt-1.5 flex flex-wrap gap-1">
                      <span class="kt-badge kt-badge-sm" [class]="reasonBadge(c.reason)">{{
                        reasonText(c)
                      }}</span>
                      @if (d?.sceneState === 'ON_WALK') {
                        <span class="kt-badge kt-badge-sm kt-badge-success"
                          ><i class="ki-filled ki-route"></i>{{ 'sceneState.ON_WALK' | t }}</span
                        >
                      }
                    </div>
                  </div>
                </div>

                @if (c.incidents.length) {
                  <h3 class="cnp-section-title mt-3">
                    <i class="ki-filled ki-information-2 text-red-400"></i
                    >{{ 'care.incidents' | t }}
                  </h3>
                  @for (i of c.incidents; track i.id) {
                    <div
                      class="mt-1.5 rounded-lg border border-red-500/40 bg-red-500/5 p-2 text-sm"
                    >
                      <div class="flex items-center gap-2">
                        <cnp-severity [severity]="i.severity" />
                        <span class="font-semibold">{{ incidentType(i.type) }}</span>
                        <span class="ms-auto text-xs text-muted-foreground">{{
                          ago(i.occurredAt)
                        }}</span>
                      </div>
                      <p class="mt-1">{{ i.description }}</p>
                      <div class="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                        {{ i.reportedBy.displayName }}
                        @if (session.can('vet.care.manage')) {
                          <button
                            type="button"
                            class="kt-btn kt-btn-primary kt-btn-xs ms-auto"
                            (click)="openReview(i)"
                          >
                            {{ 'care.review' | t }}
                          </button>
                        }
                      </div>
                    </div>
                  }
                }

                @if (c.doses.length) {
                  <h3 class="cnp-section-title mt-3">
                    <i class="ki-filled ki-capsule text-amber-300"></i>{{ 'care.medsToday' | t }}
                  </h3>
                  <ul class="mt-1.5 divide-y divide-border rounded-lg border border-border">
                    @for (s of c.doses; track s.planId + s.slot) {
                      <li class="flex flex-wrap items-center gap-2 px-2.5 py-2 text-sm">
                        <span class="w-11 shrink-0 font-mono font-bold">{{ s.slot }}</span>
                        <div class="min-w-0 grow">
                          <div class="truncate font-medium">
                            {{ s.medication ?? ('care.medHidden' | t) }}
                          </div>
                          <div class="truncate text-xs text-muted-foreground">
                            {{ s.dose ?? '' }}{{ s.withFood ? ' · ' + ('care.withFood' | t) : '' }}
                          </div>
                        </div>
                        <ng-container *ngTemplateOutlet="doseActions; context: { $implicit: s }" />
                      </li>
                    }
                  </ul>
                }

                @if (c.followUps.length) {
                  <h3 class="cnp-section-title mt-3">
                    <i class="ki-filled ki-calendar-tick text-cyan-300"></i
                    >{{ 'care.followUps' | t }}
                  </h3>
                  @for (fu of c.followUps; track fu.id) {
                    <div
                      class="mt-1.5 flex items-center gap-2 rounded-lg border border-border p-2 text-sm"
                    >
                      <div class="min-w-0 grow">
                        <div class="font-medium">{{ fu.title ?? ('care.followUpHidden' | t) }}</div>
                        <div
                          class="text-xs"
                          [class]="
                            fu.dueDate <= today() ? 'text-amber-300' : 'text-muted-foreground'
                          "
                        >
                          {{ 'care.dueOn' | t: { date: date(fu.dueDate) } }}
                        </div>
                      </div>
                      @if (session.can('vet.care.manage')) {
                        <button
                          type="button"
                          class="kt-btn kt-btn-outline kt-btn-xs"
                          (click)="openDone(fu)"
                        >
                          <i class="ki-filled ki-check"></i>{{ 'care.done' | t }}
                        </button>
                      }
                    </div>
                  }
                }

                @for (n of c.notices; track n.id) {
                  <h3 class="cnp-section-title mt-3">
                    <i class="ki-filled ki-pulse text-violet-300"></i>{{ 'vet.reviewNotice' | t }}
                  </h3>
                  <div class="mt-1.5 rounded-lg border border-border p-2 text-sm">
                    <div class="text-xs text-muted-foreground">
                      {{
                        'vet.requested'
                          | t: { name: n.requestedBy.displayName, ago: ago(n.requestedAt) }
                      }}
                    </div>
                    @if (n.note) {
                      <p class="mt-1">{{ n.note }}</p>
                    }
                    @if (session.can('vet.notice.fulfill')) {
                      <div class="mt-2 flex gap-2">
                        @if (n.status === 'PENDING') {
                          <button
                            type="button"
                            class="kt-btn kt-btn-outline kt-btn-xs"
                            (click)="updateNotice(n, 'ACKNOWLEDGED')"
                          >
                            {{ 'vet.stepConsult' | t }}
                          </button>
                        }
                        <button
                          type="button"
                          class="kt-btn kt-btn-primary kt-btn-xs"
                          (click)="updateNotice(n, 'COMPLETED')"
                        >
                          <i class="ki-filled ki-clipboard"></i>{{ 'vet.complete' | t }}
                        </button>
                      </div>
                    }
                  </div>
                }

                <div class="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                  <a class="kt-btn kt-btn-ghost kt-btn-sm" [routerLink]="['/perros', c.dogId]"
                    ><i class="ki-filled ki-exit-right-corner"></i>{{ 'card.profile' | t }}</a
                  >
                  @if (session.can('vet.care.manage')) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-ghost kt-btn-sm"
                      (click)="openPlan(c.dogId)"
                    >
                      <i class="ki-filled ki-capsule"></i>{{ 'care.newPlan' | t }}
                    </button>
                    <button
                      type="button"
                      class="kt-btn kt-btn-ghost kt-btn-sm"
                      (click)="openFollowUp(c.dogId)"
                    >
                      <i class="ki-filled ki-calendar-add"></i>{{ 'care.newFollowUp' | t }}
                    </button>
                  }
                </div>
              } @else {
                <cnp-empty
                  [title]="'care.nothingToday' | t"
                  [text]="'vet.selectHint' | t"
                  icon="ki-check-circle"
                />
              }
            </div>

            @if (care().length) {
              <div class="kt-card">
                <div class="kt-card-header min-h-11">
                  <h2 class="kt-card-title text-sm">
                    {{ 'care.agenda' | t: { count: care().length } }}
                  </h2>
                </div>
                <div class="kt-card-content flex flex-col gap-1.5 p-2">
                  @for (c of care(); track c.dogId) {
                    <div
                      class="cnp-list-item cursor-pointer text-start hover:border-primary"
                      [class.border-primary]="c.dogId === selected()?.dogId"
                      (click)="selectedDogId.set(c.dogId)"
                      (keydown.enter)="selectedDogId.set(c.dogId)"
                      (keydown.space)="$event.preventDefault(); selectedDogId.set(c.dogId)"
                      tabindex="0"
                      role="button"
                    >
                      <cnp-avatar [src]="dogOf(c.dogId)?.photoUrl" [alt]="c.name" [size]="34" />
                      <span class="min-w-0 grow">
                        <a
                          class="block truncate text-sm font-semibold hover:text-primary hover:underline"
                          [routerLink]="['/perros', c.dogId]"
                          (click)="$event.stopPropagation()"
                          (keydown.enter)="$event.stopPropagation()"
                          >{{ c.name }}</a
                        >
                        <span class="block truncate text-xs text-muted-foreground">{{
                          summary(c)
                        }}</span>
                      </span>
                      <span class="kt-badge kt-badge-sm shrink-0" [class]="reasonBadge(c.reason)">{{
                        reasonText(c)
                      }}</span>
                    </div>
                  }
                </div>
              </div>
            }
            <p class="px-1 text-xs text-muted-foreground">{{ 'vet.scopeNote' | t }}</p>
          </aside>
        </div>
      }

      @case ('meds') {
        <div class="grid grid-cols-1 gap-3 2xl:grid-cols-2">
          <div class="kt-card">
            <div class="kt-card-header">
              <h2 class="kt-card-title">{{ 'care.medsToday' | t }}</h2>
              <span class="text-sm text-muted-foreground">{{
                'care.dosesDone' | t: { done: doneDoses(), total: agenda()?.doses?.length ?? 0 }
              }}</span>
            </div>
            <div class="kt-card-content flex flex-col gap-1.5 p-3">
              @for (s of agenda()?.doses ?? []; track s.planId + s.slot) {
                <div class="cnp-list-item">
                  <span class="w-12 shrink-0 font-mono text-base font-bold">{{ s.slot }}</span>
                  <cnp-avatar [src]="dogOf(s.dogId)?.photoUrl" [alt]="s.dogName" [size]="32" />
                  <div class="min-w-0 grow text-sm">
                    <div class="truncate font-semibold">
                      {{ s.dogName }}
                      <span class="text-xs font-normal text-muted-foreground">{{
                        s.boxCode ?? ''
                      }}</span>
                    </div>
                    <div class="truncate text-xs text-muted-foreground">
                      {{ s.medication ?? ('care.medHidden' | t) }}{{ s.dose ? ' · ' + s.dose : ''
                      }}{{ s.withFood ? ' · ' + ('care.withFood' | t) : '' }}
                    </div>
                  </div>
                  <ng-container *ngTemplateOutlet="doseActions; context: { $implicit: s }" />
                </div>
              } @empty {
                <cnp-empty [title]="'care.noDoses' | t" icon="ki-capsule" />
              }
            </div>
          </div>
          <div class="kt-card">
            <div class="kt-card-header">
              <h2 class="kt-card-title">{{ 'care.plans' | t }}</h2>
              @if (session.can('vet.care.manage')) {
                <button type="button" class="kt-btn kt-btn-primary kt-btn-sm" (click)="openPlan()">
                  <i class="ki-filled ki-plus"></i>{{ 'care.newPlan' | t }}
                </button>
              }
            </div>
            <div class="kt-card-content flex flex-col gap-1.5 p-3">
              @for (p of plans(); track p.id) {
                <div class="cnp-list-item items-start">
                  <cnp-avatar [src]="dogOf(p.dogId)?.photoUrl" [alt]="p.dogName" [size]="32" />
                  <div class="min-w-0 grow text-sm">
                    <div class="font-semibold">
                      {{ p.dogName }} · {{ p.medication ?? ('care.medHidden' | t) }}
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
                      @if (p.item) {
                        · <i class="ki-filled ki-package"></i> {{ p.item.name }} ({{ p.doseAmount }}
                        {{ p.item.unit }})
                      }
                    </div>
                    @if (p.instructions) {
                      <div class="mt-0.5 text-xs">{{ p.instructions }}</div>
                    }
                  </div>
                  @if (session.can('vet.care.manage')) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-ghost kt-btn-xs"
                      (click)="stopPlan(p)"
                    >
                      {{ 'care.stop' | t }}
                    </button>
                  }
                </div>
              } @empty {
                <cnp-empty [title]="'care.noPlans' | t" icon="ki-capsule" />
              }
            </div>
          </div>
        </div>
      }

      @case ('incidents') {
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'care.incidentsOpen' | t }}</h2>
          </div>
          <div class="kt-card-content flex flex-col gap-2 p-3">
            @for (i of agenda()?.incidents ?? []; track i.id) {
              <div class="rounded-lg border border-red-500/40 bg-red-500/5 p-3">
                <div class="flex flex-wrap items-center gap-2">
                  <cnp-severity [severity]="i.severity" />
                  <span class="font-semibold"
                    >{{ i.dogName ?? '—' }} · {{ incidentType(i.type) }}</span
                  >
                  <span class="ms-auto text-xs text-muted-foreground"
                    >{{ dateTime(i.occurredAt) }} · {{ i.reportedBy.displayName }}</span
                  >
                </div>
                <p class="mt-1 text-sm">{{ i.description }}</p>
                @if (session.can('vet.care.manage')) {
                  <div class="mt-2 flex gap-2">
                    <button
                      type="button"
                      class="kt-btn kt-btn-primary kt-btn-sm"
                      (click)="openReview(i)"
                    >
                      <i class="ki-filled ki-clipboard"></i>{{ 'care.review' | t }}
                    </button>
                    <button
                      type="button"
                      class="kt-btn kt-btn-ghost kt-btn-sm"
                      (click)="setNeedsVet(i, false)"
                    >
                      {{ 'care.notForVet' | t }}
                    </button>
                  </div>
                }
              </div>
            } @empty {
              <cnp-empty [title]="'care.noIncidents' | t" icon="ki-shield-tick" />
            }
          </div>
        </div>
        <div class="kt-card mt-3">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'care.incidentsReviewed' | t }}</h2>
          </div>
          <div class="kt-card-content flex flex-col gap-1.5 p-3">
            @for (i of reviewed(); track i.id) {
              <div class="cnp-list-item items-start text-sm">
                <cnp-severity [severity]="i.severity" />
                <div class="min-w-0 grow">
                  <div class="font-semibold">
                    {{ i.dogName ?? '—' }} · {{ incidentType(i.type) }}
                  </div>
                  @if (i.vetOutcome) {
                    <div class="text-xs">{{ i.vetOutcome }}</div>
                  }
                  <div class="text-xs text-muted-foreground">
                    {{ i.vetReviewedBy?.displayName ?? '' }} ·
                    {{ i.vetReviewedAt ? dateTime(i.vetReviewedAt) : '' }}
                  </div>
                </div>
              </div>
            } @empty {
              <p class="text-sm text-muted-foreground">{{ 'common.noResults' | t }}</p>
            }
          </div>
        </div>
      }

      @case ('followups') {
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'care.followUps' | t }}</h2>
            @if (session.can('vet.care.manage')) {
              <button
                type="button"
                class="kt-btn kt-btn-primary kt-btn-sm"
                (click)="openFollowUp()"
              >
                <i class="ki-filled ki-plus"></i>{{ 'care.newFollowUp' | t }}
              </button>
            }
          </div>
          <div class="kt-card-content flex flex-col gap-1.5 p-3">
            @for (fu of openFollowUps(); track fu.id) {
              <div class="cnp-list-item">
                <span
                  class="kt-badge kt-badge-sm shrink-0"
                  [class]="
                    fu.dueDate < today()
                      ? 'kt-badge-destructive'
                      : fu.dueDate === today()
                        ? 'kt-badge-warning'
                        : 'kt-badge-outline'
                  "
                  >{{ date(fu.dueDate) }}</span
                >
                <cnp-avatar [src]="dogOf(fu.dogId)?.photoUrl" [alt]="fu.dogName" [size]="32" />
                <div class="min-w-0 grow text-sm">
                  <div class="font-semibold">
                    {{ fu.dogName }} · {{ fu.title ?? ('care.followUpHidden' | t) }}
                  </div>
                  @if (fu.detail) {
                    <div class="text-xs text-muted-foreground">{{ fu.detail }}</div>
                  }
                </div>
                @if (session.can('vet.care.manage')) {
                  <button
                    type="button"
                    class="kt-btn kt-btn-outline kt-btn-xs"
                    (click)="openDone(fu)"
                  >
                    <i class="ki-filled ki-check"></i>{{ 'care.done' | t }}
                  </button>
                }
              </div>
            } @empty {
              <cnp-empty [title]="'care.noFollowUps' | t" icon="ki-calendar-tick" />
            }
          </div>
        </div>
        <div class="kt-card mt-3">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'care.followUpsDone' | t }}</h2>
          </div>
          <div class="kt-card-content flex flex-col gap-1.5 p-3">
            @for (fu of doneFollowUps(); track fu.id) {
              <div class="cnp-list-item text-sm">
                <i class="ki-filled ki-check-circle text-emerald-400"></i>
                <div class="min-w-0 grow">
                  <div class="font-semibold">
                    {{ fu.dogName }} · {{ fu.title ?? ('care.followUpHidden' | t) }}
                  </div>
                  <div class="text-xs text-muted-foreground">
                    {{ fu.outcome ? fu.outcome + ' · ' : '' }}{{ fu.doneBy?.displayName ?? '' }} ·
                    {{ fu.doneAt ? dateTime(fu.doneAt) : '' }}
                  </div>
                </div>
              </div>
            } @empty {
              <p class="text-sm text-muted-foreground">{{ 'common.noResults' | t }}</p>
            }
          </div>
        </div>
      }

      @case ('notices') {
        <div class="kt-card">
          <div class="kt-card-content flex flex-col gap-2 p-3">
            @for (n of agenda()?.notices ?? []; track n.id) {
              <article class="rounded-lg border border-border p-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 font-semibold">
                    <cnp-avatar [src]="dogOf(n.dogId)?.photoUrl" [alt]="n.dogName" [size]="32" />
                    {{ n.boxCode ?? '—' }} · {{ n.dogName }}
                  </span>
                  <span
                    class="kt-badge kt-badge-sm"
                    [class]="n.status === 'PENDING' ? 'kt-badge-warning' : 'kt-badge-info'"
                    >{{ 'vetStatus.' + n.status | t }}</span
                  >
                </div>
                <div class="mt-1 text-xs text-muted-foreground">
                  {{ n.dueAfterWalk ? ('vet.afterWalk' | t) + ' · ' : ''
                  }}{{ ago(n.requestedAt) }} ·
                  {{ n.requestedBy.displayName }}
                </div>
                @if (n.note) {
                  <p class="mt-1 text-sm">{{ n.note }}</p>
                }
                @if (session.can('vet.notice.fulfill')) {
                  <div class="mt-2 flex flex-wrap gap-1.5">
                    @if (n.status === 'PENDING') {
                      <button
                        type="button"
                        class="kt-btn kt-btn-outline kt-btn-sm"
                        (click)="updateNotice(n, 'ACKNOWLEDGED')"
                      >
                        {{ 'vet.acknowledge' | t }}
                      </button>
                    }
                    <button
                      type="button"
                      class="kt-btn kt-btn-primary kt-btn-sm"
                      (click)="updateNotice(n, 'COMPLETED')"
                    >
                      <i class="ki-filled ki-check"></i>{{ 'vet.complete' | t }}
                    </button>
                    <button
                      type="button"
                      class="kt-btn kt-btn-ghost kt-btn-sm"
                      (click)="updateNotice(n, 'CANCELLED')"
                    >
                      {{ 'common.cancel' | t }}
                    </button>
                  </div>
                }
              </article>
            } @empty {
              <cnp-empty [title]="'vet.empty' | t" icon="ki-pulse" />
            }
          </div>
        </div>
      }

      @case ('inventory') {
        <cnp-inventory-panel area="VET" />
      }
    }

    <ng-template #doseActions let-s>
      <span class="flex shrink-0 items-center gap-1">
        @if (s.record) {
          <span
            class="kt-badge kt-badge-sm"
            [class]="s.state === 'GIVEN' ? 'kt-badge-success' : 'kt-badge-secondary'"
            >{{ 'doseState.' + s.state | t }} · {{ time(s.record.recordedAt) }}</span
          >
          @if (session.can('medication.administer')) {
            <button type="button" class="kt-btn kt-btn-ghost kt-btn-xs" (click)="undoDose(s)">
              {{ 'dining.undo' | t }}
            </button>
          }
        } @else {
          <span class="kt-badge kt-badge-sm" [class]="doseBadge(s.state)">{{
            'doseState.' + s.state | t
          }}</span>
          @if (session.can('medication.administer')) {
            <button
              type="button"
              class="kt-btn kt-btn-primary kt-btn-xs"
              (click)="dose(s, 'GIVEN')"
            >
              <i class="ki-filled ki-check"></i>{{ 'care.give' | t }}
            </button>
            <button
              type="button"
              class="kt-btn kt-btn-ghost kt-btn-xs"
              (click)="dose(s, 'SKIPPED')"
            >
              {{ 'care.skip' | t }}
            </button>
          }
        }
      </span>
    </ng-template>

    <cnp-modal [open]="planOpen()" [title]="'care.newPlan' | t" (closed)="planOpen.set(false)">
      <div class="grid grid-cols-2 gap-3">
        <label class="col-span-2 flex flex-col gap-1 text-sm"
          >{{ 'common.dog' | t }}
          <select class="kt-select" [(ngModel)]="planForm.dogId" name="pd">
            @for (d of dogs(); track d.id) {
              <option [value]="d.id">{{ d.boxCode }} · {{ d.name }}</option>
            }
          </select></label
        >
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.medication' | t
          }}<input class="kt-input" [(ngModel)]="planForm.medication" name="pm" maxlength="120"
        /></label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.dose' | t
          }}<input class="kt-input" [(ngModel)]="planForm.dose" name="pdo" maxlength="120"
        /></label>
        <label class="col-span-2 flex flex-col gap-1 text-sm"
          >{{ 'care.times' | t }}
          <input
            class="kt-input"
            [(ngModel)]="planForm.times"
            name="pt"
            [placeholder]="'care.timesPlaceholder' | t"
          />
          <span class="text-xs text-muted-foreground">{{
            'care.timesHint' | t: { times: parsedTimes().join(', ') || '—' }
          }}</span>
        </label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.start' | t
          }}<input class="kt-input" type="date" [(ngModel)]="planForm.startDate" name="ps"
        /></label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.end' | t
          }}<input class="kt-input" type="date" [(ngModel)]="planForm.endDate" name="pe"
        /></label>
        <label class="col-span-2 flex items-center gap-2 text-sm"
          ><input type="checkbox" class="kt-switch" [(ngModel)]="planForm.withFood" name="pw" />{{
            'care.withFood' | t
          }}</label
        >
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.stockItem' | t }}
          <select class="kt-select" [(ngModel)]="planForm.itemId" name="pi">
            <option value="">—</option>
            @for (i of vetItems(); track i.id) {
              <option [value]="i.id">{{ i.name }} ({{ i.unit }})</option>
            }
          </select></label
        >
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.doseAmount' | t
          }}<input
            class="kt-input"
            type="number"
            min="0"
            step="any"
            [(ngModel)]="planForm.doseAmount"
            name="pa"
            [disabled]="!planForm.itemId"
        /></label>
        <label class="col-span-2 flex flex-col gap-1 text-sm"
          >{{ 'care.instructions' | t
          }}<textarea
            class="kt-textarea"
            rows="2"
            [(ngModel)]="planForm.instructions"
            name="pin"
            maxlength="1000"
          ></textarea>
        </label>
      </div>
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="planOpen.set(false)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="
            !planForm.dogId ||
            !planForm.medication.trim() ||
            !planForm.dose.trim() ||
            !parsedTimes().length
          "
          (click)="savePlan()"
        >
          {{ 'common.save' | t }}
        </button>
      </div>
    </cnp-modal>

    <cnp-modal [open]="fuOpen()" [title]="'care.newFollowUp' | t" (closed)="fuOpen.set(false)">
      <div class="flex flex-col gap-3">
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'common.dog' | t }}
          <select class="kt-select" [(ngModel)]="fuForm.dogId" name="fd">
            @for (d of dogs(); track d.id) {
              <option [value]="d.id">{{ d.boxCode }} · {{ d.name }}</option>
            }
          </select></label
        >
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.what' | t
          }}<input class="kt-input" [(ngModel)]="fuForm.title" name="ft" maxlength="160"
        /></label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.dueDate' | t
          }}<input class="kt-input" type="date" [(ngModel)]="fuForm.dueDate" name="fdd"
        /></label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.detail' | t
          }}<textarea
            class="kt-textarea"
            rows="2"
            [(ngModel)]="fuForm.detail"
            name="fde"
            maxlength="1000"
          ></textarea>
        </label>
      </div>
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="fuOpen.set(false)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="!fuForm.dogId || fuForm.title.trim().length < 2 || !fuForm.dueDate"
          (click)="saveFollowUp()"
        >
          {{ 'common.save' | t }}
        </button>
      </div>
    </cnp-modal>

    <cnp-modal [open]="!!reviewing()" [title]="'care.review' | t" (closed)="reviewing.set(null)">
      @if (reviewing(); as i) {
        <p class="mb-3 text-sm">
          <b>{{ i.dogName ?? '—' }} · {{ incidentType(i.type) }}</b
          ><br />{{ i.description }}
        </p>
      }
      <div class="flex flex-col gap-3">
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'care.outcome' | t
          }}<textarea
            class="kt-textarea"
            rows="3"
            [(ngModel)]="reviewForm.outcome"
            name="ro"
            maxlength="1000"
          ></textarea>
        </label>
        <label class="flex items-center gap-2 text-sm"
          ><input
            type="checkbox"
            class="kt-switch"
            [(ngModel)]="reviewForm.withFollowUp"
            name="rf"
          />{{ 'care.addFollowUp' | t }}</label
        >
        @if (reviewForm.withFollowUp) {
          <div class="grid grid-cols-[1fr_160px] gap-2">
            <input
              class="kt-input"
              [(ngModel)]="reviewForm.title"
              name="rt"
              [placeholder]="'care.what' | t"
              [attr.aria-label]="'care.what' | t"
            />
            <input
              class="kt-input"
              type="date"
              [(ngModel)]="reviewForm.dueDate"
              name="rd"
              [attr.aria-label]="'care.dueDate' | t"
            />
          </div>
        }
      </div>
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="reviewing.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="
            reviewForm.outcome.trim().length < 2 ||
            (reviewForm.withFollowUp && (!reviewForm.title.trim() || !reviewForm.dueDate))
          "
          (click)="saveReview()"
        >
          {{ 'common.save' | t }}
        </button>
      </div>
    </cnp-modal>

    <cnp-modal [open]="!!closing()" [title]="'care.done' | t" (closed)="closing.set(null)">
      <label class="flex flex-col gap-1 text-sm"
        >{{ 'care.outcome' | t
        }}<textarea
          class="kt-textarea"
          rows="3"
          [(ngModel)]="doneOutcome"
          name="do"
          maxlength="1000"
        ></textarea>
      </label>
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="closing.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button type="button" class="kt-btn kt-btn-primary" (click)="saveDone()">
          {{ 'common.save' | t }}
        </button>
      </div>
    </cnp-modal>

    <cnp-modal [open]="noticeOpen()" [title]="'vet.newTitle' | t" (closed)="noticeOpen.set(false)">
      <div class="flex flex-col gap-3">
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'common.dog' | t }}
          <select class="kt-select" [(ngModel)]="noticeForm.dogId" name="nd">
            @for (d of dogs(); track d.id) {
              <option [value]="d.id">{{ d.boxCode }} · {{ d.name }}</option>
            }
          </select></label
        >
        <label class="flex items-center gap-2 text-sm"
          ><input
            type="checkbox"
            class="kt-switch"
            [(ngModel)]="noticeForm.dueAfterWalk"
            name="na"
          />{{ 'vet.dueAfterWalk' | t }}</label
        >
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'form.healthNote' | t
          }}<textarea
            class="kt-textarea"
            rows="3"
            [(ngModel)]="noticeForm.note"
            name="nn"
          ></textarea>
        </label>
      </div>
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="noticeOpen.set(false)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="!noticeForm.dogId"
          (click)="createNotice()"
        >
          {{ 'vet.create' | t }}
        </button>
      </div>
    </cnp-modal>
  `,
})
export class VetComponent {
  readonly store = inject(CenterStore);
  private readonly i18n = inject(I18n);
  readonly session = inject(Session);
  private readonly api = inject(Api);

  readonly agenda = signal<VetAgendaDto | null>(null);
  readonly plans = signal<MedicationPlanDto[]>([]);
  readonly reviewed = signal<IncidentDto[]>([]);
  readonly openFollowUps = signal<VetFollowUpDto[]>([]);
  readonly doneFollowUps = signal<VetFollowUpDto[]>([]);
  readonly dogs = signal<DogListItemDto[]>([]);
  readonly vetItems = signal<InventoryItemDto[]>([]);
  readonly tab = signal<VetTab>('3d');
  readonly selectedDogId = signal<string | null>(null);
  readonly planOpen = signal(false);
  readonly fuOpen = signal(false);
  readonly noticeOpen = signal(false);
  readonly reviewing = signal<IncidentDto | null>(null);
  readonly closing = signal<VetFollowUpDto | null>(null);

  planForm = this.emptyPlan();
  fuForm = { dogId: '', title: '', detail: '', dueDate: '' };
  reviewForm = { outcome: '', withFollowUp: false, title: '', dueDate: '' };
  noticeForm = { dogId: '', dueAfterWalk: true, note: '' };
  doneOutcome = '';

  readonly today = computed(() => this.agenda()?.date ?? '');
  readonly pendingDoses = computed(() => (this.agenda()?.doses ?? []).filter((d) => !d.record));
  readonly doneDoses = computed(() => (this.agenda()?.doses ?? []).filter((d) => d.record).length);
  readonly dueFollowUps = computed(() =>
    (this.agenda()?.followUps ?? []).filter((f) => f.dueDate <= this.today()),
  );
  private readonly overdue = computed(
    () => this.pendingDoses().filter((d) => d.state === 'OVERDUE').length,
  );
  private readonly sceneDogs = computed(
    () => new Map((this.store.scene()?.dogs ?? []).map((d) => [d.id, d])),
  );

  readonly tabs: { id: VetTab; label: TKey; icon: string; count?: () => number }[] = [
    { id: '3d', label: 'tab.view3d', icon: 'ki-cube-2' },
    { id: 'meds', label: 'care.tabMeds', icon: 'ki-capsule', count: () => this.overdue() },
    {
      id: 'incidents',
      label: 'care.tabIncidents',
      icon: 'ki-information-2',
      count: () => this.agenda()?.incidents.length ?? 0,
    },
    { id: 'followups', label: 'care.tabFollowUps', icon: 'ki-calendar-tick' },
    { id: 'notices', label: 'vet.consults', icon: 'ki-clipboard' },
    {
      id: 'inventory',
      label: 'care.tabInventory',
      icon: 'ki-package',
      count: () => this.agenda()?.lowStock ?? 0,
    },
  ];

  /** Perros con algo pendiente hoy, ordenados por prioridad (incidencia > toma atrasada > …). */
  readonly care = computed<DogCare[]>(() => {
    const a = this.agenda();
    if (!a) return [];
    const map = new Map<string, DogCare>();
    const get = (dogId: string, name: string, boxCode: string | null) => {
      let c = map.get(dogId);
      if (!c) {
        c = {
          dogId,
          name,
          boxCode,
          doses: [],
          incidents: [],
          followUps: [],
          notices: [],
          reason: 'upcoming',
          rank: 9,
          nextDose: null,
        };
        map.set(dogId, c);
      }
      return c;
    };
    const bump = (c: DogCare, r: Reason) => {
      if (RANK[r] < c.rank) {
        c.rank = RANK[r];
        c.reason = r;
      }
    };
    for (const s of a.doses) {
      const c = get(s.dogId, s.dogName, s.boxCode);
      c.doses.push(s);
      if (s.record) continue;
      c.nextDose ??= s;
      bump(c, s.state === 'OVERDUE' ? 'overdue' : s.state === 'DUE' ? 'due' : 'upcoming');
    }
    for (const i of a.incidents) {
      if (!i.dogId) continue;
      const c = get(i.dogId, i.dogName ?? '—', this.sceneDogs().get(i.dogId)?.boxCode ?? null);
      c.incidents.push(i);
      bump(c, 'incident');
    }
    for (const f of a.followUps) {
      const c = get(f.dogId, f.dogName, f.boxCode);
      c.followUps.push(f);
      if (f.dueDate <= a.date) bump(c, 'followup');
    }
    for (const n of a.notices) {
      const c = get(n.dogId, n.dogName, n.boxCode);
      c.notices.push(n);
      bump(c, 'notice');
    }
    // Fuera quedan los que solo tienen tomas ya registradas o seguimientos futuros.
    return [...map.values()]
      .filter((c) => c.rank < 9)
      .sort(
        (x, y) =>
          x.rank - y.rank ||
          (x.nextDose?.slot ?? '99').localeCompare(y.nextDose?.slot ?? '99') ||
          x.name.localeCompare(y.name, 'es'),
      );
  });

  readonly selected = computed<DogCare | null>(() => {
    const id = this.selectedDogId();
    const list = this.care();
    return list.find((c) => c.dogId === id) ?? list[0] ?? null;
  });

  readonly sceneData = computed<InteriorData>(() => {
    const t = (k: TKey, p?: Record<string, number>) => this.i18n.t(k, p);
    const occupants: InteriorOccupant[] = [];
    const present = this.care().filter(
      (c) => this.sceneDogs().get(c.dogId)?.sceneState !== 'ON_WALK',
    );
    const table = present.find((c) => c.notices.some((n) => n.status === 'ACKNOWLEDGED')) ?? null;
    if (table)
      occupants.push({
        slot: 0,
        dogId: table.dogId,
        label: `${table.name} · ${t('vet.inConsult')}`,
        tone: 'pending',
        icon: 'vet',
        status: 'special',
      });
    present
      .filter((c) => c !== table)
      .slice(0, WAITING_SLOTS)
      .forEach((c, i) => {
        occupants.push({
          slot: i + 1,
          dogId: c.dogId,
          label: `${c.name} · ${this.reasonText(c)}`,
          ...this.visual(c),
        });
      });
    return {
      occupants,
      room: {
        text: `${t('vet.room', { n: 1 })} · ${t(table ? 'vet.inUse' : 'vet.free')}`,
        tone: table ? 'walk' : 'info',
        icon: 'vet',
      },
    };
  });

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      this.store.revision();
      if (c) void this.loadAgenda(c);
    });
    effect(() => {
      const c = this.session.centerId();
      const tab = this.tab();
      this.store.revision();
      if (!c) return;
      if (tab === 'meds')
        void this.api
          .get<MedicationPlanDto[]>(`/centers/${c}/medication-plans`)
          .then((p) => this.plans.set(p));
      if (tab === 'incidents')
        void this.api
          .get<IncidentDto[]>(`/centers/${c}/vet/incidents`, { reviewed: 'true' })
          .then((r) => this.reviewed.set(r));
      if (tab === 'followups')
        void Promise.all([
          this.api.get<VetFollowUpDto[]>(`/centers/${c}/vet/follow-ups`),
          this.api.get<VetFollowUpDto[]>(`/centers/${c}/vet/follow-ups`, { status: 'DONE' }),
        ]).then(([o, d]) => {
          this.openFollowUps.set(o);
          this.doneFollowUps.set(d);
        });
    });
    effect(() => {
      const c = this.session.centerId();
      const need = this.planOpen() || this.fuOpen() || this.noticeOpen();
      if (c && need && !this.dogs().length)
        void this.api.get<DogListItemDto[]>(`/centers/${c}/dogs`).then((d) => this.dogs.set(d));
      if (c && this.planOpen())
        void this.api
          .get<InventoryItemDto[]>(`/centers/${c}/inventory`, { area: 'VET' })
          .then((i) => this.vetItems.set(i));
    });
  }

  private async loadAgenda(centerId: string): Promise<void> {
    try {
      this.agenda.set(await this.api.get<VetAgendaDto>(`/centers/${centerId}/vet/agenda`));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  dogOf(id: string) {
    return this.sceneDogs().get(id) ?? null;
  }

  private visual(c: DogCare): Pick<InteriorOccupant, 'tone' | 'icon' | 'status'> {
    switch (c.reason) {
      case 'incident':
      case 'overdue':
        return { tone: 'alert', icon: 'alert', status: 'alert' };
      case 'due':
        return { tone: 'pending', icon: 'clock', status: 'special' };
      case 'notice':
        return { tone: 'pending', icon: 'vet', status: 'special' };
      default:
        return { tone: 'info', icon: c.reason === 'followup' ? 'vet' : 'clock', status: 'active' };
    }
  }

  reasonText(c: DogCare): string {
    const t = (k: TKey, p?: Record<string, string>) => this.i18n.t(k, p);
    switch (c.reason) {
      case 'incident':
        return t('care.rIncident');
      case 'overdue':
        return t('care.rOverdue', { time: c.nextDose?.slot ?? '' });
      case 'due':
      case 'upcoming':
        return t('care.rMed', { time: c.nextDose?.slot ?? '' });
      case 'followup':
        return t('care.rFollowUp');
      default:
        return t('care.rNotice');
    }
  }

  reasonBadge(r: Reason): string {
    if (r === 'incident' || r === 'overdue') return 'kt-badge-destructive';
    if (r === 'due' || r === 'notice') return 'kt-badge-warning';
    return 'kt-badge-info';
  }

  doseBadge(state: string): string {
    if (state === 'OVERDUE') return 'kt-badge-destructive';
    return state === 'DUE' ? 'kt-badge-warning' : 'kt-badge-outline';
  }

  summary(c: DogCare): string {
    const parts: string[] = [];
    const pending = c.doses.filter((d) => !d.record).length;
    if (pending) parts.push(this.i18n.t('care.sumMeds', { count: pending }));
    if (c.incidents.length)
      parts.push(this.i18n.t('care.sumIncidents', { count: c.incidents.length }));
    if (c.followUps.length)
      parts.push(this.i18n.t('care.sumFollowUps', { count: c.followUps.length }));
    if (c.notices.length) parts.push(this.i18n.t('care.rNotice'));
    return parts.join(' · ');
  }

  incidentType(type: string): string {
    return this.i18n.tOr(`incidentType.${type}`, type);
  }

  onPick(p: InteriorPick | null): void {
    if (p?.kind === 'dog') this.selectedDogId.set(p.id);
  }

  /* ---------------------------------------------------------- acciones */

  private async run(fn: () => Promise<unknown>, okKey: TKey = 'care.saved'): Promise<boolean> {
    try {
      await fn();
      toast(this.i18n.t(okKey), 'success');
      await this.store.refresh();
      return true;
    } catch (e) {
      toast(this.i18n.error(e), 'error');
      return false;
    }
  }

  dose(s: DoseSlotDto, status: 'GIVEN' | 'SKIPPED'): void {
    void this.run(() =>
      this.api.post(`/centers/${this.session.centerId()}/medication-doses`, {
        planId: s.planId,
        slot: s.slot,
        date: this.today(),
        status,
      }),
    );
  }

  undoDose(s: DoseSlotDto): void {
    const rec = s.record;
    if (rec) void this.run(() => this.api.delete(`/medication-doses/${rec.id}`));
  }

  updateNotice(n: VetNoticeDto, status: 'ACKNOWLEDGED' | 'COMPLETED' | 'CANCELLED'): void {
    void this.run(() => this.api.patch(`/vet-notices/${n.id}`, { status }), 'vet.updated');
  }

  stopPlan(p: MedicationPlanDto): void {
    void this.run(() => this.api.patch(`/medication-plans/${p.id}`, { active: false }));
  }

  setNeedsVet(i: IncidentDto, needsVet: boolean): void {
    void this.run(() => this.api.patch(`/incidents/${i.id}/needs-vet`, { needsVet }));
  }

  private emptyPlan() {
    return {
      dogId: '',
      medication: '',
      dose: '',
      times: '',
      withFood: false,
      startDate: '',
      endDate: '',
      itemId: '',
      doseAmount: null as number | null,
      instructions: '',
    };
  }

  /** «8, 14:30; 20» → ['08:00', '14:30', '20:00']. */
  parsedTimes(): string[] {
    return [
      ...new Set(
        this.planForm.times
          .split(/[,\s;]+/)
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x) => (/^\d{1,2}$/.test(x) ? `${x}:00` : x))
          .map((x) => (/^\d:\d\d$/.test(x) ? `0${x}` : x))
          .filter((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)),
      ),
    ].sort();
  }

  openPlan(dogId = ''): void {
    this.planForm = { ...this.emptyPlan(), dogId, startDate: this.today() };
    this.planOpen.set(true);
  }

  async savePlan(): Promise<void> {
    const f = this.planForm;
    const ok = await this.run(() =>
      this.api.post(`/centers/${this.session.centerId()}/medication-plans`, {
        dogId: f.dogId,
        medication: f.medication.trim(),
        dose: f.dose.trim(),
        times: this.parsedTimes(),
        withFood: f.withFood,
        ...(f.startDate ? { startDate: f.startDate } : {}),
        ...(f.endDate ? { endDate: f.endDate } : {}),
        ...(f.instructions.trim() ? { instructions: f.instructions.trim() } : {}),
        ...(f.itemId ? { itemId: f.itemId, doseAmount: f.doseAmount ?? null } : {}),
      }),
    );
    if (ok) {
      this.planOpen.set(false);
      this.selectedDogId.set(f.dogId);
    }
  }

  openFollowUp(dogId = ''): void {
    this.fuForm = { dogId, title: '', detail: '', dueDate: this.today() };
    this.fuOpen.set(true);
  }

  async saveFollowUp(): Promise<void> {
    const f = this.fuForm;
    const ok = await this.run(() =>
      this.api.post(`/centers/${this.session.centerId()}/vet/follow-ups`, {
        dogId: f.dogId,
        title: f.title.trim(),
        dueDate: f.dueDate,
        ...(f.detail.trim() ? { detail: f.detail.trim() } : {}),
      }),
    );
    if (ok) this.fuOpen.set(false);
  }

  openReview(i: IncidentDto): void {
    this.reviewForm = { outcome: '', withFollowUp: false, title: '', dueDate: this.today() };
    this.reviewing.set(i);
  }

  async saveReview(): Promise<void> {
    const i = this.reviewing();
    if (!i) return;
    const f = this.reviewForm;
    const ok = await this.run(() =>
      this.api.post(`/incidents/${i.id}/vet-review`, {
        outcome: f.outcome.trim(),
        ...(f.withFollowUp ? { followUp: { title: f.title.trim(), dueDate: f.dueDate } } : {}),
      }),
    );
    if (ok) this.reviewing.set(null);
  }

  openDone(fu: VetFollowUpDto): void {
    this.doneOutcome = '';
    this.closing.set(fu);
  }

  async saveDone(): Promise<void> {
    const fu = this.closing();
    if (!fu) return;
    const ok = await this.run(() =>
      this.api.patch(`/vet/follow-ups/${fu.id}`, {
        status: 'DONE',
        ...(this.doneOutcome.trim() ? { outcome: this.doneOutcome.trim() } : {}),
      }),
    );
    if (ok) this.closing.set(null);
  }

  async createNotice(): Promise<void> {
    const f = this.noticeForm;
    const ok = await this.run(
      () =>
        this.api.post(`/centers/${this.session.centerId()}/vet-notices`, {
          dogId: f.dogId,
          dueAfterWalk: f.dueAfterWalk,
          note: f.note || undefined,
        }),
      'vet.created',
    );
    if (ok) {
      this.noticeOpen.set(false);
      this.noticeForm = { dogId: '', dueAfterWalk: true, note: '' };
    }
  }

  ago = fmtAgo;
  date = fmtDate;
  dateTime = fmtDateTime;
  time = fmtTime;
}
