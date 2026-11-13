import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { ScenePick } from '@kanimasave/scene';
import type { SceneSnapshotDto, WalkGroupDto } from '@kanimasave/shared';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Session } from '../../core/session.service';
import { fmtAgo, fmtTime, minutesSince } from '../format';
import { AvatarComponent, SeverityBadgeComponent, StateBadgeComponent } from '../ui/ui';
import { WalkDialogs } from '../walks/walk-dialogs.component';

/** Tarjeta rápida al seleccionar en 3D/2D: foto REAL, nombre, box, estado, paseador y alertas autorizadas. */
@Component({
  selector: 'cnp-selection-card',
  imports: [AvatarComponent, StateBadgeComponent, SeverityBadgeComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (pick()?.kind) {
      @case ('dog') {
        @if (dog(); as d) {
          <div class="flex items-start gap-3" data-testid="dog-quick-card">
            <cnp-avatar
              [src]="d.photoUrl"
              [alt]="'common.photoOf' | t: { name: d.name }"
              [size]="72"
            />
            <div class="min-w-0 grow">
              <div class="text-lg font-semibold leading-tight">{{ d.name }}</div>
              <div class="text-sm text-muted-foreground">
                {{ 'common.boxN' | t: { code: d.boxCode ?? '—' } }}
              </div>
              <div class="mt-1.5 flex flex-wrap gap-1.5">
                <cnp-state-badge [state]="d.sceneState" />
                @if (d.isGpp) {
                  <span class="kt-badge kt-badge-sm kt-badge-warning"
                    ><i class="ki-filled ki-shield-cross"></i>{{ 'common.gpp' | t }}</span
                  >
                }
              </div>
            </div>
            <button
              type="button"
              class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-sm"
              (click)="closed.emit()"
              [attr.aria-label]="'common.close' | t"
            >
              <i class="ki-filled ki-cross"></i>
            </button>
          </div>
          @if (dogWalk(); as w) {
            <div class="cnp-list-item mt-3">
              <cnp-avatar
                [src]="w.walker.photoUrl"
                [alt]="w.walker.displayName"
                [size]="32"
                kind="person"
              />
              <div class="text-sm">
                <div class="font-medium">{{ w.walker.displayName }}</div>
                <div class="text-xs text-muted-foreground">
                  {{ 'card.since' | t: { time: time(w.startedAt), mins: mins(w.startedAt) } }}
                </div>
              </div>
            </div>
          }
          @for (a of dogAlerts(); track a.id) {
            <div class="mt-2 flex items-center gap-2 text-sm">
              <cnp-severity [severity]="a.severity" /> <span class="truncate">{{ a.title }}</span>
            </div>
          }
          <div class="mt-4 grid grid-cols-2 gap-2">
            <a
              class="kt-btn kt-btn-primary justify-center"
              [routerLink]="['/perros', d.id]"
              [state]="{ from: router.url }"
              ><i class="ki-filled ki-exit-right-corner"></i>{{ 'card.openProfile' | t }}</a
            >
            @if (dogWalk(); as w) {
              <button
                type="button"
                class="kt-btn kt-btn-outline justify-center"
                (click)="dialogs.openComplete(w)"
                [disabled]="!canFinish(w)"
              >
                {{ 'walk.finish' | t }}
              </button>
            } @else if (session.can('walk.write') && d.sceneState !== 'UNAVAILABLE') {
              <button
                type="button"
                class="kt-btn kt-btn-outline justify-center"
                (click)="
                  dialogs.openStart([
                    {
                      id: d.id,
                      name: d.name,
                      boxCode: d.boxCode,
                      photoUrl: d.photoUrl,
                      isGpp: d.isGpp,
                    },
                  ])
                "
              >
                <i class="ki-filled ki-route"></i>{{ 'walk.start' | t }}
              </button>
            }
          </div>
        }
      }
      @case ('walker') {
        @if (walk(); as w) {
          <div class="flex items-start gap-3">
            <cnp-avatar
              [src]="w.walker.photoUrl"
              [alt]="'common.photoOf' | t: { name: w.walker.displayName }"
              [size]="64"
              kind="person"
            />
            <div class="grow">
              <div class="text-lg font-semibold">{{ w.walker.displayName }}</div>
              <div class="text-sm text-muted-foreground">
                {{ 'card.walkSince' | t: { time: time(w.startedAt), mins: mins(w.startedAt) } }}
              </div>
              <span class="kt-badge kt-badge-sm kt-badge-success mt-1"
                ><i class="ki-filled ki-route"></i>{{ 'card.activeWalk' | t }}</span
              >
            </div>
            <button
              type="button"
              class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-sm"
              (click)="closed.emit()"
              [attr.aria-label]="'common.close' | t"
            >
              <i class="ki-filled ki-cross"></i>
            </button>
          </div>
          <div class="mt-3 flex flex-col gap-2">
            @for (d of w.dogs; track d.dogId) {
              <a
                class="cnp-list-item hover:border-primary"
                [routerLink]="['/perros', d.dogId]"
                [state]="{ from: router.url }"
              >
                <cnp-avatar [src]="d.photoUrl" [alt]="d.name" [size]="32" /><span class="text-sm"
                  >{{ d.boxCode }} · {{ d.name }}</span
                >
              </a>
            }
          </div>
          <div class="mt-4 grid grid-cols-2 gap-2">
            @if (session.can('walk.read.all')) {
              <a
                class="kt-btn kt-btn-outline justify-center"
                [routerLink]="['/personas', w.walker.id]"
                >{{ 'card.profile' | t }}</a
              >
            }
            <button
              type="button"
              class="kt-btn kt-btn-primary justify-center"
              (click)="dialogs.openComplete(w)"
              [disabled]="!canFinish(w)"
            >
              {{ 'common.finish' | t }}
            </button>
          </div>
        } @else {
          <p class="text-sm text-muted-foreground">{{ 'walk.notVisible' | t }}</p>
        }
      }
      @case ('location') {
        <div class="flex items-start justify-between">
          <div>
            <div class="text-lg font-semibold">
              <i class="ki-filled ki-home-2 text-primary"></i>
              {{ 'common.boxN' | t: { code: boxCode() ?? '(demo)' } }}
            </div>
            <div class="text-sm text-muted-foreground">
              {{ 'common.dogsCount' | t: { count: boxDogs().length } }}
            </div>
          </div>
          <button
            type="button"
            class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-sm"
            (click)="closed.emit()"
            [attr.aria-label]="'common.close' | t"
          >
            <i class="ki-filled ki-cross"></i>
          </button>
        </div>
        @if (!boxCode()) {
          <p class="mt-2 text-xs text-muted-foreground">{{ 'card.demoBox' | t }}</p>
        }
        <div class="mt-3 flex flex-col gap-2">
          @for (d of boxDogs(); track d.id) {
            <button
              type="button"
              class="cnp-list-item text-start hover:border-primary"
              (click)="selectDog.emit(d.id)"
            >
              <cnp-avatar [src]="d.photoUrl" [alt]="d.name" [size]="36" />
              <span class="grow text-sm font-medium">{{ d.name }}</span>
              <cnp-state-badge [state]="d.sceneState" />
            </button>
          }
        </div>
        @for (a of boxAlerts(); track a.id) {
          <div class="mt-2 flex items-center gap-2 text-sm">
            <cnp-severity [severity]="a.severity" /> {{ a.title }} · {{ ago(a.createdAt) }}
          </div>
        }
      }
      @case ('building') {
        <div class="flex items-start justify-between">
          <div class="text-lg font-semibold">{{ buildingName() }}</div>
          <button
            type="button"
            class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-sm"
            (click)="closed.emit()"
            [attr.aria-label]="'common.close' | t"
          >
            <i class="ki-filled ki-cross"></i>
          </button>
        </div>
        @for (a of buildingAlerts(); track a.id) {
          <div class="mt-2 flex items-center gap-2 text-sm">
            <cnp-severity [severity]="a.severity" /> {{ a.title }}
          </div>
        } @empty {
          <p class="mt-2 text-sm text-muted-foreground">{{ 'card.noZoneAlerts' | t }}</p>
        }
        @if (isVet()) {
          <a routerLink="/veterinaria" class="kt-btn kt-btn-primary mt-3 w-full justify-center">{{
            'card.seeVet' | t
          }}</a>
        } @else if (isDining()) {
          <a routerLink="/comedor" class="kt-btn kt-btn-primary mt-3 w-full justify-center">{{
            'card.seeDining' | t
          }}</a>
        }
      }
    }
  `,
})
export class SelectionCardComponent {
  readonly pick = input<ScenePick | null>(null);
  readonly snapshot = input<SceneSnapshotDto | null>(null);
  readonly closed = output<void>();
  readonly selectDog = output<string>();
  readonly dialogs = inject(WalkDialogs);
  readonly session = inject(Session);
  readonly router = inject(Router);
  private readonly store = inject(CenterStore);
  private readonly i18n = inject(I18n);

  readonly dog = computed(() => {
    const p = this.pick();
    return p?.kind === 'dog' ? (this.snapshot()?.dogs.find((d) => d.id === p.id) ?? null) : null;
  });
  readonly dogWalk = computed<WalkGroupDto | null>(() => {
    const d = this.dog();
    return d
      ? (this.store.activeWalks().find((w) => w.dogs.some((x) => x.dogId === d.id)) ?? null)
      : null;
  });
  readonly dogAlerts = computed(() => {
    const d = this.dog();
    return d ? (this.snapshot()?.alerts ?? []).filter((a) => a.dogId === d.id) : [];
  });
  readonly walk = computed<WalkGroupDto | null>(() => {
    const p = this.pick();
    return p?.kind === 'walker'
      ? (this.store.activeWalks().find((w) => w.id === p.walkId) ?? null)
      : null;
  });
  readonly boxCode = computed(() => {
    const p = this.pick();
    return p?.kind === 'location' ? p.code : null;
  });
  readonly boxDogs = computed(() => {
    const code = this.boxCode();
    return code ? (this.snapshot()?.dogs ?? []).filter((d) => d.boxCode === code) : [];
  });
  readonly boxAlerts = computed(() => {
    const p = this.pick();
    return p?.kind === 'location'
      ? (this.snapshot()?.alerts ?? []).filter((a) => a.sceneKey === p.sceneKey)
      : [];
  });
  readonly buildingName = computed(() => {
    const p = this.pick();
    if (p?.kind !== 'building') return '';
    return this.i18n.t(
      p.buildingKind === 'VET'
        ? 'nav.vet'
        : p.buildingKind === 'DINING'
          ? 'card.dining'
          : 'card.entrance',
    );
  });
  readonly isVet = computed(() => {
    const p = this.pick();
    return p?.kind === 'building' && p.buildingKind === 'VET';
  });
  readonly isDining = computed(() => {
    const p = this.pick();
    return p?.kind === 'building' && p.buildingKind === 'DINING';
  });
  readonly buildingAlerts = computed(() => {
    const p = this.pick();
    return p?.kind === 'building'
      ? (this.snapshot()?.alerts ?? []).filter((a) => a.sceneKey === p.sceneKey)
      : [];
  });

  canFinish(w: WalkGroupDto): boolean {
    return w.walker.id === this.session.me()?.user.id
      ? this.session.can('walk.write')
      : this.session.can('walk.correct');
  }

  time = fmtTime;
  mins = minutesSince;
  ago = fmtAgo;
}
