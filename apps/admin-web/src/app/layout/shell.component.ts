import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  type OnDestroy,
  afterNextRender,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import type { Permission } from '@kanimasave/shared';
import { LOCALES, type Locale } from '@kanimasave/shared';
import { I18n, TPipe, type TKey } from '../core/i18n/i18n.service';
import { fmtClock, fmtToday } from '../shared/format';
import { CenterStore } from '../core/center-store.service';
import { KTThemeSwitch } from '@keenthemes/ktui';
import { initKt } from '../core/ktui';
import { Realtime } from '../core/realtime.service';
import { Session } from '../core/session.service';
import { Api, ApiError } from '../core/api.service';
import { toast } from '../core/ktui';
import { AvatarComponent, ModalComponent } from '../shared/ui/ui';
import { WalkDialogsComponent } from '../shared/walks/walk-dialogs.component';
import { GuidedTour } from '../core/tour/guided-tour.service';

interface NavItem {
  path: string;
  label: TKey;
  icon: string;
  perm?: Permission;
  badge?: 'alerts';
  exact?: boolean;
  /** Ancla del tutorial guiado (`data-tour`). */
  tour?: string;
}

const NAV: { heading?: TKey; tour?: string; items: NavItem[] }[] = [
  {
    items: [
      { path: '/', label: 'nav.overview', icon: 'ki-home-3', exact: true },
      { path: '/paseos', label: 'nav.liveWalks', icon: 'ki-route' },
      { path: '/lista-diaria', label: 'nav.dailyBoard', icon: 'ki-calendar-tick' },
    ],
  },
  {
    heading: 'nav.facility',
    tour: 'nav-group-facility',
    items: [
      { path: '/perros', label: 'nav.dogs', icon: 'ki-abstract-26' },
      { path: '/boxes', label: 'nav.boxes', icon: 'ki-home-2', tour: 'nav-boxes' },
      { path: '/veterinaria', label: 'nav.vet', icon: 'ki-pulse', tour: 'nav-vet' },
      { path: '/comedor', label: 'nav.dining', icon: 'ki-coffee', tour: 'nav-dining' },
      { path: '/limpieza', label: 'nav.cleaning', icon: 'ki-brush', tour: 'nav-cleaning' },
      {
        path: '/alertas',
        label: 'nav.alerts',
        icon: 'ki-notification-status',
        badge: 'alerts',
      },
      { path: '/seguimientos', label: 'nav.tracking', icon: 'ki-kanban' },
    ],
  },
  {
    heading: 'nav.management',
    tour: 'nav-group-management',
    items: [
      {
        path: '/personas',
        label: 'nav.team',
        icon: 'ki-people',
        perm: 'walk.read.all',
        tour: 'nav-team',
      },
      {
        path: '/informes',
        label: 'nav.reports',
        icon: 'ki-chart-simple',
        perm: 'reports.read',
        tour: 'nav-reports',
      },
      {
        path: '/configuracion',
        label: 'nav.settings',
        icon: 'ki-setting-2',
        perm: 'center.settings',
        tour: 'nav-settings',
      },
      {
        path: '/auditoria',
        label: 'nav.audit',
        icon: 'ki-shield-tick',
        perm: 'audit.read',
        tour: 'nav-audit',
      },
    ],
  },
  {
    items: [{ path: '/ayuda', label: 'nav.help', icon: 'ki-question-2', tour: 'nav-help' }],
  },
];

@Component({
  selector: 'cnp-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    AvatarComponent,
    ModalComponent,
    WalkDialogsComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex grow' },
  template: `
    <a
      href="#content"
      class="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >{{ 'shell.skip' | t }}</a
    >
    <!-- Sidebar -->
    <aside
      class="kt-sidebar cnp-sidebar border-e border-e-border fixed top-0 bottom-0 z-20 lg:flex flex-col items-stretch shrink-0"
      [class.hidden]="!mobileNav()"
      [class.flex]="mobileNav()"
      id="sidebar"
      data-tour="sidebar"
      [attr.aria-label]="'shell.mainNav' | t"
    >
      <div class="kt-sidebar-header flex items-center gap-2 px-5 shrink-0 h-(--header-height)">
        <img src="brand/kanimasave-mark-dark.png" alt="" class="size-9 dark:hidden" />
        <img src="brand/kanimasave-mark-light.png" alt="" class="hidden size-9 dark:block" />
        <span class="flex flex-col leading-none">
          <span class="cnp-logo text-xl text-foreground">KanimaSave</span>
          <span class="cnp-logo-sub">by CMS Group</span>
        </span>
        <button
          type="button"
          class="ms-auto kt-btn kt-btn-icon kt-btn-ghost lg:hidden"
          (click)="mobileNav.set(false)"
          [attr.aria-label]="'shell.closeMenu' | t"
        >
          <i class="ki-filled ki-cross"></i>
        </button>
      </div>
      <nav class="kt-sidebar-content flex grow shrink-0 py-4 pe-2 overflow-y-auto">
        <div class="kt-menu flex flex-col grow gap-1 ps-3 pe-1 w-full" role="list">
          @for (group of nav(); track $index) {
            @if (group.heading) {
              <div class="kt-menu-item pt-3 pb-1" [attr.data-tour]="group.tour">
                <span
                  class="kt-menu-heading uppercase text-[11px] font-semibold text-muted-foreground ps-2.5"
                  >{{ group.heading | t }}</span
                >
              </div>
            }
            @for (item of group.items; track item.path) {
              <div
                class="kt-menu-item"
                role="listitem"
                routerLinkActive="active"
                [routerLinkActiveOptions]="{ exact: !!item.exact }"
                [attr.data-tour]="item.tour"
              >
                <a
                  class="kt-menu-link flex items-center grow gap-2.5 rounded-lg border border-transparent px-2.5 py-2 hover:bg-accent/60 kt-menu-item-active:bg-primary/12 kt-menu-item-active:border-primary/30"
                  [routerLink]="item.path"
                  (click)="mobileNav.set(false)"
                >
                  <span
                    class="kt-menu-icon text-muted-foreground w-5 kt-menu-item-active:text-primary"
                    ><i class="ki-filled text-lg" [class]="item.icon"></i
                  ></span>
                  <span
                    class="kt-menu-title text-sm font-medium text-foreground kt-menu-item-active:text-primary"
                    >{{ item.label | t }}</span
                  >
                  @if (item.badge === 'alerts' && store.criticalAlerts().length) {
                    <span
                      class="ms-auto kt-badge kt-badge-sm kt-badge-destructive"
                      [attr.aria-label]="
                        'shell.seriousAlerts' | t: { count: store.criticalAlerts().length }
                      "
                      >{{ store.criticalAlerts().length }}</span
                    >
                  }
                </a>
              </div>
            }
          }
          @if (canDevReset()) {
            <!-- Solo ADMIN y si la API tiene el reinicio demo habilitado (también en producción) -->
            <div class="kt-menu-item mt-auto pt-4" role="listitem">
              <button
                type="button"
                class="kt-menu-link flex w-full items-center gap-2.5 rounded-lg border border-dashed border-amber-500/50 px-2.5 py-2 text-start hover:bg-amber-500/10"
                (click)="devResetOpen.set(true)"
                data-testid="dev-reset"
              >
                <span class="kt-menu-icon w-5 text-amber-400"
                  ><i class="ki-filled ki-arrows-circle text-lg"></i
                ></span>
                <span class="kt-menu-title text-sm font-medium text-amber-300">{{
                  'dev.reset' | t
                }}</span>
                <span class="ms-auto kt-badge kt-badge-sm kt-badge-warning kt-badge-outline"
                  >DEMO</span
                >
              </button>
            </div>
          }
        </div>
      </nav>
      <div
        class="border-t border-border p-3 text-[11px] text-muted-foreground flex items-center gap-2"
      >
        <span
          class="cnp-legend-dot"
          [class]="realtime.connected() ? 'bg-emerald-400' : 'bg-amber-400'"
        ></span>
        {{ (realtime.connected() ? 'shell.live' : 'shell.reconnecting') | t }}
        @if (store.lastUpdated(); as t) {
          <span class="ms-auto">{{ 'shell.updated' | t: { time: time(t) } }}</span>
        }
      </div>
    </aside>
    @if (mobileNav()) {
      <div
        class="fixed inset-0 z-10 bg-black/50 lg:hidden"
        (click)="mobileNav.set(false)"
        aria-hidden="true"
      ></div>
    }

    <div class="kt-wrapper flex grow flex-col min-w-0">
      <header
        class="kt-header cnp-header fixed top-0 z-10 start-0 end-0 flex items-stretch shrink-0 border-b border-border"
        id="header"
      >
        <div class="kt-container-fluid flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <button
              type="button"
              class="kt-btn kt-btn-icon kt-btn-ghost lg:hidden"
              (click)="mobileNav.set(true)"
              [attr.aria-label]="'shell.openMenu' | t"
            >
              <i class="ki-filled ki-menu text-xl"></i>
            </button>
            <!-- Selector de centro (KTUI dropdown) -->
            <div
              data-kt-dropdown="true"
              data-kt-dropdown-placement="bottom-start"
              data-tour="center-switch"
            >
              <button
                type="button"
                data-kt-dropdown-toggle="true"
                class="kt-btn kt-btn-ghost gap-2 px-2"
                [attr.aria-label]="'shell.changeCenter' | t"
              >
                <i class="ki-filled ki-geolocation-home text-primary"></i>
                <span class="text-sm font-semibold truncate max-w-[180px]">{{
                  session.center()?.centerName ?? '—'
                }}</span>
                <i class="ki-filled ki-down text-xs text-muted-foreground"></i>
              </button>
              <div data-kt-dropdown-menu="true" class="kt-dropdown-menu w-64 hidden">
                <ul class="kt-dropdown-menu-sub">
                  @for (m of session.memberships(); track m.centerId) {
                    <li>
                      <button
                        type="button"
                        class="kt-dropdown-menu-link w-full"
                        data-kt-dropdown-dismiss="true"
                        (click)="session.selectCenter(m.centerId)"
                      >
                        <i
                          class="ki-filled"
                          [class]="
                            m.centerId === session.centerId()
                              ? 'ki-check-circle text-primary'
                              : 'ki-geolocation-home'
                          "
                        ></i>
                        {{ m.centerName }}
                      </button>
                    </li>
                  }
                </ul>
              </div>
            </div>
          </div>
          <div class="hidden md:flex items-center gap-3 text-sm text-muted-foreground">
            <span class="flex items-center gap-1.5"
              ><i class="ki-filled ki-calendar"></i>{{ today() }}</span
            >
            <span class="flex items-center gap-1.5"
              ><i class="ki-filled ki-time"></i>{{ clock() }}</span
            >
          </div>
          <div class="flex items-center gap-2">
            @if (store.summary(); as s) {
              <span class="flex items-center gap-2" data-tour="header-kpis">
                <span
                  class="cnp-kpi-chip cnp-kpi-chip--green hidden sm:inline-flex"
                  [title]="'shell.dogsPresent' | t"
                  ><i class="ki-filled ki-abstract-26"></i
                  >{{ 'shell.dogsChip' | t: { count: s.dogsPresent } }}</span
                >
                <span
                  class="cnp-kpi-chip cnp-kpi-chip--teal hidden sm:inline-flex"
                  [title]="'shell.walkersNow' | t"
                  ><i class="ki-filled ki-people"></i
                  >{{ 'shell.walkersChip' | t: { count: s.activeWalkers } }}</span
                >
                <a
                  routerLink="/alertas"
                  class="cnp-kpi-chip"
                  [class]="s.criticalAlerts ? 'cnp-kpi-chip--red' : 'cnp-kpi-chip--teal'"
                  [title]="'shell.openAlerts' | t"
                >
                  <i class="ki-filled ki-notification-status"></i
                  >{{ 'shell.alertsChip' | t: { count: s.openAlerts } }}
                </a>
              </span>
            }
            <!-- Ayuda: tutorial guiado y preguntas frecuentes -->
            <div
              data-kt-dropdown="true"
              data-kt-dropdown-placement="bottom-end"
              data-tour="help-button"
            >
              <button
                type="button"
                data-kt-dropdown-toggle="true"
                class="kt-btn kt-btn-icon kt-btn-ghost relative"
                [attr.aria-label]="'help.menu' | t"
                [title]="'help.menu' | t"
                data-testid="help-menu"
              >
                <i class="ki-filled ki-question-2 text-lg"></i>
                @if (tour.shouldInvite()) {
                  <span
                    class="absolute end-1.5 top-1.5 size-2 rounded-full bg-primary animate-pulse"
                    aria-hidden="true"
                  ></span>
                }
              </button>
              <div data-kt-dropdown-menu="true" class="kt-dropdown-menu w-64 hidden">
                <div class="px-3 py-2.5 border-b border-border">
                  <div class="text-sm font-semibold">{{ 'help.menuTitle' | t }}</div>
                  <div class="text-xs text-muted-foreground">{{ 'help.menuHint' | t }}</div>
                </div>
                <ul class="kt-dropdown-menu-sub">
                  <li>
                    <button
                      type="button"
                      class="kt-dropdown-menu-link w-full"
                      data-kt-dropdown-dismiss="true"
                      data-testid="start-tour"
                      (click)="startTour()"
                    >
                      <i class="ki-filled ki-rocket text-primary"></i>{{ 'help.startTour' | t }}
                    </button>
                  </li>
                  <li>
                    <a
                      class="kt-dropdown-menu-link"
                      routerLink="/ayuda"
                      data-kt-dropdown-dismiss="true"
                      ><i class="ki-filled ki-message-question"></i>{{ 'help.faqLink' | t }}</a
                    >
                  </li>
                </ul>
              </div>
            </div>
            <!-- Usuario -->
            <div
              data-kt-dropdown="true"
              data-kt-dropdown-placement="bottom-end"
              data-tour="user-menu"
            >
              <button
                type="button"
                data-kt-dropdown-toggle="true"
                class="flex items-center gap-2 rounded-full"
                [attr.aria-label]="'shell.userMenu' | t"
              >
                <cnp-avatar
                  [src]="session.me()?.user?.photoUrl"
                  [alt]="session.displayName()"
                  [size]="34"
                  kind="person"
                />
              </button>
              <div data-kt-dropdown-menu="true" class="kt-dropdown-menu w-64 hidden">
                <div class="px-3 py-2.5 border-b border-border">
                  <div class="text-sm font-semibold">{{ session.displayName() }}</div>
                  <div class="text-xs text-muted-foreground">
                    &#64;{{ session.me()?.user?.username }} · {{ roles() }}
                  </div>
                </div>
                <ul class="kt-dropdown-menu-sub">
                  <li>
                    <a
                      class="kt-dropdown-menu-link"
                      [routerLink]="['/personas', session.me()?.user?.id]"
                      data-kt-dropdown-dismiss="true"
                      ><i class="ki-filled ki-profile-circle"></i>{{ 'shell.myProfile' | t }}</a
                    >
                  </li>
                  <li>
                    <button
                      type="button"
                      class="kt-dropdown-menu-link w-full"
                      (click)="toggleTheme()"
                    >
                      <i class="ki-filled ki-moon"></i>{{ 'shell.toggleTheme' | t }}
                    </button>
                  </li>
                  <li class="px-3 pt-2 pb-1 text-[11px] uppercase text-muted-foreground">
                    {{ 'shell.language' | t }}
                  </li>
                  @for (l of locales; track l.code) {
                    <li>
                      <button
                        type="button"
                        class="kt-dropdown-menu-link w-full"
                        [attr.aria-pressed]="i18n.locale() === l.code"
                        [attr.data-testid]="'locale-' + l.code"
                        (click)="setLocale(l.code)"
                      >
                        <i
                          class="ki-filled"
                          [class]="
                            i18n.locale() === l.code
                              ? 'ki-check-circle text-primary'
                              : 'ki-message-text'
                          "
                        ></i
                        >{{ l.label }}
                      </button>
                    </li>
                  }
                  <li>
                    <button
                      type="button"
                      class="kt-dropdown-menu-link w-full text-destructive"
                      (click)="session.logout()"
                    >
                      <i class="ki-filled ki-exit-right"></i>{{ 'shell.logout' | t }}
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </header>
      <main id="content" class="grow pt-4 pb-6" tabindex="-1">
        <div class="kt-container-fluid">
          @if (store.error(); as err) {
            <div class="kt-alert kt-alert-destructive mb-3 no-print" role="alert">
              <i class="ki-filled ki-information-2"></i>
              {{ 'shell.refreshError' | t: { error: i18n.error(err) } }}
            </div>
          }
          <router-outlet />
        </div>
      </main>
      <cnp-walk-dialogs />
    </div>

    @if (canDevReset()) {
      <cnp-modal
        [open]="devResetOpen()"
        [title]="'dev.resetTitle' | t"
        width="480px"
        (closed)="devResetOpen.set(false)"
      >
        <div class="kt-alert kt-alert-warning mb-3">
          <i class="ki-filled ki-information-2"></i>{{ 'dev.resetWarning' | t }}
        </div>
        <p class="text-sm">{{ 'dev.resetBody' | t }}</p>
        <div footer class="flex w-full justify-end gap-2">
          <button type="button" class="kt-btn kt-btn-outline" (click)="devResetOpen.set(false)">
            {{ 'common.cancel' | t }}
          </button>
          <button
            type="button"
            class="kt-btn kt-btn-primary"
            (click)="devReset()"
            data-testid="dev-reset-confirm"
          >
            <i class="ki-filled ki-arrows-circle"></i>{{ 'dev.resetConfirm' | t }}
          </button>
        </div>
      </cnp-modal>
    }
    @if (devResetting()) {
      <div
        class="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-3 bg-background/90 backdrop-blur-sm"
        role="status"
        aria-live="polite"
      >
        <span
          class="size-10 animate-spin rounded-full border-4 border-primary border-t-transparent"
          aria-hidden="true"
        ></span>
        <p class="text-base font-semibold">{{ 'dev.resetting' | t }}</p>
        <p class="text-sm text-muted-foreground">{{ 'dev.resettingHint' | t }}</p>
      </div>
    }
  `,
})
export class ShellComponent implements OnDestroy {
  readonly session = inject(Session);
  readonly store = inject(CenterStore);
  readonly realtime = inject(Realtime);
  readonly i18n = inject(I18n);
  readonly tour = inject(GuidedTour);
  readonly locales = LOCALES;
  readonly mobileNav = signal(false);
  private readonly api = inject(Api);
  /** Reinicio de datos demo: para administración y si la API lo tiene habilitado (DEMO_RESET_ENABLED). */
  private readonly isAdmin = computed(() =>
    this.session.memberships().some((m) => m.roles.includes('ADMIN')),
  );
  private readonly devResetEnabled = signal(false);
  private devResetChecked = false;
  readonly canDevReset = computed(() => this.isAdmin() && this.devResetEnabled());
  readonly devResetOpen = signal(false);
  readonly devResetting = signal(false);
  private readonly now = signal(new Date());
  private readonly timer = setInterval(() => this.now.set(new Date()), 15_000);

  readonly nav = computed(() =>
    NAV.map((g) => ({
      ...g,
      items: g.items.filter((i) => !i.perm || this.session.can(i.perm)),
    })).filter((g) => g.items.length),
  );
  readonly today = computed(() => (this.i18n.locale(), fmtToday(this.now())));
  readonly clock = computed(() => (this.i18n.locale(), fmtClock(this.now())));
  readonly roles = computed(() =>
    (this.session.center()?.roles ?? []).map((r) => this.i18n.t(`role.${r}`)).join(', '),
  );

  constructor() {
    afterNextRender(() => initKt());
    // Aviso inmediato de incidencias nuevas (p. ej. notificadas desde la app de campo).
    this.store.newAlerts$.pipe(takeUntilDestroyed()).subscribe((alerts) => {
      for (const a of alerts.filter((x) => x.kind === 'INCIDENT'))
        toast(
          this.i18n.t('shell.newIncident', { title: a.title }),
          a.severity === 'CRITICAL' || a.severity === 'HIGH' ? 'error' : 'warning',
        );
    });
    effect(() => {
      if (!this.isAdmin() || this.devResetChecked) return;
      this.devResetChecked = true;
      this.api
        .get<{ enabled: boolean }>('/dev/reset')
        .then((r) => this.devResetEnabled.set(r.enabled))
        .catch(() => (this.devResetChecked = false));
    });
  }

  time(d: Date): string {
    return fmtClock(d, true);
  }

  startTour(): void {
    void this.tour.start();
  }

  setLocale(l: Locale): void {
    this.i18n.setLocale(l);
  }

  toggleTheme(): void {
    const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
    const sw = KTThemeSwitch.getInstance();
    if (sw) sw.setMode(next);
    else {
      document.documentElement.classList.remove('dark', 'light');
      document.documentElement.classList.add(next);
    }
  }

  /**
   * Borra los datos y recarga la demo (día normal con alguna incidencia). La API lanza el seed en
   * segundo plano y devuelve un ticket; se consulta hasta que termina y entonces la API entrega una
   * sesión nueva del mismo usuario y el id nuevo del centro activo. Luego se recarga la app.
   */
  async devReset(): Promise<void> {
    this.devResetOpen.set(false);
    this.devResetting.set(true);
    try {
      const { ticket } = await this.api.post<{ ticket: string }>('/dev/reset', {
        centerId: this.session.centerId() ?? undefined,
      });
      const deadline = Date.now() + 10 * 60_000;
      let r: { status: 'running' | 'done'; centerId?: string | null };
      do {
        await new Promise((ok) => setTimeout(ok, 3000));
        try {
          r = await this.api.post('/dev/reset/claim', { ticket });
        } catch (e) {
          // Cortes de red puntuales (p. ej. el proxy) no deben abortar: se reintenta.
          if (e instanceof ApiError && e.status === 0 && Date.now() < deadline) {
            r = { status: 'running' };
            continue;
          }
          throw e;
        }
      } while (r.status === 'running' && Date.now() < deadline);
      if (r.status !== 'done') throw new Error(this.i18n.t('dev.resetTimeout'));
      if (r.centerId) this.session.selectCenter(r.centerId);
      window.location.assign('/');
    } catch (e) {
      this.devResetting.set(false);
      toast(this.i18n.error(e), 'error');
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }
}
