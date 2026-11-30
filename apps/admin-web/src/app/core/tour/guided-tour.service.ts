import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';
import type { Step, StepOptions, StepOptionsButton, Tour } from 'shepherd.js';
import { I18n, type TKey } from '../i18n/i18n.service';
import { Session } from '../session.service';
import { selectTourSteps, type TourModule, type TourStepDef } from './tour-steps';

const SEEN_KEY = 'kanimasave.tour.seen';
const DISMISS_KEY = 'kanimasave.tour.dismissed';
/** Tiempo máximo de espera a que el elemento del paso aparezca (carga de datos, lazy routes). */
const WAIT_MS = 5000;

const selector = (target: string) => `[data-tour="${target}"]`;

/** Primer elemento visible con ese `data-tour` (los ocultos por CSS no cuentan). */
function visibleTarget(target: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(selector(target)))
    if (el.getClientRects().length) return el;
  return null;
}

/** Espera (MutationObserver) a que el elemento exista y sea visible, hasta `timeout` ms. */
function waitForTarget(target: string, timeout = WAIT_MS): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const now = visibleTarget(target);
    if (now) return resolve(now);
    const done = (el: HTMLElement | null) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(el);
    };
    const observer = new MutationObserver(() => {
      const el = visibleTarget(target);
      if (el) done(el);
    });
    const timer = setTimeout(() => done(visibleTarget(target)), timeout);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  });
}

const nextFrame = () => new Promise<void>((ok) => requestAnimationFrame(() => ok()));

/** Altura reservada a la cabecera fija al desplazar la página hasta un elemento. */
const HEADER_OFFSET = 88;

/**
 * Lleva el elemento a la vista sin saltos innecesarios: nada si ya se ve entero o vive en la
 * cabecera/menú fijos; arriba (bajo la cabecera) si es más alto que la ventana; centrado si no.
 */
function scrollToTarget(el: HTMLElement | null | undefined): void {
  // Pasos centrados (sin elemento): no hay nada a lo que desplazarse.
  if (!el) return;
  if (el.closest('#header, #sidebar')) return;
  const r = el.getBoundingClientRect();
  const fits = r.height <= innerHeight - HEADER_OFFSET - 24;
  if (fits && r.top >= HEADER_OFFSET && r.bottom <= innerHeight) return;
  const behavior: ScrollBehavior = matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';
  if (fits) el.scrollIntoView({ behavior, block: 'center' });
  else window.scrollBy({ top: r.top - HEADER_OFFSET, behavior });
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* preferencia opcional */
  }
}

/**
 * Tutorial guiado con Shepherd.js. La librería se carga bajo demanda (no pesa en el arranque).
 *
 * - `start()` lanza el recorrido completo; `start('walks')` solo los pasos de un área.
 * - Antes de cada paso se navega a su ruta y se espera a que su elemento esté en pantalla.
 * - Los pasos se filtran por permisos; si el elemento no está visible, el paso sale centrado.
 * - Se recuerda por persona si ya completó o descartó el recorrido (aviso de bienvenida).
 */
@Injectable({ providedIn: 'root' })
export class GuidedTour {
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private tour: Tour | null = null;
  /** La navegación la provoca el propio tutorial (no hay que cerrarlo). */
  private navigating = false;

  /** Hay un recorrido en pantalla. */
  readonly active = signal(false);
  private readonly version = signal(0);
  private readonly userKey = computed(() => this.session.me()?.user?.id ?? 'anon');
  /** La persona completó el recorrido completo alguna vez. */
  readonly seen = computed(() => (this.version(), readFlag(`${SEEN_KEY}.${this.userKey()}`)));
  /** Mostrar la invitación de bienvenida (ni completado ni descartado). */
  readonly shouldInvite = computed(
    () => (
      this.version(),
      !!this.session.me() && !this.seen() && !readFlag(`${DISMISS_KEY}.${this.userKey()}`)
    ),
  );

  constructor() {
    // Salir de la sesión (o cualquier navegación ajena al tutorial hacia /auth) lo cierra.
    this.router.events
      .pipe(
        filter((e): e is NavigationStart => e instanceof NavigationStart),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((e) => {
        if (this.tour?.isActive() && !this.navigating && e.url.startsWith('/auth'))
          void this.tour.cancel();
      });
  }

  /** Oculta la invitación de bienvenida para esta persona. */
  dismissInvite(): void {
    writeFlag(`${DISMISS_KEY}.${this.userKey()}`);
    this.version.update((v) => v + 1);
  }

  async start(module?: TourModule): Promise<void> {
    this.stop();
    const defs = selectTourSteps((p) => this.session.can(p), module);
    if (!defs.length) return;

    const [{ default: Shepherd }] = await Promise.all([
      import('shepherd.js'),
      this.i18n.loadHelp(),
    ]);
    const t = (key: string, params?: Record<string, string | number>) =>
      this.i18n.t(key as TKey, params);

    const tour = new Shepherd.Tour({
      tourName: 'kanimasave',
      useModalOverlay: true,
      exitOnEsc: true,
      keyboardNavigation: true,
      defaultStepOptions: {
        classes: 'cnp-tour',
        cancelIcon: { enabled: true, label: t('tour.close') },
        canClickTarget: false,
        scrollTo: true,
        scrollToHandler: scrollToTarget,
        modalOverlayOpeningPadding: 6,
        modalOverlayOpeningRadius: 12,
        positionOptions: { offset: 14, padding: 12 },
      },
    });

    defs.forEach((def, i) => tour.addStep(this.step(def, i, defs.length, !module, t)));

    // Contador «paso n de total» y barra de progreso (CSS en styles/tour.css).
    tour.on('show', ({ step }: { step: Step }) =>
      step.once('show', () => {
        const el = step.getElement();
        const n = tour.steps.indexOf(step) + 1;
        el?.style.setProperty('--cnp-tour-progress', String(n / tour.steps.length));
        // Texto como cadena CSS para el `content` del pie (se escapa con JSON).
        el?.style.setProperty(
          '--cnp-tour-label',
          JSON.stringify(t('tour.progress', { n, total: tour.steps.length })),
        );
        el?.setAttribute('data-progress', '');
      }),
    );
    tour.on('complete', () => {
      if (!module) {
        writeFlag(`${SEEN_KEY}.${this.userKey()}`);
        this.version.update((v) => v + 1);
      }
    });
    // Saltar el recorrido completo también retira la invitación de bienvenida.
    tour.on('cancel', () => {
      if (!module) this.dismissInvite();
    });
    tour.on('inactive', () => {
      if (this.tour === tour) {
        this.tour = null;
        this.active.set(false);
      }
    });

    this.tour = tour;
    this.active.set(true);
    await tour.start();
  }

  /** Cierra el recorrido en curso, si lo hay. */
  stop(): void {
    if (this.tour?.isActive()) void this.tour.cancel();
  }

  private step(
    def: TourStepDef,
    index: number,
    total: number,
    fullTour: boolean,
    t: (key: string) => string,
  ): StepOptions {
    const first = index === 0;
    const last = index === total - 1;
    const buttons: StepOptionsButton[] = [];
    if (first && fullTour)
      buttons.push({ text: t('tour.skip'), action: 'cancel', secondary: true });
    if (!first) buttons.push({ text: t('tour.back'), action: 'back', secondary: true });
    if (last && fullTour) {
      const router = this.router;
      buttons.push({
        text: t('tour.openHelp'),
        secondary: true,
        action() {
          this.complete();
          void router.navigateByUrl('/ayuda');
        },
      });
    }
    buttons.push({
      text: last ? t('tour.finish') : first && fullTour ? t('tour.begin') : t('tour.next'),
      action: last ? 'complete' : 'next',
    });

    let resolved: HTMLElement | null = null;
    return {
      id: def.id,
      title: `<i class="ki-filled ${def.icon}" aria-hidden="true"></i><span>${t(`tour.${def.id}.title`)}</span>`,
      text: t(`tour.${def.id}.text`),
      buttons: buttons.map((b) => ({
        ...b,
        classes: b.secondary
          ? 'kt-btn kt-btn-sm kt-btn-outline'
          : 'kt-btn kt-btn-sm kt-btn-primary',
      })),
      attachTo: def.target ? { element: () => resolved, on: def.on } : undefined,
      extraHighlights: def.extra?.map(selector),
      beforeShowPromise: async () => {
        if (def.route && !this.isAt(def.route)) {
          this.navigating = true;
          try {
            await this.router.navigateByUrl(def.route);
          } finally {
            this.navigating = false;
          }
        }
        resolved = def.target ? await waitForTarget(def.target) : null;
        // Un fotograma más para que el layout (gráficos, escena) quede estable.
        await nextFrame();
      },
    };
  }

  private isAt(route: string): boolean {
    const path = this.router.url.split(/[?#]/)[0];
    return path === route;
  }
}
