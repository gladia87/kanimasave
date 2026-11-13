import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  NgZone,
  type OnDestroy,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  KanimaSaveScene,
  isWebGLAvailable,
  type SceneDataInput,
  type SceneFilter,
  type SceneMode,
  type ScenePick,
} from '@kanimasave/scene';
import type { Locale, SceneSnapshotDto, TranslateParams } from '@kanimasave/shared';
import { I18n, TPipe, type TKey } from '../../core/i18n/i18n.service';
import { ZonePlanComponent } from './zone-plan.component';

export function toSceneData(s: SceneSnapshotDto | null): SceneDataInput {
  if (!s) return { locations: [], dogs: [], walks: [], alerts: [] };
  return {
    locations: s.locations,
    dogs: s.dogs.map((d) => ({
      id: d.id,
      name: d.name,
      boxCode: d.boxCode,
      locationId: d.locationId,
      locationSceneKey: d.locationSceneKey,
      sceneState: d.sceneState,
      walkOverdue: d.walkOverdue,
    })),
    walks: s.walks.map((w) => ({
      id: w.id,
      walker: { id: w.walker.id, displayName: w.walker.displayName },
      dogIds: w.dogIds,
      startedAt: w.startedAt,
      tooLong: w.tooLong,
    })),
    alerts: s.alerts.map((a) => ({
      id: a.id,
      severity: a.severity,
      title: a.title,
      sceneKey: a.sceneKey,
      dogId: a.dogId,
    })),
  };
}

/**
 * Componente Angular aislado para la escena Three.js (§7.2). Crea el motor fuera de la detección de
 * cambios, lo destruye al salir (renderer, geometrías, materiales, listeners) y cae a un plano 2D
 * accesible si WebGL no está disponible, falla o el usuario lo elige.
 */
@Component({
  selector: 'cnp-scene-canvas',
  imports: [ZonePlanComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // `isolate`: las etiquetas (z-index propio) no deben pintarse sobre modales ni paneles.
  host: { class: 'block relative isolate h-full w-full' },
  template: `
    @if (!use2d()) {
      <div #host class="absolute inset-0" data-testid="scene-3d"></div>
    } @else {
      <cnp-zone-plan
        class="absolute inset-0"
        [snapshot]="snapshot()"
        [filter]="filter()"
        (pick)="picked.emit($event)"
      />
    }
    <div class="absolute top-3 right-3 z-20 flex flex-col gap-2 no-print">
      @if (!use2d()) {
        <button
          type="button"
          class="kt-btn kt-btn-icon kt-btn-sm kt-btn-secondary rounded-full"
          (click)="zoom(1.25)"
          [attr.aria-label]="'scene.zoomIn' | t"
        >
          <i class="ki-filled ki-plus"></i>
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-icon kt-btn-sm kt-btn-secondary rounded-full"
          (click)="zoom(0.8)"
          [attr.aria-label]="'scene.zoomOut' | t"
        >
          <i class="ki-filled ki-minus"></i>
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-icon kt-btn-sm kt-btn-secondary rounded-full"
          (click)="reset()"
          [attr.aria-label]="'scene.reset' | t"
        >
          <i class="ki-filled ki-focus"></i>
        </button>
      }
      <button
        type="button"
        class="kt-btn kt-btn-sm kt-btn-secondary rounded-full"
        (click)="toggle2d()"
        [attr.aria-pressed]="use2d()"
        [disabled]="!webgl()"
        [title]="(webgl() ? 'scene.toggle2d' : 'scene.noWebgl2d') | t"
      >
        {{ use2d() ? '3D' : '2D' }}
      </button>
    </div>
    @if (failure()) {
      <div
        class="absolute bottom-3 right-3 z-20 rounded-md bg-amber-500/15 border border-amber-500/40 px-3 py-1.5 text-xs text-amber-200"
        role="status"
      >
        {{ failure()!.key | t: failure()!.params }}
      </div>
    }
  `,
})
export class SceneCanvasComponent implements OnDestroy {
  readonly snapshot = input<SceneSnapshotDto | null>(null);
  readonly mode = input<SceneMode>('overview');
  readonly filter = input<SceneFilter>('ALL');
  readonly search = input<string>('');
  readonly focus = input<{ kind: 'dog' | 'location'; id: string } | null>(null);
  /** Selección en la escena (no se llama `select` para no chocar con el evento nativo del DOM). */
  readonly picked = output<ScenePick | null>();

  private readonly hostEl = viewChild<ElementRef<HTMLDivElement>>('host');
  private readonly zone = inject(NgZone);
  private readonly i18n = inject(I18n);
  private mountedLocale: Locale | null = null;
  private scene: KanimaSaveScene | null = null;
  readonly webgl = signal(isWebGLAvailable());
  readonly use2d = signal(!isWebGLAvailable() || prefers2d());
  readonly failure = signal<{ key: TKey; params?: TranslateParams } | null>(
    isWebGLAvailable() ? null : { key: 'scene.noWebgl' },
  );
  private appliedMode: SceneMode | null = null;

  constructor() {
    afterNextRender(() => this.mount());
    effect(() => {
      const data = toSceneData(this.snapshot());
      this.scene?.setData(data);
    });
    effect(() => {
      const m = this.mode();
      if (this.scene && m !== this.appliedMode) {
        this.appliedMode = m;
        this.scene.setMode(m);
      }
    });
    effect(() => this.scene?.setFilter(this.filter()));
    effect(() => this.scene?.setSearch(this.search()));
    // Idioma: textos al momento; los rótulos 3D de edificios requieren recrear la escena.
    effect(() => {
      const locale = this.i18n.locale();
      untracked(() => {
        if (!this.scene || locale === this.mountedLocale) return;
        this.destroyScene();
        setTimeout(() => this.mount());
      });
    });
    effect(() => {
      const f = this.focus();
      if (!f || !this.scene) return;
      if (f.kind === 'dog') this.scene.focusDog(f.id);
      else this.scene.focusLocation(f.id);
    });
  }

  private mount(): void {
    if (this.use2d() || this.scene) return;
    const el = this.hostEl()?.nativeElement;
    if (!el) return;
    this.zone.runOutsideAngular(() => {
      try {
        this.scene = new KanimaSaveScene(el, {
          initialMode: this.mode(),
          strings: this.i18n.sceneStrings(),
        });
        this.mountedLocale = this.i18n.locale();
        this.appliedMode = this.mode();
        this.scene.on('select', (p) => this.zone.run(() => this.picked.emit(p)));
        this.scene.on('error', (e) =>
          this.zone.run(() => {
            this.failure.set({ key: 'scene.failed2d', params: { error: e.message } });
            this.destroyScene();
            this.use2d.set(true);
          }),
        );
        this.scene.setData(toSceneData(this.snapshot()));
        this.scene.setFilter(this.filter());
        const f = this.focus();
        if (f) {
          if (f.kind === 'dog') this.scene.focusDog(f.id);
          else this.scene.focusLocation(f.id);
        }
        (window as unknown as { __kanimasaveScene?: KanimaSaveScene }).__kanimasaveScene =
          this.scene;
      } catch (e) {
        this.zone.run(() => {
          this.failure.set({ key: 'scene.unavailable', params: { error: (e as Error).message } });
          this.use2d.set(true);
        });
      }
    });
  }

  zoom(f: number): void {
    this.scene?.zoomBy(f);
  }

  reset(): void {
    this.scene?.resetView();
  }

  toggle2d(): void {
    if (this.use2d()) {
      this.use2d.set(false);
      try {
        localStorage.setItem('kanimasave.scene2d', '0');
      } catch {
        /* opcional */
      }
      setTimeout(() => this.mount());
    } else {
      this.destroyScene();
      this.use2d.set(true);
      try {
        localStorage.setItem('kanimasave.scene2d', '1');
      } catch {
        /* opcional */
      }
    }
  }

  private destroyScene(): void {
    this.scene?.dispose();
    this.scene = null;
    this.appliedMode = null;
    delete (window as unknown as { __kanimasaveScene?: KanimaSaveScene }).__kanimasaveScene;
  }

  ngOnDestroy(): void {
    this.destroyScene();
  }
}

function prefers2d(): boolean {
  try {
    return localStorage.getItem('kanimasave.scene2d') === '1';
  } catch {
    return false;
  }
}
