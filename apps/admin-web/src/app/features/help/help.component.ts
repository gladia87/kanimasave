import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { I18n, TPipe, type TKey } from '../../core/i18n/i18n.service';
import { Session } from '../../core/session.service';
import { GuidedTour } from '../../core/tour/guided-tour.service';
import {
  TOUR_STEPS,
  availableModules,
  selectTourSteps,
  type TourModule,
} from '../../core/tour/tour-steps';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui/ui';
import { FAQ, FAQ_CATEGORIES, FAQ_ICONS, type FaqCategory, normalize } from './faq';

const MODULE_ICONS: Record<TourModule, string> = {
  basics: 'ki-rocket',
  overview: 'ki-home-3',
  walks: 'ki-route',
  dogs: 'ki-abstract-26',
  alerts: 'ki-notification-status',
  facility: 'ki-home-2',
  management: 'ki-setting-2',
};

/** Centro de ayuda: lanza el tutorial guiado (completo o por área) y muestra las FAQ. */
@Component({
  selector: 'cnp-help',
  imports: [FormsModule, RouterLink, PageHeaderComponent, EmptyStateComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'help.title' | t"
      [subtitle]="'help.subtitle' | t"
      icon="ki-question-2"
    >
      <button
        type="button"
        class="kt-btn kt-btn-primary"
        (click)="start()"
        data-testid="help-start-tour"
      >
        <i class="ki-filled ki-rocket"></i>{{ 'help.startTour' | t }}
      </button>
    </cnp-page-header>

    <!-- Recorrido completo -->
    <section class="kt-card mb-4 overflow-hidden border-primary/40" aria-labelledby="help-hero">
      <div class="flex flex-col gap-4 p-5 md:flex-row md:items-center">
        <span
          class="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary"
          ><i class="ki-filled ki-teacher text-3xl"></i
        ></span>
        <div class="min-w-0 grow">
          <h2 id="help-hero" class="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {{ 'help.heroTitle' | t }}
            <span class="kt-badge kt-badge-sm kt-badge-outline kt-badge-primary">{{
              'help.stepsCount' | t: { count: fullSteps() }
            }}</span>
          </h2>
          <p class="mt-1 max-w-3xl text-sm text-muted-foreground">{{ 'help.heroText' | t }}</p>
          @if (tour.seen()) {
            <p class="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
              <i class="ki-filled ki-check-circle"></i>{{ 'help.heroDone' | t }}
            </p>
          }
        </div>
        <button type="button" class="kt-btn kt-btn-primary shrink-0" (click)="start()">
          <i class="ki-filled" [class]="tour.seen() ? 'ki-arrows-circle' : 'ki-rocket'"></i
          >{{ (tour.seen() ? 'help.restartTour' : 'help.startTour') | t }}
        </button>
      </div>
    </section>

    <!-- Guías por área -->
    <section class="mb-4" aria-labelledby="help-guides">
      <div class="mb-2">
        <h2 id="help-guides" class="cnp-section-title text-base">
          <i class="ki-filled ki-book-open text-primary"></i>{{ 'help.guidesTitle' | t }}
        </h2>
        <p class="text-xs text-muted-foreground">{{ 'help.guidesHint' | t }}</p>
      </div>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        @for (g of guides(); track g.module) {
          <article class="kt-card flex flex-col gap-3 p-4" [attr.data-testid]="'guide-' + g.module">
            <div class="flex items-start gap-3">
              <span
                class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                ><i class="ki-filled text-xl" [class]="g.icon"></i
              ></span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold">{{ g.title }}</h3>
                <p class="text-xs text-muted-foreground">{{ g.text }}</p>
              </div>
            </div>
            <div class="mt-auto flex items-center gap-2">
              <span class="text-xs text-muted-foreground">{{
                'help.stepsCount' | t: { count: g.steps }
              }}</span>
              @if (g.route) {
                <a
                  class="kt-btn kt-btn-ghost kt-btn-sm ms-auto"
                  [routerLink]="g.route"
                  [attr.aria-label]="'help.goTo' | t: { name: g.title }"
                  ><i class="ki-filled ki-arrow-right"></i
                ></a>
              }
              <button
                type="button"
                class="kt-btn kt-btn-outline kt-btn-sm"
                [class.ms-auto]="!g.route"
                (click)="start(g.module)"
              >
                <i class="ki-filled ki-eye"></i>{{ 'help.showMe' | t }}
              </button>
            </div>
          </article>
        }
      </div>
    </section>

    <!-- Preguntas frecuentes -->
    <section class="kt-card mb-4" aria-labelledby="help-faq">
      <div class="kt-card-header flex-wrap gap-2">
        <h2 id="help-faq" class="kt-card-title flex items-center gap-2">
          <i class="ki-filled ki-message-question text-primary"></i>{{ 'help.faqTitle' | t }}
        </h2>
        <div class="kt-input w-full sm:w-80">
          <i class="ki-filled ki-magnifier"></i
          ><input
            type="search"
            [placeholder]="'help.faqSearchPlaceholder' | t"
            [ngModel]="query()"
            (ngModelChange)="query.set($event)"
            [attr.aria-label]="'help.faqSearch' | t"
            data-testid="faq-search"
          />
        </div>
      </div>
      <div class="kt-card-content flex flex-col gap-3">
        <div class="flex flex-wrap gap-2" role="toolbar" [attr.aria-label]="'help.faqFilters' | t">
          <button
            type="button"
            class="cnp-pill"
            [attr.aria-pressed]="category() === null"
            (click)="category.set(null)"
          >
            {{ 'help.faqAll' | t: { count: faq.length } }}
          </button>
          @for (c of categories; track c) {
            <button
              type="button"
              class="cnp-pill"
              [attr.aria-pressed]="category() === c"
              (click)="category.set(c)"
            >
              <i class="ki-filled" [class]="icons[c]"></i>{{ 'faqCat.' + c | t }}
            </button>
          }
        </div>

        <div class="flex flex-col gap-2" aria-live="polite">
          @for (item of visibleFaq(); track item.id) {
            <details
              class="group rounded-xl border border-border bg-background/40 open:border-primary/40 open:bg-primary/5"
              [attr.data-testid]="'faq-' + item.id"
            >
              <summary
                class="flex cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium hover:bg-accent/50 [&::-webkit-details-marker]:hidden"
              >
                <i class="ki-filled text-base text-muted-foreground" [class]="icons[item.cat]"></i>
                <span class="grow">{{ item.question }}</span>
                <i
                  class="ki-filled ki-down text-xs text-muted-foreground transition-transform group-open:rotate-180"
                ></i>
              </summary>
              <div
                class="flex flex-col gap-2 px-4 pb-4 ps-11 text-sm leading-relaxed text-muted-foreground"
              >
                <p>{{ item.answer }}</p>
                @if (item.link) {
                  <a
                    class="kt-btn kt-btn-ghost kt-btn-sm self-start text-primary"
                    [routerLink]="item.link.path"
                    ><i class="ki-filled ki-arrow-right"></i
                    >{{ 'help.goTo' | t: { name: (item.link.label | t) } }}</a
                  >
                }
              </div>
            </details>
          } @empty {
            <cnp-empty
              [title]="'help.faqEmpty' | t"
              [text]="'help.faqEmptyHint' | t"
              icon="ki-message-question"
            />
          }
        </div>
      </div>
    </section>

    <!-- Contacto -->
    <section class="kt-card flex flex-row items-start gap-3 p-4" aria-labelledby="help-contact">
      <span
        class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
        ><i class="ki-filled ki-messages text-xl"></i
      ></span>
      <div>
        <h2 id="help-contact" class="text-sm font-semibold">{{ 'help.contactTitle' | t }}</h2>
        <p class="text-sm text-muted-foreground">{{ 'help.contactText' | t }}</p>
      </div>
    </section>
  `,
})
export class HelpComponent {
  readonly tour = inject(GuidedTour);
  private readonly i18n = inject(I18n);
  private readonly session = inject(Session);

  readonly faq = FAQ;
  readonly categories = FAQ_CATEGORIES;
  readonly icons = FAQ_ICONS;
  readonly query = signal('');
  readonly category = signal<FaqCategory | null>(null);

  private readonly can = (p: Parameters<Session['can']>[0]) => this.session.can(p);

  readonly fullSteps = computed(
    () => (this.session.permissions(), selectTourSteps(this.can).length),
  );

  readonly guides = computed(() => {
    this.i18n.locale();
    this.session.permissions();
    return availableModules(this.can).map((module) => ({
      module,
      icon: MODULE_ICONS[module],
      title: this.i18n.t(`tour.module.${module}.title` as TKey),
      text: this.i18n.t(`tour.module.${module}.text` as TKey),
      steps: selectTourSteps(this.can, module).length,
      route: TOUR_STEPS.find((s) => s.module === module && s.route && s.route !== '/')?.route,
    }));
  });

  /** FAQ traducidas y filtradas por categoría y texto (sin distinguir tildes ni mayúsculas). */
  readonly visibleFaq = computed(() => {
    this.i18n.locale();
    const q = normalize(this.query());
    const cat = this.category();
    return FAQ.filter((f) => !cat || f.cat === cat)
      .map((f) => ({
        ...f,
        question: this.i18n.t(`faq.${f.id}.q` as TKey),
        answer: this.i18n.t(`faq.${f.id}.a` as TKey),
      }))
      .filter((f) => !q || normalize(`${f.question} ${f.answer}`).includes(q));
  });

  start(module?: TourModule): void {
    void this.tour.start(module);
  }
}
