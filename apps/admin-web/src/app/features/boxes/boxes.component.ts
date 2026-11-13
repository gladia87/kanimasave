import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import type { ScenePick } from '@kanimasave/scene';
import type { LocationDto } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { Session } from '../../core/session.service';
import { SceneCanvasComponent } from '../../shared/scene/scene-canvas.component';
import { interiorRoute } from '../../shared/scene/interior-route';
import { SelectionCardComponent } from '../../shared/scene/selection-card.component';
import { CleaningPanelComponent } from '../../shared/cleaning/cleaning-panel.component';

/** Boxes (§7.3.6): ocupación, cambios de ubicación, limpieza y ubicación 3D. */
@Component({
  selector: 'cnp-boxes',
  imports: [SceneCanvasComponent, SelectionCardComponent, CleaningPanelComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_380px]">
      <section
        class="cnp-scene-frame h-[calc(100vh-150px)] min-h-[460px]"
        [attr.aria-label]="'boxes.region' | t"
      >
        <div
          class="absolute left-3 top-3 z-20 rounded-xl border border-border bg-card/90 px-4 py-2 font-semibold backdrop-blur"
        >
          <i class="ki-filled ki-home-2 text-primary"></i> {{ 'boxes.title' | t }}
        </div>
        <cnp-scene-canvas
          [snapshot]="store.scene()"
          mode="boxes"
          [focus]="focus()"
          (picked)="onPick($event)"
        />
      </section>
      <aside class="flex flex-col gap-3 xl:h-[calc(100vh-150px)] xl:overflow-y-auto">
        <div class="kt-card p-4">
          <div class="cnp-section-title">
            <i class="ki-filled ki-element-11"></i>{{ 'boxes.occupancy' | t }}
          </div>
          <div class="mt-2 text-3xl font-bold">
            {{ occupied() }} / {{ boxes().length }}
            <span class="text-base font-normal text-muted-foreground">{{ 'boxes.unit' | t }}</span>
          </div>
          <div class="cnp-progress mt-2 h-2.5">
            <span
              class="bg-primary"
              [style.width.%]="boxes().length ? (occupied() / boxes().length) * 100 : 0"
            ></span>
          </div>
          <div class="mt-3 grid grid-cols-4 gap-2">
            <div class="cnp-stat border-emerald-500/40 bg-emerald-500/10">
              <i class="ki-filled ki-check-circle text-emerald-400"></i
              ><b class="text-lg">{{ boxes().length - occupied() }}</b
              ><span class="text-xs">{{ 'boxes.free' | t }}</span>
            </div>
            <div class="cnp-stat border-amber-500/40 bg-amber-500/10">
              <i class="ki-filled ki-pulse text-amber-300"></i
              ><b class="text-lg">{{ pendingBoxes() }}</b
              ><span class="text-xs">{{ 'boxes.review' | t }}</span>
            </div>
            <div class="cnp-stat border-red-500/40 bg-red-500/10">
              <i class="ki-filled ki-information-2 text-red-400"></i
              ><b class="text-lg">{{ alertBoxes() }}</b
              ><span class="text-xs">{{ 'boxes.incident' | t }}</span>
            </div>
            <div class="cnp-stat border-teal-500/40 bg-teal-500/10" data-testid="boxes-to-clean">
              <i class="ki-filled ki-brush text-teal-300"></i
              ><b class="text-lg">{{ dirtyBoxes() }}</b
              ><span class="text-xs">{{ 'boxes.toClean' | t }}</span>
            </div>
          </div>
        </div>
        <div class="kt-card p-4">
          @if (pick()) {
            <cnp-selection-card
              [pick]="pick()"
              [snapshot]="store.scene()"
              (closed)="pick.set(null)"
              (selectDog)="openDog($event)"
            />
          } @else {
            <p class="text-sm text-muted-foreground">{{ 'boxes.selectHint' | t }}</p>
          }
        </div>
        @if (selectedBoxId(); as id) {
          <div class="kt-card p-4">
            <cnp-cleaning-panel [locationId]="id" (changed)="reload()" />
          </div>
        }
        <div class="kt-card">
          <div class="kt-card-header min-h-12">
            <h2 class="kt-card-title text-sm">{{ 'boxes.list' | t }}</h2>
          </div>
          <div class="kt-card-content grid grid-cols-4 gap-2 p-3">
            @for (b of boxes(); track b.id) {
              <button
                type="button"
                class="relative rounded-lg border p-2 text-center text-xs"
                (click)="selectBox(b)"
                [attr.aria-label]="
                  b.cleaning?.status === 'OVERDUE'
                    ? ('common.boxN' | t: { code: b.code }) + ' · ' + ('cleaning.overdue' | t)
                    : null
                "
                [class]="
                  b.dogIds.length
                    ? 'border-cyan-500/40 bg-cyan-500/5'
                    : 'border-emerald-500/40 bg-emerald-500/5'
                "
              >
                @if (b.cleaning?.status === 'OVERDUE') {
                  <span
                    class="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border border-teal-400 bg-teal-950 text-teal-300"
                    [title]="'cleaning.overdue' | t"
                    data-testid="box-cleaning-due"
                    ><i class="ki-filled ki-brush text-[11px]"></i
                  ></span>
                }
                <div class="font-bold">{{ b.code }}</div>
                <div>{{ b.dogIds.length ? b.dogIds.length + ' 🐕' : ('plan.free' | t) }}</div>
              </button>
            }
          </div>
        </div>
      </aside>
    </div>
  `,
})
export class BoxesComponent {
  readonly store = inject(CenterStore);
  readonly session = inject(Session);
  private readonly api = inject(Api);
  readonly boxes = signal<LocationDto[]>([]);
  readonly pick = signal<ScenePick | null>(null);
  private readonly router = inject(Router);
  readonly focus = signal<{ kind: 'dog' | 'location'; id: string } | null>(null);

  readonly occupied = computed(() => this.boxes().filter((b) => b.dogIds.length > 0).length);
  readonly dirtyBoxes = computed(
    () => this.boxes().filter((b) => b.cleaning?.status === 'OVERDUE').length,
  );
  /** Box real seleccionado (los huecos demo de la escena no tienen ubicación). */
  readonly selectedBoxId = computed(() => {
    const p = this.pick();
    return p?.kind === 'location' && p.id && this.boxes().some((b) => b.id === p.id) ? p.id : null;
  });
  readonly alertBoxes = computed(() => {
    const keys = new Set(
      this.store
        .alerts()
        .filter((a) => a.severity === 'CRITICAL' || a.severity === 'HIGH')
        .map((a) => a.sceneKey),
    );
    return this.boxes().filter((b) => keys.has(b.sceneKey)).length;
  });
  readonly pendingBoxes = computed(() => {
    const keys = new Set(
      this.store
        .alerts()
        .filter((a) => a.severity === 'MEDIUM')
        .map((a) => a.sceneKey),
    );
    return this.boxes().filter((b) => keys.has(b.sceneKey)).length;
  });

  constructor() {
    effect(() => {
      this.session.centerId();
      this.store.revision();
      this.reload();
    });
  }

  reload(): void {
    const c = this.session.centerId();
    if (c)
      void this.api
        .get<LocationDto[]>(`/centers/${c}/locations`)
        .then((l) => this.boxes.set(l.filter((x) => x.type === 'BOX')));
  }

  /** Un perro abre su ficha; un edificio, su vista de interior; el resto, la tarjeta rápida. */
  onPick(p: ScenePick | null): void {
    if (p?.kind === 'dog') return this.openDog(p.id);
    const route = interiorRoute(p);
    if (route) void this.router.navigate([route]);
    else this.pick.set(p);
  }
  openDog(id: string): void {
    void this.router.navigate(['/perros', id]);
  }
  selectBox(b: LocationDto): void {
    this.pick.set({ kind: 'location', id: b.id, sceneKey: b.sceneKey ?? b.id, code: b.code });
    this.focus.set({ kind: 'location', id: b.sceneKey ?? b.id });
  }
}
