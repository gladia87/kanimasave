import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import type { AppKey } from '../../core/i18n/es';
import { TPipe } from '../../core/i18n/i18n.service';

interface Slide {
  readonly image: string;
  readonly title: AppKey;
  readonly text: AppKey;
}

/** Capturas reales del panel (datos de demo ficticios), en `public/login/`. */
const SLIDES: readonly Slide[] = [
  {
    image: 'login/dashboard.jpg',
    title: 'login.slideOverviewTitle',
    text: 'login.slideOverviewText',
  },
  { image: 'login/paseos.jpg', title: 'login.slideWalksTitle', text: 'login.slideWalksText' },
  { image: 'login/lista-diaria.jpg', title: 'login.slideBoardTitle', text: 'login.slideBoardText' },
  { image: 'login/veterinaria.jpg', title: 'login.slideVetTitle', text: 'login.slideVetText' },
  { image: 'login/alertas.jpg', title: 'login.slideAlertsTitle', text: 'login.slideAlertsText' },
  { image: 'login/informes.jpg', title: 'login.slideReportsTitle', text: 'login.slideReportsText' },
];

/** Milisegundos por diapositiva; el avance lo dispara el fin de la animación de progreso. */
const INTERVAL_MS = 6500;
const SWIPE_PX = 40;

/**
 * Carrusel de funcionalidades del lateral del acceso. Avanza solo, se detiene al pasar el ratón
 * o al enfocar un control, y no arranca solo si el sistema pide movimiento reducido.
 */
@Component({
  selector: 'cnp-login-showcase',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative hidden lg:flex flex-1 flex-col overflow-hidden text-white',
    style: 'background: radial-gradient(ellipse at 40% 30%, #1d1c5c, #070822 70%)',
  },
  template: `
    <div
      class="pointer-events-none absolute -right-32 -top-32 size-[28rem] rounded-full bg-[#f97316]/15 blur-3xl"
    ></div>
    <div
      class="pointer-events-none absolute -bottom-40 -left-24 size-[30rem] rounded-full bg-[#4f46e5]/20 blur-3xl"
    ></div>

    <section
      class="relative mx-auto flex w-full max-w-[860px] flex-1 flex-col justify-center gap-7 px-10 py-10 xl:px-14"
      [attr.aria-label]="'login.features' | t"
      (mouseenter)="hovered.set(true)"
      (mouseleave)="hovered.set(false)"
      (focusin)="focused.set(true)"
      (focusout)="focused.set(false)"
    >
      <header class="flex items-center gap-3">
        <img src="brand/kanimasave-mark-light.png" alt="" class="size-9" />
        <div>
          <h2 class="text-lg font-semibold leading-tight">{{ 'login.heroTitle' | t }}</h2>
          <p class="text-sm text-white/60">{{ 'login.features' | t }}</p>
        </div>
      </header>

      <div
        class="cnp-frame overflow-hidden rounded-xl border border-white/10 bg-[#0b0b2a] shadow-2xl shadow-black/50"
        (pointerdown)="swipeStart($event)"
        (pointerup)="swipeEnd($event)"
      >
        <div class="flex items-center gap-1.5 border-b border-white/10 px-3 py-2">
          <span class="size-2.5 rounded-full bg-white/15"></span>
          <span class="size-2.5 rounded-full bg-white/15"></span>
          <span class="size-2.5 rounded-full bg-white/15"></span>
        </div>
        <div class="relative aspect-[1208/776] select-none">
          @for (s of slides; track s.image; let i = $index) {
            <img
              [src]="s.image"
              [alt]="s.title | t"
              [attr.aria-hidden]="i !== index()"
              loading="lazy"
              decoding="async"
              draggable="false"
              class="absolute inset-0 size-full object-cover object-top transition-[opacity,transform] duration-700 ease-out"
              [class.opacity-0]="i !== index()"
              [style.transform]="i !== index() ? 'scale(1.02)' : null"
            />
          }
        </div>
      </div>

      <div class="flex flex-col gap-4">
        <div class="min-h-[5.5rem]" [attr.aria-live]="running() ? 'off' : 'polite'">
          <p class="mb-1 text-xs font-medium tabular-nums text-[#fb923c]">
            {{ index() + 1 }} / {{ slides.length }}
          </p>
          <h3 class="text-xl font-semibold">{{ current().title | t }}</h3>
          <p class="mt-1 max-w-xl text-sm leading-relaxed text-white/70">
            {{ current().text | t }}
          </p>
        </div>

        <div class="flex items-center gap-3">
          <div class="flex items-center gap-1.5">
            @for (s of slides; track s.image; let i = $index) {
              <button
                type="button"
                class="relative h-2 overflow-hidden rounded-full transition-all duration-300"
                [class]="i === index() ? 'w-9 bg-white/20' : 'w-2 bg-white/30 hover:bg-white/60'"
                [attr.aria-label]="'login.slideGo' | t: { n: i + 1, total: slides.length }"
                [attr.aria-current]="i === index() ? 'true' : null"
                (click)="go(i)"
              >
                @if (i === index()) {
                  <span
                    class="cnp-progress absolute inset-y-0 left-0 rounded-full bg-[#f97316]"
                    [style.animation-duration.ms]="interval"
                    [style.animation-play-state]="running() ? 'running' : 'paused'"
                    (animationend)="next()"
                  ></span>
                }
              </button>
            }
          </div>

          <div class="ms-auto flex items-center gap-1.5">
            <button
              type="button"
              class="cnp-ctrl"
              [attr.aria-label]="(userPaused() ? 'login.slidesPlay' : 'login.slidesPause') | t"
              [attr.title]="(userPaused() ? 'login.slidesPlay' : 'login.slidesPause') | t"
              (click)="userPaused.set(!userPaused())"
            >
              @if (userPaused()) {
                <svg viewBox="0 0 16 16" class="size-3.5" fill="currentColor" aria-hidden="true">
                  <path
                    d="M4 2.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 4 2.5Z"
                  />
                </svg>
              } @else {
                <svg viewBox="0 0 16 16" class="size-3.5" fill="currentColor" aria-hidden="true">
                  <rect x="3.5" y="2.5" width="3" height="11" rx="1" />
                  <rect x="9.5" y="2.5" width="3" height="11" rx="1" />
                </svg>
              }
            </button>
            <button
              type="button"
              class="cnp-ctrl"
              [attr.aria-label]="'login.slidePrev' | t"
              [attr.title]="'login.slidePrev' | t"
              (click)="prev()"
            >
              <i class="ki-filled ki-left"></i>
            </button>
            <button
              type="button"
              class="cnp-ctrl"
              [attr.aria-label]="'login.slideNext' | t"
              [attr.title]="'login.slideNext' | t"
              (click)="next()"
            >
              <i class="ki-filled ki-right"></i>
            </button>
          </div>
        </div>
      </div>
    </section>
  `,
  styles: `
    .cnp-ctrl {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: 9999px;
      border: 1px solid rgb(255 255 255 / 0.15);
      background: rgb(255 255 255 / 0.05);
      color: rgb(255 255 255 / 0.85);
      transition: background-color 150ms;
    }
    .cnp-ctrl:hover {
      background: rgb(255 255 255 / 0.12);
    }
    .cnp-ctrl:focus-visible,
    button:focus-visible {
      outline: 2px solid #fb923c;
      outline-offset: 2px;
    }
    .cnp-progress {
      width: 0;
      animation-name: cnp-fill;
      animation-timing-function: linear;
      animation-fill-mode: forwards;
    }
    @keyframes cnp-fill {
      to {
        width: 100%;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      img {
        transition: none;
      }
    }
  `,
})
export class LoginShowcaseComponent {
  readonly slides = SLIDES;
  readonly interval = INTERVAL_MS;
  readonly index = signal(0);
  readonly current = computed(() => this.slides[this.index()]!);
  readonly hovered = signal(false);
  readonly focused = signal(false);
  /** Con movimiento reducido el carrusel empieza parado; el usuario puede reanudarlo. */
  readonly userPaused = signal(
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  readonly running = computed(() => !this.userPaused() && !this.hovered() && !this.focused());
  private swipeX: number | null = null;

  go(i: number): void {
    const n = this.slides.length;
    this.index.set(((i % n) + n) % n);
  }

  next(): void {
    this.go(this.index() + 1);
  }

  prev(): void {
    this.go(this.index() - 1);
  }

  swipeStart(e: PointerEvent): void {
    this.swipeX = e.pointerType === 'mouse' ? null : e.clientX;
  }

  swipeEnd(e: PointerEvent): void {
    if (this.swipeX === null) return;
    const dx = e.clientX - this.swipeX;
    this.swipeX = null;
    if (Math.abs(dx) < SWIPE_PX) return;
    if (dx < 0) this.next();
    else this.prev();
  }
}
