import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { SceneFilter, ScenePick } from '@kanimasave/scene';
import { CenterStore } from '../../core/center-store.service';
import { TPipe, type TKey } from '../../core/i18n/i18n.service';
import { Session } from '../../core/session.service';
import { fmtAgo, minutesSince } from '../../shared/format';
import { SceneCanvasComponent } from '../../shared/scene/scene-canvas.component';
import { DogDrawerComponent } from '../dogs/dog-drawer.component';
import { interiorRoute } from '../../shared/scene/interior-route';
import { SelectionCardComponent } from '../../shared/scene/selection-card.component';
import { AvatarComponent, SeverityBadgeComponent } from '../../shared/ui/ui';
import { WalkDialogs } from '../../shared/walks/walk-dialogs.component';
import { GuidedTour } from '../../core/tour/guided-tour.service';

/** Dashboard general (§7.3.1): KPIs, recinto 3D integrado, actividad en directo y filtros. */
@Component({
  selector: 'cnp-dashboard',
  imports: [
    SceneCanvasComponent,
    SelectionCardComponent,
    DogDrawerComponent,
    AvatarComponent,
    SeverityBadgeComponent,
    RouterLink,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = store.summary();
    @if (tour.shouldInvite()) {
      <div
        class="kt-card mb-3 flex flex-row flex-wrap items-center gap-3 border-primary/40 bg-primary/5 p-3 no-print"
        role="region"
        [attr.aria-label]="'help.inviteTitle' | t"
        data-testid="tour-invite"
      >
        <span
          class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary"
          ><i class="ki-filled ki-rocket text-xl"></i
        ></span>
        <div class="min-w-0 grow">
          <div class="text-sm font-semibold">{{ 'help.inviteTitle' | t }}</div>
          <div class="text-xs text-muted-foreground">{{ 'help.inviteText' | t }}</div>
        </div>
        <button type="button" class="kt-btn kt-btn-ghost kt-btn-sm" (click)="tour.dismissInvite()">
          {{ 'help.inviteLater' | t }}
        </button>
        <button type="button" class="kt-btn kt-btn-primary kt-btn-sm" (click)="startTour()">
          <i class="ki-filled ki-rocket"></i>{{ 'help.startTour' | t }}
        </button>
      </div>
    }
    <div class="mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-tour="dash-kpis">
      <div class="kt-card p-3">
        <div class="text-xs text-muted-foreground">{{ 'dash.kpiPresent' | t }}</div>
        <div class="text-2xl font-bold">{{ s?.dogsPresent ?? '—' }}</div>
      </div>
      <div class="kt-card p-3">
        <div class="text-xs text-muted-foreground">{{ 'dash.kpiWalkedToday' | t }}</div>
        <div class="text-2xl font-bold text-emerald-400">{{ s?.dogsWalkedToday ?? '—' }}</div>
      </div>
      <div class="kt-card p-3">
        <div class="text-xs text-muted-foreground">{{ 'dash.kpiOnWalk' | t }}</div>
        <div class="text-2xl font-bold text-cyan-300">{{ s?.dogsOnWalk ?? '—' }}</div>
      </div>
      <div class="kt-card p-3">
        <div class="text-xs text-muted-foreground">{{ 'dash.kpiOverdue' | t }}</div>
        <div class="text-2xl font-bold text-violet-300">{{ s?.dogsOverdue ?? '—' }}</div>
      </div>
      <div class="kt-card p-3">
        <div class="text-xs text-muted-foreground">{{ 'dash.kpiVet' | t }}</div>
        <div class="text-2xl font-bold text-amber-300">{{ s?.pendingVetNotices ?? '—' }}</div>
      </div>
      <div class="kt-card p-3">
        <div class="text-xs text-muted-foreground">{{ 'dash.kpiAvg' | t }}</div>
        <div class="text-2xl font-bold">
          {{ s?.avgWalkMinutesToday ?? '—' }}<span class="text-sm font-normal"> min</span>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_360px]">
      <section
        class="cnp-scene-frame h-[62vh] min-h-[420px]"
        [attr.aria-label]="'dash.scene' | t"
        data-tour="dash-scene"
      >
        <cnp-scene-canvas
          [snapshot]="store.scene()"
          mode="overview"
          [filter]="filter()"
          [focus]="focus()"
          (picked)="onPick($event)"
        />
        @if (pick()) {
          <div
            class="absolute left-3 top-3 z-20 w-[min(340px,calc(100%-24px))] rounded-xl border border-border bg-card/95 p-4 shadow-xl backdrop-blur"
          >
            <cnp-selection-card
              [pick]="pick()"
              [snapshot]="store.scene()"
              (closed)="pick.set(null)"
              (selectDog)="selectDog($event)"
            />
          </div>
        }
      </section>

      <aside
        class="kt-card flex flex-col overflow-hidden xl:h-[62vh] xl:min-h-[420px]"
        [attr.aria-label]="'dash.live' | t"
        data-tour="dash-live"
      >
        <div class="kt-card-header min-h-12">
          <h2 class="kt-card-title flex items-center gap-2">
            <span class="cnp-legend-dot bg-emerald-400 animate-pulse"></span>{{ 'dash.live' | t }}
          </h2>
          <a routerLink="/alertas" class="kt-btn kt-btn-ghost kt-btn-sm">{{
            'common.seeAll' | t
          }}</a>
        </div>
        <div class="kt-card-content flex flex-col gap-2 overflow-y-auto p-3">
          @for (a of topAlerts(); track a.id) {
            <button
              type="button"
              class="cnp-list-item text-start hover:border-primary"
              (click)="focusAlert(a)"
              [class.border-red-500/60]="a.severity === 'CRITICAL' || a.severity === 'HIGH'"
              [class.bg-red-500/10]="a.severity === 'CRITICAL' || a.severity === 'HIGH'"
            >
              <i
                class="ki-filled text-xl"
                [class]="
                  a.severity === 'CRITICAL' || a.severity === 'HIGH'
                    ? 'ki-information-2 text-red-400'
                    : 'ki-time text-amber-300'
                "
              ></i>
              <div class="min-w-0 grow">
                <div class="truncate text-sm font-semibold">{{ a.title }}</div>
                <div class="truncate text-xs text-muted-foreground">
                  {{ a.description ?? '' }} {{ ago(a.createdAt) }}
                </div>
              </div>
              <cnp-severity [severity]="a.severity" />
            </button>
          } @empty {
            <p class="text-sm text-muted-foreground">{{ 'dash.noAlerts' | t }}</p>
          }

          <h3 class="cnp-section-title mt-3">
            <i class="ki-filled ki-route text-emerald-400"></i
            >{{ 'dash.activeWalks' | t: { count: store.activeWalks().length } }}
          </h3>
          @for (w of store.activeWalks(); track w.id) {
            <button
              type="button"
              class="cnp-list-item text-start hover:border-primary"
              (click)="pick.set({ kind: 'walker', id: w.walker.id, walkId: w.id })"
            >
              <cnp-avatar [src]="w.dogs[0]?.photoUrl" [alt]="w.dogs[0]?.name ?? ''" [size]="40" />
              <div class="min-w-0 grow">
                <div class="truncate text-sm font-semibold">{{ names(w) }}</div>
                <div class="text-xs text-muted-foreground">
                  <i class="ki-filled ki-time"></i> {{ mins(w.startedAt) }} min ·
                  {{ w.walker.displayName }}
                </div>
                <div class="cnp-progress mt-1">
                  <span
                    [style.width.%]="progress(w.startedAt)"
                    [class]="mins(w.startedAt) > 60 ? 'bg-amber-400' : 'bg-emerald-400'"
                  ></span>
                </div>
              </div>
              <span
                class="kt-badge kt-badge-sm"
                [class]="mins(w.startedAt) > 60 ? 'kt-badge-warning' : 'kt-badge-success'"
                >{{ (mins(w.startedAt) > 60 ? 'duration.LONG' : 'sceneState.ON_WALK') | t }}</span
              >
            </button>
          } @empty {
            <p class="text-sm text-muted-foreground">{{ 'dash.noWalks' | t }}</p>
          }
        </div>
      </aside>
    </div>

    <div
      class="cnp-filter-bar mt-3"
      role="toolbar"
      [attr.aria-label]="'dash.filtersLabel' | t"
      data-tour="dash-filters"
    >
      <span class="flex items-center gap-1.5 text-sm font-medium"
        ><i class="ki-filled ki-filter"></i>{{ 'common.filters' | t }}</span
      >
      @for (f of filters(); track f.value) {
        <button
          type="button"
          class="cnp-pill"
          [attr.aria-pressed]="filter() === f.value"
          (click)="filter.set(f.value)"
        >
          <i class="ki-filled" [class]="f.icon"></i>{{ f.label | t }} ({{ f.count }})
        </button>
      }
      <span class="mx-2 hidden h-5 w-px bg-border md:block"></span>
      <span class="text-sm font-medium">{{ 'common.legend' | t }}</span>
      <span class="flex items-center gap-1 text-xs"
        ><span class="cnp-legend-dot bg-emerald-400"></span>{{ 'sceneState.ON_WALK' | t }}</span
      >
      <span class="flex items-center gap-1 text-xs"
        ><span class="cnp-legend-dot bg-cyan-400"></span>{{ 'sceneState.IN_BOX' | t }}</span
      >
      <span class="flex items-center gap-1 text-xs"
        ><span class="cnp-legend-dot bg-amber-400"></span>{{ 'legend.pending' | t }}</span
      >
      <span class="flex items-center gap-1 text-xs"
        ><span class="cnp-legend-dot bg-yellow-300"></span
        >{{ 'alertKind.DAYS_WITHOUT_WALK' | t }}</span
      >
      <span class="flex items-center gap-1 text-xs"
        ><span class="cnp-legend-dot bg-red-500"></span>{{ 'legend.urgent' | t }}</span
      >
      @if (session.can('walk.write')) {
        <a routerLink="/lista-diaria" class="kt-btn kt-btn-primary kt-btn-sm ms-auto"
          ><i class="ki-filled ki-route"></i>{{ 'walk.start' | t }}</a
        >
      }
    </div>

    <cnp-dog-drawer [dogId]="drawerDog()" (closed)="drawerDog.set(null)" />
  `,
})
export class DashboardComponent {
  readonly store = inject(CenterStore);
  readonly session = inject(Session);
  readonly dialogs = inject(WalkDialogs);
  readonly tour = inject(GuidedTour);
  readonly filter = signal<SceneFilter>('ALL');
  readonly pick = signal<ScenePick | null>(null);
  private readonly router = inject(Router);
  readonly focus = signal<{ kind: 'dog' | 'location'; id: string } | null>(null);
  private readonly canvas = viewChild(SceneCanvasComponent);
  /** Perro cuya ficha está abierta en el drawer lateral (pulsado en el plano 2D). */
  readonly drawerDog = signal<string | null>(null);

  readonly topAlerts = computed(() => this.store.alerts().slice(0, 6));
  readonly filters = computed(() => {
    const dogs = this.store.scene()?.dogs ?? [];
    return [
      {
        value: 'ALL' as const,
        label: 'filter.all' as TKey,
        icon: 'ki-abstract-26',
        count: dogs.length,
      },
      {
        value: 'ON_WALK' as const,
        label: 'sceneState.ON_WALK' as TKey,
        icon: 'ki-route',
        count: dogs.filter((d) => d.sceneState === 'ON_WALK').length,
      },
      {
        value: 'IN_BOX' as const,
        label: 'sceneState.IN_BOX' as TKey,
        icon: 'ki-home-2',
        count: dogs.filter((d) => d.sceneState === 'IN_BOX').length,
      },
      {
        value: 'ATTENTION' as const,
        label: 'filter.attention' as TKey,
        icon: 'ki-information-2',
        count: dogs.filter(
          (d) =>
            d.sceneState === 'NEEDS_ATTENTION' || d.sceneState === 'VET_PENDING' || d.walkOverdue,
        ).length,
      },
    ];
  });

  /**
   * Pulsar el veterinario o el comedor abre su vista de interior. En el plano 2D, pulsar un perro
   * abre su ficha en el drawer lateral; el resto (y la escena 3D) muestra la tarjeta rápida.
   */
  onPick(p: ScenePick | null): void {
    if (p?.kind === 'dog' && this.canvas()?.use2d()) {
      this.pick.set(null);
      this.drawerDog.set(p.id);
      return;
    }
    const route = interiorRoute(p);
    if (route) void this.router.navigate([route]);
    else this.pick.set(p);
  }

  startTour(): void {
    void this.tour.start();
  }

  selectDog(id: string): void {
    this.pick.set({ kind: 'dog', id });
    this.focus.set({ kind: 'dog', id });
  }

  focusAlert(a: { dogId: string | null; sceneKey: string | null }): void {
    if (a.dogId) this.selectDog(a.dogId);
    else if (a.sceneKey) this.focus.set({ kind: 'location', id: a.sceneKey });
  }

  names(w: { dogs: { name: string }[] }): string {
    return w.dogs.map((d) => d.name).join(', ');
  }
  progress(iso: string): number {
    const target = this.store.center()?.settings.targetWalkMinutes ?? 30;
    return Math.min(100, Math.round((minutesSince(iso) / target) * 100));
  }
  mins = minutesSince;
  ago = fmtAgo;
}
