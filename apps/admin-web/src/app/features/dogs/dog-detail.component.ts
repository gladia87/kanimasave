import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { ScenePick } from '@kanimasave/scene';
import {
  type AlertDto,
  type DogDetailDto,
  type DogHistoryDto,
  type LocationDto,
  type Severity,
  type UserListItemDto,
  type WalkGroupDto,
} from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe, type TKey } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtAgo, fmtDate, fmtDateTime, fmtTime } from '../../shared/format';
import { SceneCanvasComponent } from '../../shared/scene/scene-canvas.component';
import { interiorRoute } from '../../shared/scene/interior-route';
import { ResolveAlertModalComponent } from '../../shared/alerts/resolve-alert-modal.component';
import { fichaState, returnUrl } from '../../shared/return-url';
import { DogCareComponent } from './dog-care.component';
import {
  AvatarComponent,
  EmptyStateComponent,
  ModalComponent,
  SeverityBadgeComponent,
  StateBadgeComponent,
  WalkAgeComponent,
} from '../../shared/ui/ui';
import { WalkDialogs } from '../../shared/walks/walk-dialogs.component';

type Tab = 'summary' | 'care' | 'feeding' | 'handling' | 'walks' | 'history';
type TimelineFilter = 'all' | 'incident' | 'alert' | 'vet' | 'move';
type TimelineType = Exclude<TimelineFilter, 'all'>;

/** Entrada de la línea de tiempo del historial (incidencia, alerta, aviso veterinario o cambio de box). */
interface TimelineEntry {
  key: string;
  type: TimelineType;
  at: string;
  icon: string;
  /** Clases del nodo circular sobre la línea. */
  node: string;
  /** Borde de la tarjeta mientras el registro sigue abierto. */
  accent: string;
  title: string;
  severity: Severity | null;
  status: string | null;
  closed: boolean;
  text: string | null;
  details: string[];
  /** Nota de cierre (resolución de una alerta o incidencia) y quién la escribió. */
  note: { by: string | null; text: string } | null;
}

/** Aspecto por tipo: icono, nodo y borde de acento (abierto). */
const TIMELINE_LOOK: Record<TimelineType, Pick<TimelineEntry, 'icon' | 'node' | 'accent'>> = {
  incident: {
    icon: 'ki-information-2',
    node: 'bg-red-500/15 text-red-400',
    accent: 'border-red-500/50',
  },
  alert: {
    icon: 'ki-notification-on',
    node: 'bg-amber-500/15 text-amber-300',
    accent: 'border-amber-500/50',
  },
  vet: { icon: 'ki-pulse', node: 'bg-cyan-500/15 text-cyan-300', accent: 'border-cyan-500/50' },
  move: {
    icon: 'ki-home-2',
    node: 'bg-emerald-500/15 text-emerald-400',
    accent: 'border-emerald-500/50',
  },
};

/** Ficha del perro (§7.3.4): foto real, identificación, box, GPP, equipo, notas permitidas, autorizaciones, paseos y movimientos. */
@Component({
  selector: 'cnp-dog-detail',
  imports: [
    FormsModule,
    RouterLink,
    SceneCanvasComponent,
    DogCareComponent,
    AvatarComponent,
    StateBadgeComponent,
    SeverityBadgeComponent,
    WalkAgeComponent,
    EmptyStateComponent,
    ModalComponent,
    ResolveAlertModalComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav
      class="mb-3 flex items-center gap-2 text-sm text-muted-foreground"
      [attr.aria-label]="'common.breadcrumb' | t"
    >
      @if (drawer()) {
        <span class="flex items-center gap-1.5 font-medium text-foreground"
          ><i class="ki-filled ki-abstract-26 text-primary"></i>{{ 'drawer.dogTitle' | t }}</span
        >
        <a
          [routerLink]="['/perros', id()]"
          [state]="{ from: router.url }"
          class="kt-btn kt-btn-ghost kt-btn-sm ms-auto"
          ><i class="ki-filled ki-exit-right-corner"></i>{{ 'drawer.openFull' | t }}</a
        >
      } @else {
        <a routerLink="/perros" class="hover:text-primary"
          ><i class="ki-filled ki-arrow-left"></i> {{ 'nav.dogs' | t }}</a
        ><span>/</span><span class="text-foreground">{{ dog()?.name }}</span>
      }
      <button
        type="button"
        class="kt-btn kt-btn-icon kt-btn-outline kt-btn-sm"
        [class.ms-auto]="!drawer()"
        (click)="close()"
        [title]="'common.close' | t"
        [attr.aria-label]="'common.close' | t"
        data-testid="dog-detail-close"
      >
        <i class="ki-filled ki-cross"></i>
      </button>
    </nav>
    @if (dog(); as d) {
      <div
        [class]="
          drawer()
            ? 'grid grid-cols-1 gap-3'
            : 'grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]'
        "
      >
        <!-- En el drawer el plano ya está detrás: la ficha ocupa todo el panel. -->
        @if (!drawer()) {
          <section
            class="cnp-scene-frame h-[300px] xl:h-[calc(100vh-150px)]"
            [attr.aria-label]="'detail.location' | t"
          >
            <cnp-scene-canvas
              [snapshot]="store.scene()"
              [focus]="{ kind: 'dog', id: d.id }"
              mode="boxes"
              (picked)="onPick($event)"
            />
          </section>
        }
        <div class="flex flex-col gap-3">
          <div class="kt-card p-4">
            <div class="flex flex-wrap items-center gap-4">
              <cnp-avatar
                [src]="d.photoUrl"
                [alt]="'common.photoOf' | t: { name: d.name }"
                [size]="110"
              />
              <div class="min-w-0 grow">
                <h1 class="text-3xl font-bold">{{ d.name }}</h1>
                <div class="mt-2 flex flex-wrap gap-2">
                  <cnp-state-badge [state]="d.sceneState" />
                  <span class="kt-badge kt-badge-outline kt-badge-secondary"
                    ><i class="ki-filled ki-home-2"></i
                    >{{ 'common.boxN' | t: { code: d.boxCode ?? '—' } }}</span
                  >
                  <cnp-walk-age [age]="d.walkAge" />
                  @if (d.isGpp) {
                    <span class="kt-badge kt-badge-warning"
                      ><i class="ki-filled ki-shield-cross"></i>{{ 'detail.gppLicense' | t }}</span
                    >
                  }
                  @if (d.needsEarlyWalk) {
                    <span class="kt-badge kt-badge-destructive kt-badge-outline"
                      ><i class="ki-filled ki-drop"></i>{{ 'detail.earlyWalk' | t }}</span
                    >
                  }
                  @if (d.flags.needsCodeReview) {
                    <span class="kt-badge kt-badge-secondary"
                      ><i class="ki-filled ki-barcode"></i>{{ 'detail.codePending' | t }}</span
                    >
                  }
                  @if (d.rationGrams) {
                    <button
                      type="button"
                      class="kt-badge kt-badge-outline kt-badge-info"
                      (click)="tab.set('feeding')"
                    >
                      <i class="ki-filled ki-coffee"></i
                      >{{
                        'dogCare.planChip'
                          | t: { grams: d.rationGrams, times: d.mealShifts.length }
                      }}{{ d.foodItem ? ' · ' + d.foodItem.name : '' }}
                    </button>
                  }
                  @if (d.dietNote) {
                    <button
                      type="button"
                      class="kt-badge kt-badge-warning"
                      (click)="tab.set('feeding')"
                    >
                      <i class="ki-filled ki-star"></i>{{ d.dietNote }}
                    </button>
                  }
                </div>
              </div>
              <div class="flex flex-col gap-2">
                @if (d.activeWalk) {
                  <button
                    type="button"
                    class="kt-btn kt-btn-primary"
                    (click)="dialogs.openComplete(d.activeWalk!)"
                  >
                    {{ 'walk.finish' | t }}
                  </button>
                } @else if (
                  session.can('walk.write') && d.status === 'PRESENT' && !d.activeWalkId
                ) {
                  <button type="button" class="kt-btn kt-btn-primary" (click)="start(d)">
                    <i class="ki-filled ki-route"></i>{{ 'walk.start' | t }}
                  </button>
                }
                @if (session.can('dog.write')) {
                  <a class="kt-btn kt-btn-outline" [routerLink]="['/perros', d.id, 'editar']"
                    ><i class="ki-filled ki-pencil"></i>{{ 'detail.edit' | t }}</a
                  >
                }
              </div>
            </div>
            <div
              class="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm md:grid-cols-5"
            >
              <div>
                <div class="text-xs text-muted-foreground">{{ 'detail.breed' | t }}</div>
                {{ d.breed ?? '—' }}
              </div>
              <div>
                <div class="text-xs text-muted-foreground">{{ 'detail.sex' | t }}</div>
                {{ d.sex ? ('sex.' + d.sex | t) : '—' }}
              </div>
              <div>
                <div class="text-xs text-muted-foreground">{{ 'detail.age' | t }}</div>
                {{ age(d.birthDate) }}
              </div>
              <div>
                <div class="text-xs text-muted-foreground">{{ 'detail.weight' | t }}</div>
                {{ d.weightKg ? d.weightKg + ' kg' : '—' }}
              </div>
              <div>
                <div class="text-xs text-muted-foreground">{{ 'csv.code' | t }}</div>
                {{ d.externalCode ?? '—' }}
              </div>
            </div>
          </div>

          @if (d.openAlerts.length || d.hiddenAlertCount || d.sceneState === 'NEEDS_ATTENTION') {
            <section
              class="rounded-xl border p-3"
              [class]="
                urgent(d)
                  ? 'border-red-500/60 bg-red-500/10'
                  : 'border-amber-500/50 bg-amber-500/10'
              "
              role="alert"
              [attr.aria-label]="'detail.attentionTitle' | t"
            >
              <div class="mb-2 flex items-center gap-2">
                <i
                  class="ki-filled ki-information-2 text-lg"
                  [class]="urgent(d) ? 'text-red-400' : 'text-amber-300'"
                ></i>
                <h2 class="grow text-sm font-semibold">
                  {{
                    d.sceneState === 'NEEDS_ATTENTION'
                      ? ('detail.attentionTitle' | t)
                      : ('detail.openAlertsTitle' | t: { count: d.openAlerts.length })
                  }}
                </h2>
                <a routerLink="/alertas" class="kt-link text-xs">{{ 'detail.seeAllAlerts' | t }}</a>
              </div>
              <div class="flex flex-col gap-2">
                @for (a of d.openAlerts; track a.id) {
                  <article class="rounded-lg border border-border bg-background/60 p-2.5">
                    <div class="flex items-start gap-2">
                      <cnp-severity [severity]="a.severity" />
                      <div class="min-w-0 grow">
                        <div class="font-semibold">
                          {{ 'alertKind.' + a.kind | t }} · {{ alertTitle(a, d.name) }}
                        </div>
                        @if (a.description) {
                          <p class="mt-0.5 text-sm text-muted-foreground">{{ a.description }}</p>
                        }
                        <div class="mt-1 text-xs text-muted-foreground">
                          <i class="ki-filled ki-time"></i>
                          {{ 'detail.alertSince' | t: { ago: ago(a.createdAt) } }} ·
                          {{ 'alertState.' + a.state | t }}
                          @if (a.assignedTo) {
                            · {{ 'detail.alertAssigned' | t: { name: a.assignedTo.displayName } }}
                          }
                        </div>
                      </div>
                      @if (canResolve(a)) {
                        <button
                          type="button"
                          class="kt-btn kt-btn-outline kt-btn-sm shrink-0"
                          (click)="resolving.set(a)"
                        >
                          <i class="ki-filled ki-check"></i>{{ 'alerts.resolve' | t }}
                        </button>
                      }
                    </div>
                  </article>
                }
                @if (d.hiddenAlertCount) {
                  <p class="text-sm">
                    <i class="ki-filled ki-lock"></i>
                    {{
                      d.openAlerts.length
                        ? ('detail.hiddenAlerts' | t: { count: d.hiddenAlertCount })
                        : ('detail.attentionNoDetail' | t)
                    }}
                  </p>
                }
              </div>
            </section>
          }

          <div class="kt-tabs kt-tabs-line flex gap-1 border-b border-border" role="tablist">
            @for (t of tabs(); track t.id) {
              <button
                type="button"
                role="tab"
                class="kt-tab-toggle px-3 py-2 text-sm font-medium border-b-2"
                [class]="
                  tab() === t.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground'
                "
                [attr.aria-selected]="tab() === t.id"
                (click)="tab.set(t.id)"
              >
                <i class="ki-filled" [class]="t.icon"></i> {{ t.label | t }}
              </button>
            }
          </div>

          @switch (tab()) {
            @case ('summary') {
              <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div class="kt-card">
                  <div class="kt-card-header min-h-12">
                    <h2 class="kt-card-title text-sm">{{ 'detail.walk' | t }}</h2>
                  </div>
                  <div class="kt-card-content text-sm flex flex-col gap-2">
                    @if (d.activeWalk; as w) {
                      <div class="cnp-list-item border-emerald-500/50">
                        <i class="ki-filled ki-route text-emerald-400"></i
                        >{{
                          'detail.onWalkWith'
                            | t: { walker: w.walker.displayName, time: time(w.startedAt) }
                        }}
                      </div>
                    }
                    <div>
                      {{ 'detail.lastWalk' | t }}
                      <strong>{{
                        d.lastWalkEndedAt ? dateTime(d.lastWalkEndedAt) : ('age.none' | t)
                      }}</strong>
                    </div>
                    @if (d.pairedDogs.length) {
                      <div>
                        {{ 'detail.pairedWith' | t }}
                        @for (p of d.pairedDogs; track p.id) {
                          <a class="kt-link" [routerLink]="['/perros', p.id]"
                            >{{ p.boxCode }} · {{ p.name }}</a
                          >
                        }
                      </div>
                    }
                    @if (d.flags.hasPendingVetNotice) {
                      <div class="kt-alert kt-alert-warning">
                        <i class="ki-filled ki-pulse"></i>{{ 'detail.vetPendingAfter' | t }}
                      </div>
                    }
                  </div>
                </div>
                <div class="kt-card">
                  <div class="kt-card-header min-h-12">
                    <h2 class="kt-card-title text-sm">{{ 'detail.health' | t }}</h2>
                  </div>
                  <div class="kt-card-content text-sm flex flex-col gap-2">
                    @if (d.vetNotices) {
                      @for (v of d.vetNotices; track v.id) {
                        <div class="cnp-list-item">
                          <i class="ki-filled ki-pulse text-amber-300"></i>
                          <div class="grow">
                            <div class="font-medium">{{ 'vetStatus.' + v.status | t }}</div>
                            <div class="text-xs text-muted-foreground">
                              {{ date(v.requestedAt) }} · {{ v.note ?? '' }}
                            </div>
                          </div>
                        </div>
                      } @empty {
                        <p class="text-muted-foreground">{{ 'detail.noNotices' | t }}</p>
                      }
                    } @else {
                      <p class="text-muted-foreground">
                        <i class="ki-filled ki-lock"></i> {{ 'detail.healthRestricted' | t }}
                      </p>
                    }
                  </div>
                </div>
                <cnp-dog-care class="md:col-span-2" [dogId]="d.id" [dog]="d" view="today" />
              </div>
            }
            @case ('care') {
              <cnp-dog-care [dogId]="d.id" [dog]="d" view="care" />
            }
            @case ('feeding') {
              <cnp-dog-care [dogId]="d.id" [dog]="d" view="feeding" />
            }
            @case ('handling') {
              <div class="kt-card">
                <div class="kt-card-content flex flex-col gap-3 text-sm">
                  @if (d.handling; as h) {
                    <div class="grid grid-cols-2 gap-3">
                      <div>
                        <div class="text-xs text-muted-foreground">{{ 'detail.muzzle' | t }}</div>
                        {{ h.muzzleSize ?? '—' }}
                      </div>
                      <div>
                        <div class="text-xs text-muted-foreground">
                          {{ 'detail.equipment' | t }}
                        </div>
                        {{ h.equipment ?? '—' }}
                      </div>
                    </div>
                    <div>
                      <div class="text-xs text-muted-foreground">
                        {{ 'detail.handlingNote' | t }}
                      </div>
                      {{ h.handlingNote ?? '—' }}
                    </div>
                    <h3 class="cnp-section-title mt-2">{{ 'detail.restrictions' | t }}</h3>
                    @for (r of h.restrictions; track r.id) {
                      <div class="cnp-list-item">
                        <i class="ki-filled ki-lock-2 text-cyan-300"></i>
                        <div class="grow">
                          {{ 'restriction.' + r.kind | t }}
                          {{ r.requiredRole ? '· ' + ('role.' + r.requiredRole | t) : '' }}
                          {{ r.specificUser ? '· ' + r.specificUser.displayName : '' }}
                          @if (r.note) {
                            <div class="text-xs text-muted-foreground">{{ r.note }}</div>
                          }
                        </div>
                        @if (session.can('dog.write') || session.can('authorization.grant')) {
                          <button
                            type="button"
                            class="kt-btn kt-btn-ghost kt-btn-sm"
                            (click)="revokeRestriction(r.id)"
                          >
                            {{ 'detail.remove' | t }}
                          </button>
                        }
                      </div>
                    } @empty {
                      <p class="text-muted-foreground">{{ 'detail.noRestrictions' | t }}</p>
                    }
                    @if (session.can('dog.write') || session.can('authorization.grant')) {
                      <div class="flex flex-wrap items-end gap-2">
                        <select
                          class="kt-select w-56"
                          [(ngModel)]="newRestriction.kind"
                          name="rk"
                          [attr.aria-label]="'detail.restrictionType' | t"
                        >
                          <option value="ROLE_REQUIRED">
                            {{ 'restriction.ROLE_REQUIRED' | t }}
                          </option>
                          <option value="AUTHORIZATION_REQUIRED">
                            {{ 'restriction.AUTHORIZATION_REQUIRED' | t }}
                          </option>
                          <option value="NO_GROUP_WALK">
                            {{ 'restriction.NO_GROUP_WALK' | t }}
                          </option>
                        </select>
                        @if (newRestriction.kind === 'ROLE_REQUIRED') {
                          <select
                            class="kt-select w-44"
                            [(ngModel)]="newRestriction.requiredRole"
                            name="rr"
                            [attr.aria-label]="'common.role' | t"
                          >
                            <option value="WALKER_CMS">{{ 'role.WALKER_CMS' | t }}</option>
                            <option value="COORDINATOR">{{ 'role.COORDINATOR' | t }}</option>
                            <option value="ETHOLOGY">{{ 'role.ETHOLOGY' | t }}</option>
                          </select>
                        }
                        <input
                          class="kt-input w-56"
                          [placeholder]="'detail.note' | t"
                          [(ngModel)]="newRestriction.note"
                          name="rn"
                        />
                        <button
                          type="button"
                          class="kt-btn kt-btn-outline"
                          (click)="addRestriction()"
                        >
                          {{ 'common.add' | t }}
                        </button>
                      </div>
                    }
                  } @else {
                    <p class="text-muted-foreground">
                      <i class="ki-filled ki-lock"></i> {{ 'detail.handlingRestricted' | t }}
                    </p>
                  }
                </div>
              </div>
              @if (d.authorizations) {
                <div class="kt-card mt-3">
                  <div class="kt-card-header min-h-12">
                    <h2 class="kt-card-title text-sm">{{ 'detail.authorizations' | t }}</h2>
                    @if (session.can('authorization.grant')) {
                      <button
                        type="button"
                        class="kt-btn kt-btn-primary kt-btn-sm"
                        (click)="openGrant()"
                      >
                        <i class="ki-filled ki-plus"></i>{{ 'detail.addPerson' | t }}
                      </button>
                    }
                  </div>
                  <div class="kt-card-table">
                    <table class="kt-table">
                      <thead>
                        <tr>
                          <th>{{ 'common.person' | t }}</th>
                          <th>{{ 'detail.granted' | t }}</th>
                          <th>{{ 'detail.expires' | t }}</th>
                          <th>{{ 'common.status' | t }}</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (a of d.authorizations; track a.id) {
                          <tr>
                            <td>{{ a.user.displayName }}</td>
                            <td>{{ date(a.grantedAt) }} · {{ a.grantedBy.displayName }}</td>
                            <td>{{ a.expiresAt ? date(a.expiresAt) : ('detail.noExpiry' | t) }}</td>
                            <td>
                              @if (a.active) {
                                <span class="kt-badge kt-badge-sm kt-badge-success">{{
                                  'common.valid' | t
                                }}</span>
                              } @else {
                                <span class="kt-badge kt-badge-sm kt-badge-secondary">{{
                                  (a.revokedAt ? 'detail.revoked' : 'detail.expired') | t
                                }}</span>
                              }
                            </td>
                            <td class="text-end">
                              @if (a.active && session.can('authorization.grant')) {
                                <button
                                  type="button"
                                  class="kt-btn kt-btn-ghost kt-btn-sm"
                                  (click)="revoke(a.id)"
                                >
                                  {{ 'detail.revoke' | t }}
                                </button>
                              }
                            </td>
                          </tr>
                        } @empty {
                          <tr>
                            <td colspan="5" class="text-muted-foreground">
                              {{ 'detail.noAuthorizations' | t }}
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              }
            }
            @case ('walks') {
              <div class="kt-card">
                <div class="kt-card-table">
                  <table class="kt-table">
                    <thead>
                      <tr>
                        <th>{{ 'common.date' | t }}</th>
                        <th>{{ 'detail.duration' | t }}</th>
                        <th>{{ 'detail.walker' | t }}</th>
                        <th>{{ 'detail.relieved' | t }}</th>
                        <th>{{ 'common.status' | t }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (w of walks(); track w.id) {
                        <tr>
                          <td>{{ dateTime(w.startedAt) }}</td>
                          <td>
                            {{ w.durationMinutes }} min
                            @if (w.durationCheck !== 'OK') {
                              <span class="kt-badge kt-badge-sm kt-badge-warning">{{
                                'duration.' + w.durationCheck | t
                              }}</span>
                            }
                          </td>
                          <td>{{ w.walker.displayName }}</td>
                          <td>{{ relieved(w) }}</td>
                          <td>
                            <span class="kt-badge kt-badge-sm kt-badge-outline">{{
                              'walkStatus.' + w.status | t
                            }}</span>
                          </td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="5">
                            <cnp-empty
                              [title]="'detail.noWalks' | t"
                              [text]="'detail.noWalksHint' | t"
                            />
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            }
            @case ('history') {
              <div class="kt-card">
                <div class="kt-card-header min-h-12 flex-wrap gap-2">
                  <h2 class="kt-card-title text-sm">{{ 'detail.tabHistory' | t }}</h2>
                  @if (session.can('location.write')) {
                    <div class="flex gap-2">
                      <select
                        class="kt-select kt-select-sm w-32"
                        [(ngModel)]="moveTo"
                        name="mv"
                        [attr.aria-label]="'detail.newBox' | t"
                      >
                        <option value="" disabled>{{ 'detail.newBox' | t }}</option>
                        @for (l of boxes(); track l.id) {
                          <option [value]="l.id">{{ l.code }}</option>
                        }
                      </select>
                      <button
                        type="button"
                        class="kt-btn kt-btn-outline kt-btn-sm"
                        (click)="move()"
                        [disabled]="!moveTo"
                      >
                        <i class="ki-filled ki-home-2"></i>{{ 'detail.move' | t }}
                      </button>
                    </div>
                  }
                </div>
                <div class="kt-card-content flex flex-col gap-4 text-sm">
                  <div
                    class="flex flex-wrap gap-1"
                    role="group"
                    [attr.aria-label]="'common.filters' | t"
                  >
                    @for (f of visibleTimelineFilters(); track f.id) {
                      <button
                        type="button"
                        class="kt-btn kt-btn-sm"
                        [class]="timelineFilter() === f.id ? 'kt-btn-primary' : 'kt-btn-outline'"
                        [attr.aria-pressed]="timelineFilter() === f.id"
                        (click)="timelineFilter.set(f.id)"
                      >
                        <i class="ki-filled" [class]="f.icon"></i>{{ f.label | t }}
                        <span class="opacity-70">{{ timelineCounts()[f.id] }}</span>
                      </button>
                    }
                  </div>

                  @if (timelineDays().length) {
                    <ol class="relative ms-4 border-s-2 border-border">
                      @for (g of timelineDays(); track g.day) {
                        <li class="relative mb-3 ps-7">
                          <span
                            class="absolute -start-[7px] top-1 size-3 rounded-full border-2 border-border bg-background"
                            aria-hidden="true"
                          ></span>
                          <h3
                            class="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                          >
                            {{ g.day }}
                          </h3>
                        </li>
                        @for (e of g.entries; track e.key) {
                          <li class="relative mb-4 ps-7">
                            <span
                              class="absolute -start-[17px] top-0 size-8 rounded-full bg-background ring-4 ring-background"
                              aria-hidden="true"
                            >
                              <span
                                class="flex size-full items-center justify-center rounded-full"
                                [class]="e.node"
                                ><i class="ki-filled text-base" [class]="e.icon"></i
                              ></span>
                            </span>
                            <article
                              class="rounded-lg border bg-background/40 p-3"
                              [class]="e.closed ? 'border-border' : e.accent"
                            >
                              <div class="flex flex-wrap items-center gap-2">
                                <time
                                  class="text-xs font-medium text-muted-foreground tabular-nums"
                                  [attr.datetime]="e.at"
                                  >{{ time(e.at) }}</time
                                >
                                <span class="font-semibold">{{ e.title }}</span>
                                @if (e.severity) {
                                  <cnp-severity [severity]="e.severity" />
                                }
                                @if (e.status) {
                                  <span
                                    class="kt-badge kt-badge-sm ms-auto"
                                    [class]="
                                      e.closed
                                        ? 'kt-badge-secondary'
                                        : 'kt-badge-warning kt-badge-outline'
                                    "
                                    >{{ e.status }}</span
                                  >
                                }
                              </div>
                              @if (e.text) {
                                <p class="mt-1.5 whitespace-pre-line">{{ e.text }}</p>
                              }
                              @if (e.note; as n) {
                                <div
                                  class="mt-2 rounded-md border-s-2 border-emerald-500/60 bg-emerald-500/5 px-2.5 py-1.5"
                                >
                                  <div class="text-xs font-medium text-emerald-400">
                                    <i class="ki-filled ki-check-circle"></i>
                                    {{
                                      n.by
                                        ? ('detail.resolutionNoteBy' | t: { name: n.by })
                                        : ('alerts.resolveNote' | t)
                                    }}
                                  </div>
                                  <p class="mt-0.5 whitespace-pre-line">{{ n.text }}</p>
                                </div>
                              }
                              @if (e.details.length) {
                                <ul
                                  class="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground"
                                >
                                  @for (line of e.details; track $index) {
                                    <li>{{ line }}</li>
                                  }
                                </ul>
                              }
                            </article>
                          </li>
                        }
                      }
                    </ol>
                  } @else {
                    <cnp-empty [title]="'detail.timelineEmpty' | t" icon="ki-time" />
                  }
                  @if (history()?.hiddenCount) {
                    <p class="text-xs text-muted-foreground">
                      <i class="ki-filled ki-lock"></i>
                      {{ 'detail.timelineHidden' | t: { count: history()!.hiddenCount } }}
                    </p>
                  }
                </div>
              </div>
            }
          }
        </div>
      </div>
      <cnp-modal
        [open]="grantOpen()"
        [title]="'detail.grantTitle' | t"
        (closed)="grantOpen.set(false)"
      >
        <div class="flex flex-col gap-3">
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'common.person' | t }}
            <select class="kt-select" [(ngModel)]="grant.userId" name="gu">
              <option value="" disabled>{{ 'detail.choosePerson' | t }}</option>
              @for (u of grantCandidates(); track u.id) {
                <option [value]="u.id">{{ u.displayName }} ({{ u.username }})</option>
              }
            </select></label
          >
          @if (!grantCandidates().length) {
            <p class="text-xs text-muted-foreground">{{ 'detail.noMoreToAuthorize' | t }}</p>
          }
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'detail.expiryOptional' | t
            }}<input type="date" class="kt-input" [(ngModel)]="grant.expiresAt" name="ge"
          /></label>
          @if (d.isGpp) {
            <p class="text-xs text-amber-300">{{ 'detail.gppGrantHint' | t }}</p>
          }
        </div>
        <div footer class="flex w-full justify-end gap-2">
          <button type="button" class="kt-btn kt-btn-outline" (click)="grantOpen.set(false)">
            {{ 'common.cancel' | t }}</button
          ><button
            type="button"
            class="kt-btn kt-btn-primary"
            [disabled]="!grant.userId"
            (click)="doGrant()"
          >
            {{ 'detail.grant' | t }}
          </button>
        </div>
      </cnp-modal>
      <cnp-resolve-alert [alert]="resolving()" (closed)="resolving.set(null)" />
    } @else {
      <cnp-empty [title]="'detail.loading' | t" icon="ki-loading" />
    }
  `,
})
export class DogDetailComponent {
  readonly id = input.required<string>();
  /** Ficha mostrada en el drawer lateral (abierta desde el plano de zonas). */
  readonly drawer = input(false);
  /** Solo en modo drawer: la X cierra el panel en lugar de navegar. */
  readonly closed = output<void>();
  private readonly api = inject(Api);
  readonly session = inject(Session);
  readonly store = inject(CenterStore);
  readonly dialogs = inject(WalkDialogs);
  private readonly i18n = inject(I18n);
  readonly router = inject(Router);
  readonly dog = signal<DogDetailDto | null>(null);
  readonly walks = signal<WalkGroupDto[]>([]);
  readonly boxes = signal<LocationDto[]>([]);
  readonly people = signal<UserListItemDto[]>([]);
  readonly tab = signal<Tab>('summary');
  readonly grantOpen = signal(false);
  /** Alerta abierta en el modal «Alerta Resuelta». */
  readonly resolving = signal<AlertDto | null>(null);
  grant = { userId: '', expiresAt: '' };
  /** Personal activo del centro sin autorización vigente para este perro. */
  readonly grantCandidates = computed(() => {
    const authorized = new Set(
      (this.dog()?.authorizations ?? []).filter((a) => a.active).map((a) => a.user.id),
    );
    return this.people()
      .filter((u) => u.status === 'ACTIVE' && !authorized.has(u.id))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  });
  newRestriction = { kind: 'ROLE_REQUIRED', requiredRole: 'WALKER_CMS', note: '' };
  moveTo = '';

  readonly tabs = computed(() => [
    { id: 'summary' as Tab, label: 'detail.tabSummary' as TKey, icon: 'ki-document' },
    { id: 'handling' as Tab, label: 'detail.tabHandling' as TKey, icon: 'ki-shield-tick' },
    { id: 'walks' as Tab, label: 'detail.tabWalks' as TKey, icon: 'ki-route' },
    { id: 'feeding' as Tab, label: 'dogCare.tabFeeding' as TKey, icon: 'ki-coffee' },
    { id: 'care' as Tab, label: 'nav.vet' as TKey, icon: 'ki-pulse' },
    { id: 'history' as Tab, label: 'detail.tabHistory' as TKey, icon: 'ki-time' },
  ]);

  /** Historial de incidencias, alertas y avisos: se carga al abrir la pestaña «Historial». */
  readonly history = signal<DogHistoryDto | null>(null);
  readonly timelineFilter = signal<TimelineFilter>('all');
  private readonly timelineFilters: { id: TimelineFilter; label: TKey; icon: string }[] = [
    { id: 'all', label: 'filter.all', icon: 'ki-time' },
    { id: 'incident', label: 'care.tabIncidents', icon: 'ki-information-2' },
    { id: 'alert', label: 'detail.timelineAlerts', icon: 'ki-notification-on' },
    { id: 'vet', label: 'dash.kpiVet', icon: 'ki-pulse' },
    { id: 'move', label: 'detail.movements', icon: 'ki-home-2' },
  ];
  /** Los movimientos de box solo se ofrecen a quien puede verlos. */
  readonly visibleTimelineFilters = computed(() =>
    this.dog()?.movements
      ? this.timelineFilters
      : this.timelineFilters.filter((f) => f.id !== 'move'),
  );

  private readonly timelineAll = computed<TimelineEntry[]>(() => {
    const h = this.history();
    const movements = this.dog()?.movements ?? [];
    const t = (k: TKey, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const entries: TimelineEntry[] = [
      ...movements.map((m): TimelineEntry => {
        const details = [
          `${fmtDateTime(m.validFrom)} → ${m.validTo ? fmtDateTime(m.validTo) : t('detail.current')}`,
        ];
        if (m.changedBy) details.push(t('detail.timelineBy', { name: m.changedBy.displayName }));
        return {
          key: `m:${m.id}`,
          type: 'move',
          at: m.validFrom,
          ...TIMELINE_LOOK.move,
          title: `${m.locationCode} · ${m.locationName}`,
          severity: null,
          status: m.validTo ? null : t('detail.current'),
          closed: !!m.validTo,
          text: null,
          details,
          note: null,
        };
      }),
    ];
    if (!h) return entries.sort((a, b) => b.at.localeCompare(a.at));
    entries.push(
      ...h.incidents.map((i): TimelineEntry => {
        const status = t(`incidentStatus.${i.status}` as TKey);
        const details = [t('detail.timelineBy', { name: i.reportedBy.displayName })];
        if (i.walkGroupId) details.push(t('detail.timelineDuringWalk'));
        if (i.needsVet) details.push(t('detail.timelineNeedsVet'));
        if (i.assignedTo && !i.resolvedAt)
          details.push(t('detail.alertAssigned', { name: i.assignedTo.displayName }));
        if (i.resolvedAt) details.push(`${status} · ${fmtDateTime(i.resolvedAt)}`);
        return {
          key: `i:${i.id}`,
          type: 'incident',
          at: i.occurredAt,
          ...TIMELINE_LOOK.incident,
          title: `${t('alertKind.INCIDENT')} · ${this.i18n.tOr(`incidentType.${i.type}`, i.type)}`,
          severity: i.severity,
          status,
          closed: i.status === 'RESOLVED',
          text: i.description,
          details,
          note: null,
        };
      }),
      ...h.alerts.map((a): TimelineEntry => {
        const details: string[] = [];
        if (a.assignedTo && !a.resolvedAt)
          details.push(t('detail.alertAssigned', { name: a.assignedTo.displayName }));
        if (a.resolvedAt)
          details.push(
            [
              t(`alertState.${a.state}` as TKey),
              a.resolvedBy ? t('detail.resolvedBy', { name: a.resolvedBy.displayName }) : null,
              fmtDateTime(a.resolvedAt),
            ]
              .filter(Boolean)
              .join(' · '),
          );
        return {
          key: `a:${a.id}`,
          type: 'alert',
          at: a.createdAt,
          ...TIMELINE_LOOK.alert,
          title: `${t(`alertKind.${a.kind}` as TKey)} · ${this.alertTitle(a, this.dog()?.name ?? '')}`,
          severity: a.severity,
          status: t(`alertState.${a.state}` as TKey),
          closed: a.state === 'RESOLVED',
          text: a.description,
          details,
          note: a.resolutionNote
            ? { by: a.resolvedBy?.displayName ?? null, text: a.resolutionNote }
            : null,
        };
      }),
      ...h.vetNotices.map((v): TimelineEntry => {
        const status = t(`vetStatus.${v.status}` as TKey);
        const details = [t('detail.timelineBy', { name: v.requestedBy.displayName })];
        if (v.fulfilledAt)
          details.push(
            [status, v.fulfilledBy?.displayName, fmtDateTime(v.fulfilledAt)]
              .filter(Boolean)
              .join(' · '),
          );
        return {
          key: `v:${v.id}`,
          type: 'vet',
          at: v.requestedAt,
          ...TIMELINE_LOOK.vet,
          title: t('entity.VetNotice'),
          severity: null,
          status,
          closed: v.status === 'COMPLETED' || v.status === 'CANCELLED',
          text: v.note,
          details,
          note: null,
        };
      }),
    );
    return entries.sort((a, b) => b.at.localeCompare(a.at));
  });

  readonly timeline = computed(() => {
    const f = this.timelineFilter();
    const all = this.timelineAll();
    return f === 'all' ? all : all.filter((e) => e.type === f);
  });

  readonly timelineCounts = computed(() => {
    const all = this.timelineAll();
    const c: Record<TimelineFilter, number> = {
      all: all.length,
      incident: 0,
      alert: 0,
      vet: 0,
      move: 0,
    };
    for (const e of all) c[e.type]++;
    return c;
  });

  /** Entradas filtradas agrupadas por día (hora de Madrid), del más reciente al más antiguo. */
  readonly timelineDays = computed(() => {
    const groups: { day: string; entries: TimelineEntry[] }[] = [];
    for (const e of this.timeline()) {
      const day = fmtDate(e.at);
      const last = groups[groups.length - 1];
      if (last?.day === day) last.entries.push(e);
      else groups.push({ day, entries: [e] });
    }
    return groups;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      this.store.revision();
      this.dialogs.changed();
      void this.load(id);
    });
    effect(() => {
      const id = this.id();
      if (this.tab() !== 'history') return;
      this.store.revision();
      this.dialogs.changed();
      void this.loadHistory(id);
    });
  }

  private async loadHistory(id: string): Promise<void> {
    try {
      const h = await this.api.get<DogHistoryDto>(`/dogs/${id}/history`);
      if (id === this.id()) this.history.set(h);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  private async load(id: string): Promise<void> {
    try {
      const [d, w] = await Promise.all([
        this.api.get<DogDetailDto>(`/dogs/${id}`),
        this.api.get<WalkGroupDto[]>(`/dogs/${id}/walks`),
      ]);
      this.dog.set(d);
      this.walks.set(w);
      const c = this.session.centerId();
      if (c && this.session.can('location.write') && !this.boxes().length)
        this.boxes.set(
          (await this.api.get<LocationDto[]>(`/centers/${c}/locations`)).filter(
            (l) => l.type === 'BOX',
          ),
        );
      if (c && this.session.can('authorization.grant') && !this.people().length)
        this.people.set(await this.api.get<UserListItemDto[]>(`/centers/${c}/users`));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  /** Pulsar otro perro en el plano abre su ficha; un edificio, su vista de interior. */
  onPick(p: ScenePick | null): void {
    if (p?.kind === 'dog') {
      // La X de la nueva ficha vuelve a la página desde la que se abrió la primera.
      if (p.id !== this.id())
        void this.router.navigate(['/perros', p.id], {
          state: fichaState(returnUrl('/perros')),
        });
      return;
    }
    const route = interiorRoute(p);
    if (route) void this.router.navigate([route]);
  }

  /** X de la ficha: vuelve a la página de origen (la vista general, el listado…). */
  close(): void {
    if (this.drawer()) this.closed.emit();
    else void this.router.navigateByUrl(returnUrl('/perros'));
  }

  start(d: DogDetailDto): void {
    this.dialogs.openStart([
      { id: d.id, name: d.name, boxCode: d.boxCode, photoUrl: d.photoUrl, isGpp: d.isGpp },
    ]);
  }

  openGrant(): void {
    this.grant = { userId: '', expiresAt: '' };
    this.grantOpen.set(true);
  }

  async doGrant(): Promise<void> {
    try {
      await this.api.post(`/dogs/${this.id()}/authorizations`, {
        userId: this.grant.userId,
        ...(this.grant.expiresAt
          ? { expiresAt: new Date(this.grant.expiresAt).toISOString() }
          : {}),
      });
      toast(this.i18n.t('detail.grantedToast'), 'success');
      this.grantOpen.set(false);
      await this.load(this.id());
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  async revoke(id: string): Promise<void> {
    const reason = prompt(this.i18n.t('detail.revokeReason'));
    if (!reason || reason.trim().length < 3) return;
    await this.api
      .post(`/authorizations/${id}/revoke`, { reason })
      .catch((e: Error) => toast(this.i18n.error(e), 'error'));
    await this.load(this.id());
  }

  async addRestriction(): Promise<void> {
    const r = this.newRestriction;
    try {
      await this.api.post(`/dogs/${this.id()}/restrictions`, {
        kind: r.kind,
        ...(r.kind === 'ROLE_REQUIRED' ? { requiredRole: r.requiredRole } : {}),
        ...(r.note ? { note: r.note } : {}),
      });
      toast(this.i18n.t('detail.restrictionAdded'), 'success');
      await this.load(this.id());
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  async revokeRestriction(id: string): Promise<void> {
    await this.api
      .post(`/restrictions/${id}/revoke`)
      .catch((e: Error) => toast(this.i18n.error(e), 'error'));
    await this.load(this.id());
  }

  async move(): Promise<void> {
    try {
      await this.api.post(`/dogs/${this.id()}/movements`, {
        locationId: this.moveTo,
        reason: this.i18n.t('detail.moveReason'),
      });
      toast(this.i18n.t('detail.boxUpdated'), 'success');
      await this.load(this.id());
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  age(birth: string | null): string {
    if (!birth) return '—';
    const y = Math.floor((Date.now() - new Date(birth).getTime()) / (365.25 * 86_400_000));
    return this.i18n.t('detail.years', { count: y });
  }
  /** Rojo si hay alguna alerta alta/crítica (lo que dispara «Necesita atención»); ámbar si solo hay avisos menores. */
  urgent(d: DogDetailDto): boolean {
    return (
      d.sceneState === 'NEEDS_ATTENTION' ||
      d.openAlerts.some((a) => a.severity === 'CRITICAL' || a.severity === 'HIGH')
    );
  }

  /** Título legible dentro de la ficha: sin repetir box ni nombre del perro, y con el tipo de incidencia traducido. */
  alertTitle(a: AlertDto, dogName: string): string {
    const parts = a.title.split(' · ');
    const last = parts[parts.length - 1] ?? a.title;
    if (a.kind === 'DAYS_WITHOUT_WALK') return last;
    if (a.kind === 'INCIDENT') return this.i18n.tOr(`incidentType.${last}`, last);
    return parts.filter((p) => p !== dogName).join(' · ') || a.title;
  }

  canResolve(a: AlertDto): boolean {
    return this.session.can('alert.manage') || a.assignedTo?.id === this.session.me()?.user?.id;
  }

  relieved(w: WalkGroupDto): string {
    const d = w.dogs.find((x) => x.dogId === this.id());
    return d?.relieved ? this.i18n.t(`relieved.${d.relieved}`) : '—';
  }
  date = fmtDate;
  ago = fmtAgo;
  dateTime = fmtDateTime;
  time = fmtTime;
}
