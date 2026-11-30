import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { ScenePick } from '@kanimasave/scene';
import type { WalkGroupDto } from '@kanimasave/shared';
import { CenterStore } from '../../core/center-store.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { Session } from '../../core/session.service';
import { fmtTime, minutesSince } from '../../shared/format';
import { SceneCanvasComponent } from '../../shared/scene/scene-canvas.component';
import { SelectionCardComponent } from '../../shared/scene/selection-card.component';
import { AvatarComponent, EmptyStateComponent } from '../../shared/ui/ui';
import { WalkDialogs } from '../../shared/walks/walk-dialogs.component';

/** Paseos en directo (§7.3.2): activos, duración, paseador, perros, cierre y corrección autorizada. */
@Component({
  selector: 'cnp-live-walks',
  imports: [
    SceneCanvasComponent,
    SelectionCardComponent,
    AvatarComponent,
    EmptyStateComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_400px]">
      <section
        class="cnp-scene-frame h-[calc(100vh-150px)] min-h-[460px]"
        [attr.aria-label]="'live.region' | t"
      >
        <div
          class="absolute left-3 top-3 z-20 rounded-xl border border-border bg-card/90 px-4 py-2 backdrop-blur"
        >
          <div class="flex items-center gap-2 font-semibold">
            <span class="cnp-legend-dot bg-emerald-400 animate-pulse"></span
            >{{ 'nav.liveWalks' | t }}
          </div>
          <div class="text-xs text-muted-foreground">{{ 'live.note' | t }}</div>
        </div>
        <cnp-scene-canvas
          [snapshot]="store.scene()"
          mode="walks"
          filter="ON_WALK"
          [focus]="focus()"
          (picked)="pick.set($event)"
        />
        @if (pick()) {
          <div
            class="absolute bottom-12 left-3 z-20 w-[min(340px,calc(100%-24px))] rounded-xl border border-border bg-card/95 p-4 shadow-xl"
          >
            <cnp-selection-card
              [pick]="pick()"
              [snapshot]="store.scene()"
              (closed)="pick.set(null)"
            />
          </div>
        }
      </section>
      <aside
        class="kt-card flex flex-col overflow-hidden xl:h-[calc(100vh-150px)]"
        data-tour="live-list"
      >
        <div class="kt-card-header">
          <h1 class="kt-card-title flex items-center gap-2">
            <span class="cnp-legend-dot bg-emerald-400"></span
            >{{ 'live.inProgress' | t: { count: walks().length } }}
          </h1>
        </div>
        <div class="kt-card-content flex flex-col gap-2 overflow-y-auto p-3">
          @for (w of walks(); track w.id) {
            <article
              class="rounded-xl border p-3"
              [class]="
                mins(w.startedAt) > longLimit()
                  ? 'border-amber-500/50 bg-amber-500/5'
                  : 'border-border bg-background/40'
              "
            >
              <button
                type="button"
                class="flex w-full items-center gap-3 text-start"
                (click)="select(w)"
              >
                <div class="flex -space-x-3">
                  @for (d of w.dogs; track d.dogId) {
                    <cnp-avatar [src]="d.photoUrl" [alt]="d.name" [size]="44" />
                  }
                </div>
                <div class="min-w-0 grow">
                  <div class="flex items-center gap-2">
                    <span class="truncate font-semibold">{{ names(w) }}</span>
                    @if (mins(w.startedAt) > longLimit()) {
                      <span class="kt-badge kt-badge-sm kt-badge-warning"
                        ><i class="ki-filled ki-time"></i>{{ 'duration.LONG' | t }}</span
                      >
                    }
                  </div>
                  <div class="text-xs text-muted-foreground">
                    <i class="ki-filled ki-time"></i>
                    {{ 'live.minsSince' | t: { mins: mins(w.startedAt), time: time(w.startedAt) } }}
                  </div>
                </div>
                <div class="text-end text-xs">
                  <cnp-avatar
                    [src]="w.walker.photoUrl"
                    [alt]="w.walker.displayName"
                    [size]="26"
                    kind="person"
                  />
                  <div class="max-w-[90px] truncate">{{ w.walker.displayName }}</div>
                </div>
              </button>
              <div class="mt-2 flex items-center gap-2">
                <div class="cnp-progress">
                  <span
                    [style.width.%]="pct(w)"
                    [class]="mins(w.startedAt) > longLimit() ? 'bg-amber-400' : 'bg-emerald-400'"
                  ></span>
                </div>
                <span class="w-10 text-end text-xs">{{ pct(w) }}%</span>
              </div>
              <div class="mt-2 flex flex-wrap justify-end gap-1.5">
                <button
                  type="button"
                  class="kt-btn kt-btn-ghost kt-btn-sm"
                  (click)="dialogs.openIncident({ walk: w })"
                >
                  <i class="ki-filled ki-information-2"></i>{{ 'walk.incident' | t }}
                </button>
                @if (session.can('walk.correct')) {
                  <button
                    type="button"
                    class="kt-btn kt-btn-ghost kt-btn-sm"
                    (click)="dialogs.openCorrect(w)"
                  >
                    <i class="ki-filled ki-pencil"></i>{{ 'live.correct' | t }}
                  </button>
                }
                <button
                  type="button"
                  class="kt-btn kt-btn-primary kt-btn-sm"
                  [disabled]="!canFinish(w)"
                  (click)="dialogs.openComplete(w)"
                >
                  <i class="ki-filled ki-check"></i>{{ 'walk.finish' | t }}
                </button>
              </div>
            </article>
          } @empty {
            <cnp-empty [title]="'dash.noWalks' | t" [text]="'live.emptyHint' | t" icon="ki-route" />
          }
        </div>
      </aside>
    </div>
  `,
})
export class LiveWalksComponent {
  readonly store = inject(CenterStore);
  readonly session = inject(Session);
  readonly dialogs = inject(WalkDialogs);
  readonly pick = signal<ScenePick | null>(null);
  readonly focus = signal<{ kind: 'dog' | 'location'; id: string } | null>(null);
  readonly walks = computed(() =>
    [...this.store.activeWalks()].sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
  );
  readonly longLimit = computed(() => this.store.center()?.settings.longWalkMinutes ?? 60);
  private readonly target = computed(() => this.store.center()?.settings.targetWalkMinutes ?? 30);

  select(w: WalkGroupDto): void {
    this.pick.set({ kind: 'walker', id: w.walker.id, walkId: w.id });
    const first = w.dogs[0];
    if (first) this.focus.set({ kind: 'dog', id: first.dogId });
  }
  canFinish(w: WalkGroupDto): boolean {
    return w.walker.id === this.session.me()?.user.id
      ? this.session.can('walk.write')
      : this.session.can('walk.correct');
  }
  pct(w: WalkGroupDto): number {
    return Math.min(100, Math.round((minutesSince(w.startedAt) / this.target()) * 100));
  }
  names(w: WalkGroupDto): string {
    return w.dogs.map((d) => d.name).join(', ');
  }
  mins = minutesSince;
  time = fmtTime;
}
