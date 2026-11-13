import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { KTModal } from '@keenthemes/ktui';
import type { Severity, WalkAgeDto } from '@kanimasave/shared';
import { I18n, TPipe } from '../../core/i18n/i18n.service';

/** Cabecera de página Metronic: título, subtítulo y acciones. */
@Component({
  selector: 'cnp-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap items-center justify-between gap-3 mb-4' },
  template: `
    <div class="flex items-center gap-3 min-w-0">
      @if (icon()) {
        <span
          class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          ><i class="ki-filled text-xl" [class]="icon()"></i
        ></span>
      }
      <div class="min-w-0">
        <h1 class="text-xl font-semibold text-foreground leading-tight truncate">{{ title() }}</h1>
        @if (subtitle()) {
          <p class="text-sm text-muted-foreground truncate">{{ subtitle() }}</p>
        }
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-2 no-print"><ng-content /></div>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null>(null);
  readonly icon = input<string | null>(null);
}

/** Foto REAL (o retrato demo) con fallback a icono. Nunca credencial de identidad. */
@Component({
  selector: 'cnp-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
  template: `
    @if (src()) {
      <img
        [src]="src()"
        [alt]="alt()"
        loading="lazy"
        decoding="async"
        class="rounded-full object-cover ring-2 ring-border"
        [style.width.px]="size()"
        [style.height.px]="size()"
      />
    } @else {
      <span
        class="flex items-center justify-center rounded-full bg-muted text-muted-foreground ring-2 ring-border"
        [style.width.px]="size()"
        [style.height.px]="size()"
        [attr.aria-label]="alt()"
      >
        <i class="ki-filled" [class]="kind() === 'person' ? 'ki-user' : 'ki-abstract-26'"></i>
      </span>
    }
  `,
})
export class AvatarComponent {
  readonly src = input<string | null | undefined>(null);
  readonly alt = input('');
  readonly size = input(40);
  readonly kind = input<'dog' | 'person'>('dog');
}

/** Chip de ANTIGÜEDAD de paseo (color configurable por centro + texto; nunca solo color). */
@Component({
  selector: 'cnp-walk-age',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let a = age();
    @if (a.days === 0) {
      <span class="kt-badge kt-badge-sm kt-badge-outline kt-badge-success"
        ><i class="ki-filled ki-check"></i> {{ 'age.today' | t }}</span
      >
    } @else {
      <span
        class="cnp-age-chip"
        [style.background]="a.hex ?? '#64748b'"
        [attr.aria-label]="'ui.daysWithoutWalk' | t: { days: a.days ?? ('age.none' | t) }"
      >
        <i class="ki-filled ki-calendar"></i
        >{{ a.days === null ? ('age.none' | t) : ('age.days' | t: { days: a.days }) }}
      </span>
    }
  `,
})
export class WalkAgeComponent {
  readonly age = input.required<WalkAgeDto>();
}

const STATE_BADGE: Record<string, [string, string]> = {
  IN_BOX: ['kt-badge-info', 'ki-home-2'],
  ON_WALK: ['kt-badge-success', 'ki-route'],
  VET_PENDING: ['kt-badge-warning', 'ki-time'],
  NEEDS_ATTENTION: ['kt-badge-destructive', 'ki-information-2'],
  UNAVAILABLE: ['kt-badge-secondary', 'ki-minus-circle'],
};

/** Estado operativo (verde/ámbar/rojo) — distinto del chip de antigüedad. */
@Component({
  selector: 'cnp-state-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="kt-badge kt-badge-sm kt-badge-outline" [class]="cls()[0]"
    ><i class="ki-filled" [class]="cls()[1]"></i>{{ label() }}</span
  >`,
})
export class StateBadgeComponent {
  readonly state = input.required<string>();
  readonly cls = computed(
    () => STATE_BADGE[this.state()] ?? ['kt-badge-secondary', 'ki-dots-circle'],
  );
  private readonly i18n = inject(I18n);
  readonly label = computed(() => this.i18n.tOr(`sceneState.${this.state()}`, this.state()));
}

const SEV: Record<Severity, [string, string]> = {
  CRITICAL: ['kt-badge-destructive', 'ki-information-2'],
  HIGH: ['kt-badge-destructive', 'ki-information-2'],
  MEDIUM: ['kt-badge-warning', 'ki-time'],
  LOW: ['kt-badge-info', 'ki-information-3'],
  INFO: ['kt-badge-secondary', 'ki-information-4'],
};

@Component({
  selector: 'cnp-severity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="kt-badge kt-badge-sm" [class]="cls()[0]"
    ><i class="ki-filled" [class]="cls()[1]"></i>{{ label() }}</span
  >`,
})
export class SeverityBadgeComponent {
  readonly severity = input.required<Severity>();
  readonly cls = computed(() => SEV[this.severity()]);
  private readonly i18n = inject(I18n);
  readonly label = computed(() => this.i18n.t(`severity.${this.severity()}`));
}

@Component({
  selector: 'cnp-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-center justify-center gap-2 py-10 text-center' },
  template: `
    <span
      class="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
      ><i class="ki-filled text-2xl" [class]="icon()"></i
    ></span>
    <p class="text-sm font-medium text-foreground">{{ title() }}</p>
    @if (text()) {
      <p class="text-xs text-muted-foreground max-w-sm">{{ text() }}</p>
    }
    <ng-content />
  `,
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly text = input<string | null>(null);
  readonly icon = input('ki-search-list');
}

/** Modal KTUI controlado por Angular (estructura y comportamiento nativos de Metronic). */
@Component({
  selector: 'cnp-modal',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #root
      class="kt-modal"
      data-kt-modal="true"
      [attr.aria-labelledby]="id + '-title'"
      role="dialog"
      aria-modal="true"
    >
      <div class="kt-modal-content top-[8%]" [style.max-width]="width()">
        <div class="kt-modal-header">
          <h3 class="kt-modal-title" [id]="id + '-title'">{{ title() }}</h3>
          <button
            type="button"
            class="kt-modal-close"
            [attr.aria-label]="'common.close' | t"
            (click)="close()"
          >
            <i class="ki-filled ki-cross"></i>
          </button>
        </div>
        <div class="kt-modal-body max-h-[70vh] overflow-y-auto"><ng-content /></div>
        <div class="kt-modal-footer"><ng-content select="[footer]" /></div>
      </div>
    </div>
  `,
})
export class ModalComponent {
  readonly open = input(false);
  readonly title = input('');
  readonly width = input('560px');
  readonly closed = output<void>();
  readonly id = `m${Math.random().toString(36).slice(2, 8)}`;
  private readonly root = viewChild.required<ElementRef<HTMLDivElement>>('root');
  private instance: KTModal | null = null;
  private syncing = false;
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // Dentro de un drawer (`position: fixed` con su propio z-index) el modal quedaría por debajo
    // del fondo que KTUI añade a <body>: se traslada a <body> y se retira al destruirse.
    afterNextRender(() => {
      const el = this.root().nativeElement;
      if (el.closest('[data-cnp-drawer]')) {
        document.body.appendChild(el);
        this.destroyRef.onDestroy(() => {
          // Si se cierra el drawer con el modal abierto, se retira también su fondo.
          this.syncing = true;
          if (this.instance?.isOpen()) this.instance.hide();
          el.remove();
        });
      }
    });
    effect(() => {
      const open = this.open();
      const el = this.root().nativeElement;
      if (!this.instance) {
        this.instance = KTModal.getOrCreateInstance(el) as KTModal;
        el.addEventListener('hidden', () => {
          if (!this.syncing) this.closed.emit();
        });
      }
      this.syncing = true;
      if (open && !this.instance.isOpen()) this.instance.show();
      if (!open && this.instance.isOpen()) this.instance.hide();
      this.syncing = false;
    });
  }

  close(): void {
    this.instance?.hide();
    this.closed.emit();
  }
}

export const UI = [
  PageHeaderComponent,
  AvatarComponent,
  WalkAgeComponent,
  StateBadgeComponent,
  SeverityBadgeComponent,
  EmptyStateComponent,
  ModalComponent,
] as const;
