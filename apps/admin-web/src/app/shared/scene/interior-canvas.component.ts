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
  KanimaInteriorScene,
  isWebGLAvailable,
  type InteriorData,
  type InteriorKind,
  type InteriorPick,
} from '@kanimasave/scene';
import type { Locale, TranslateParams } from '@kanimasave/shared';
import { I18n, TPipe, type TKey } from '../../core/i18n/i18n.service';

const TONE_STYLE: Record<string, string> = {
  walk: 'border-emerald-400/60 bg-emerald-500/10',
  pending: 'border-amber-400/70 bg-amber-500/10',
  alert: 'border-red-400/80 bg-red-500/15',
  info: 'border-cyan-400/50 bg-cyan-500/10',
  selected: 'border-indigo-300 bg-indigo-500/15',
};

/**
 * Interior 3D (consulta veterinaria o comedor). Igual que `cnp-scene-canvas`: motor fuera de la
 * detección de cambios, liberación completa al salir y alternativa 2D accesible (lista de puestos)
 * si WebGL no está disponible o falla.
 */
@Component({
  selector: 'cnp-interior-canvas',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // `isolate`: las etiquetas (z-index propio) no deben pintarse sobre modales ni paneles.
  host: { class: 'block relative isolate h-full w-full' },
  template: `
    @if (!use2d()) {
      <div #host class="absolute inset-0" [attr.data-testid]="'interior-3d-' + kind()"></div>
      <div class="absolute bottom-3 right-3 z-20 flex flex-col gap-2 no-print">
        <button
          type="button"
          class="kt-btn kt-btn-icon kt-btn-sm kt-btn-secondary rounded-full"
          (click)="scene?.zoomBy(1.25)"
          [attr.aria-label]="'scene.zoomIn' | t"
        >
          <i class="ki-filled ki-plus"></i>
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-icon kt-btn-sm kt-btn-secondary rounded-full"
          (click)="scene?.zoomBy(0.8)"
          [attr.aria-label]="'scene.zoomOut' | t"
        >
          <i class="ki-filled ki-minus"></i>
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-icon kt-btn-sm kt-btn-secondary rounded-full"
          (click)="scene?.resetView()"
          [attr.aria-label]="'scene.reset' | t"
        >
          <i class="ki-filled ki-focus"></i>
        </button>
      </div>
    } @else {
      <div
        class="absolute inset-0 overflow-auto p-4 pt-20"
        role="list"
        [attr.aria-label]="'plan.region' | t"
      >
        <div
          class="grid gap-2"
          style="grid-template-columns: repeat(auto-fill, minmax(180px, 1fr))"
        >
          @for (o of data().occupants; track o.slot) {
            <button
              type="button"
              role="listitem"
              class="flex items-center gap-2 rounded-lg border p-2 text-start text-sm"
              [class]="toneStyle(o.dogId === highlight() ? 'selected' : o.tone)"
              (click)="picked.emit({ kind: 'dog', id: o.dogId })"
            >
              <span class="font-mono text-xs text-muted-foreground">{{ slotLabel(o.slot) }}</span>
              <span class="truncate font-medium">{{ o.label }}</span>
            </button>
          } @empty {
            <p class="text-sm text-muted-foreground">{{ 'interior.empty' | t }}</p>
          }
        </div>
      </div>
      @if (failure()) {
        <div
          class="absolute bottom-3 right-3 z-20 rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs text-amber-200"
          role="status"
        >
          {{ failure()!.key | t: failure()!.params }}
        </div>
      }
    }
  `,
})
export class InteriorCanvasComponent implements OnDestroy {
  readonly kind = input.required<InteriorKind>();
  readonly data = input<InteriorData>({ occupants: [] });
  /** Perro resaltado (selección hecha desde el panel lateral). */
  readonly highlight = input<string | null>(null);
  readonly picked = output<InteriorPick | null>();

  private readonly hostEl = viewChild<ElementRef<HTMLDivElement>>('host');
  private readonly zone = inject(NgZone);
  private readonly i18n = inject(I18n);
  scene: KanimaInteriorScene | null = null;
  private mountedLocale: Locale | null = null;
  readonly use2d = signal(!isWebGLAvailable());
  readonly failure = signal<{ key: TKey; params?: TranslateParams } | null>(
    isWebGLAvailable() ? null : { key: 'scene.noWebgl' },
  );

  constructor() {
    afterNextRender(() => this.mount());
    effect(() => {
      const d = this.data();
      this.scene?.setData(d);
    });
    effect(() => {
      const id = this.highlight();
      this.scene?.highlightDog(id);
    });
    effect(() => {
      const locale = this.i18n.locale();
      untracked(() => {
        if (!this.scene || locale === this.mountedLocale) return;
        this.destroy();
        setTimeout(() => this.mount());
      });
    });
  }

  private mount(): void {
    if (this.use2d() || this.scene) return;
    const el = this.hostEl()?.nativeElement;
    if (!el) return;
    this.zone.runOutsideAngular(() => {
      try {
        const s = new KanimaInteriorScene(el, {
          kind: this.kind(),
          strings: this.i18n.sceneStrings(),
        });
        this.scene = s;
        this.mountedLocale = this.i18n.locale();
        s.on('select', (p) => this.zone.run(() => this.picked.emit(p)));
        s.on('error', (e) =>
          this.zone.run(() => {
            this.failure.set({ key: 'scene.failed2d', params: { error: e.message } });
            this.destroy();
            this.use2d.set(true);
          }),
        );
        s.setData(this.data());
        s.highlightDog(this.highlight());
        (window as unknown as { __kanimasaveInterior?: KanimaInteriorScene }).__kanimasaveInterior =
          s;
      } catch (e) {
        this.zone.run(() => {
          this.failure.set({ key: 'scene.unavailable', params: { error: (e as Error).message } });
          this.use2d.set(true);
        });
      }
    });
  }

  toneStyle(tone: string): string {
    return TONE_STYLE[tone] ?? '';
  }

  slotLabel(slot: number): string {
    return this.kind() === 'DINING'
      ? String(slot + 1).padStart(2, '0')
      : slot === 0
        ? this.i18n.t('vet.table')
        : this.i18n.t('vet.waitingShort');
  }

  private destroy(): void {
    this.scene?.dispose();
    this.scene = null;
    delete (window as unknown as { __kanimasaveInterior?: KanimaInteriorScene })
      .__kanimasaveInterior;
  }

  ngOnDestroy(): void {
    this.destroy();
  }
}
