import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  type OnDestroy,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { WalkReportDto } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { downloadBlob, fmtDateTime } from '../../shared/format';
import { PageHeaderComponent } from '../../shared/ui/ui';

/** Informes (§7.3.10, §9): sobre paseos CERRADOS; exportación CSV con escape de fórmulas. */
@Component({
  selector: 'cnp-reports',
  imports: [FormsModule, PageHeaderComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'reports.title' | t"
      [subtitle]="'reports.subtitle' | t"
      icon="ki-chart-simple"
    >
      <input
        type="date"
        class="kt-input w-40"
        [(ngModel)]="from"
        name="f"
        [attr.aria-label]="'person.from' | t"
      />
      <input
        type="date"
        class="kt-input w-40"
        [(ngModel)]="to"
        name="t"
        [attr.aria-label]="'reports.to' | t"
      />
      <button type="button" class="kt-btn kt-btn-outline" (click)="load()">
        {{ 'reports.apply' | t }}
      </button>
      <button type="button" class="kt-btn kt-btn-primary" (click)="csv()">
        <i class="ki-filled ki-file-down"></i>{{ 'reports.export' | t }}
      </button>
    </cnp-page-header>
    @if (report(); as r) {
      <div class="mb-3 grid grid-cols-2 gap-3 md:grid-cols-6">
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'csv.walks' | t }}</div>
          <div class="text-2xl font-bold">{{ r.totals.walks }}</div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'reports.dogsWalked' | t }}</div>
          <div class="text-2xl font-bold">{{ r.totals.dogsWalked }}</div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'reports.avg' | t }}</div>
          <div class="text-2xl font-bold">{{ r.totals.avgMinutes ?? '—' }} <small>min</small></div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'reports.median' | t }}</div>
          <div class="text-2xl font-bold">
            {{ r.totals.medianMinutes ?? '—' }} <small>min</small>
          </div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'reports.hours' | t }}</div>
          <div class="text-2xl font-bold">{{ r.totals.volunteerHours }}</div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'person.incidentsTitle' | t }}</div>
          <div class="text-2xl font-bold">{{ r.totals.incidents }}</div>
        </div>
      </div>
      <div class="grid grid-cols-1 gap-3 xl:grid-cols-[2fr_1fr]">
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'reports.byDay' | t }}</h2>
          </div>
          <div class="kt-card-content">
            <div #chart class="h-72" role="img" [attr.aria-label]="'reports.chartLabel' | t"></div>
          </div>
        </div>
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'reports.byPerson' | t }}</h2>
          </div>
          <div class="kt-card-table">
            <table class="kt-table text-sm">
              <thead>
                <tr>
                  <th>{{ 'common.person' | t }}</th>
                  <th>{{ 'csv.walks' | t }}</th>
                  <th>{{ 'reports.hoursCol' | t }}</th>
                </tr>
              </thead>
              <tbody>
                @for (w of r.byWalker; track w.userId) {
                  <tr>
                    <td>{{ w.displayName }}</td>
                    <td>{{ w.walks }}</td>
                    <td>{{ (w.minutes / 60).toFixed(1) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div class="kt-card mt-3">
        <div class="kt-card-header">
          <h2 class="kt-card-title">{{ 'reports.byDog' | t }}</h2>
        </div>
        <div class="kt-card-table overflow-x-auto">
          <table class="kt-table text-sm">
            <thead>
              <tr>
                <th>{{ 'csv.box' | t }}</th>
                <th>{{ 'common.dog' | t }}</th>
                <th>{{ 'csv.walks' | t }}</th>
                <th>{{ 'reports.avg' | t }}</th>
                <th>{{ 'reports.last' | t }}</th>
                <th>{{ 'alertKind.DAYS_WITHOUT_WALK' | t }}</th>
              </tr>
            </thead>
            <tbody>
              @for (d of r.byDog; track d.dogId) {
                <tr>
                  <td>{{ d.boxCode }}</td>
                  <td>{{ d.dogName }}</td>
                  <td>{{ d.walks }}</td>
                  <td>{{ d.avgMinutes }} min</td>
                  <td>{{ dateTime(d.lastWalkEndedAt) }}</td>
                  <td>{{ d.daysSinceLastWalk ?? '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }
  `,
})
export class ReportsComponent implements OnDestroy {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  readonly report = signal<WalkReportDto | null>(null);
  private readonly chartEl = viewChild<ElementRef<HTMLDivElement>>('chart');
  private chart: { destroy(): void } | null = null;
  from = '';
  to = '';

  constructor() {
    effect(() => {
      if (this.session.centerId()) void this.load();
    });
    effect(() => {
      const r = this.report();
      const el = this.chartEl()?.nativeElement;
      if (r && el) void this.renderChart(el, r);
    });
  }

  async load(): Promise<void> {
    try {
      const r = await this.api.get<WalkReportDto>('/reports/walks', {
        centerId: this.session.centerId(),
        from: this.from || undefined,
        to: this.to || undefined,
      });
      this.from = r.from;
      this.to = r.to;
      this.report.set(r);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  private async renderChart(el: HTMLDivElement, r: WalkReportDto): Promise<void> {
    const { default: ApexCharts } = await import('apexcharts');
    this.chart?.destroy();
    const dark = document.documentElement.classList.contains('dark');
    const chart = new ApexCharts(el, {
      chart: {
        type: 'bar',
        height: 280,
        toolbar: { show: false },
        background: 'transparent',
        foreColor: dark ? '#a0a2cb' : '#475569',
      },
      theme: { mode: dark ? 'dark' : 'light' },
      series: [{ name: this.i18n.t('csv.walks'), data: r.byDay.map((d) => d.walks) }],
      xaxis: { categories: r.byDay.map((d) => d.date.slice(5)) },
      colors: ['#f2803a'],
      plotOptions: { bar: { borderRadius: 4, columnWidth: '55%' } },
      dataLabels: { enabled: false },
      grid: { borderColor: dark ? '#262a5e' : '#e2e8f0' },
    });
    await chart.render();
    this.chart = chart;
  }

  async csv(): Promise<void> {
    const blob = await this.api.getText('/reports/walks', {
      centerId: this.session.centerId(),
      from: this.from,
      to: this.to,
      format: 'csv',
      lang: this.i18n.locale(),
    });
    downloadBlob(blob, `${this.i18n.t('csv.reportFile')}-${this.from}_${this.to}.csv`);
  }

  dateTime = fmtDateTime;

  ngOnDestroy(): void {
    this.chart?.destroy();
  }
}
