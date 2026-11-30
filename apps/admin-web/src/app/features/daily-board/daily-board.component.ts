import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  WALK_AGE_HEX,
  toCsv,
  type DailyBoardDto,
  type DailyBoardItemDto,
  type WalkGroupDto,
} from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { downloadBlob } from '../../shared/format';
import {
  AvatarComponent,
  EmptyStateComponent,
  PageHeaderComponent,
  StateBadgeComponent,
  WalkAgeComponent,
} from '../../shared/ui/ui';
import { WalkDialogs } from '../../shared/walks/walk-dialogs.component';

/**
 * Lista diaria (§7.3.3): elemento central de operación. Box + nombre, prioridad AP y días sin
 * paseo con colores del centro, chips de restricciones, inicio de paseo individual o en grupo.
 */
@Component({
  selector: 'cnp-daily-board',
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    AvatarComponent,
    WalkAgeComponent,
    StateBadgeComponent,
    EmptyStateComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header [title]="'nav.dailyBoard' | t" [subtitle]="subtitle()" icon="ki-calendar-tick">
      <input
        type="date"
        class="kt-input w-40"
        [ngModel]="date()"
        (ngModelChange)="date.set($event)"
        [attr.aria-label]="'common.date' | t"
      />
      <button type="button" class="kt-btn kt-btn-outline" (click)="print()">
        <i class="ki-filled ki-printer"></i>{{ 'common.print' | t }}
      </button>
      <button type="button" class="kt-btn kt-btn-outline" (click)="exportCsv()">
        <i class="ki-filled ki-file-down"></i>CSV
      </button>
    </cnp-page-header>

    @if (board(); as b) {
      <div class="mb-3 grid grid-cols-2 gap-3 md:grid-cols-5">
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'board.present' | t }}</div>
          <div class="text-xl font-bold">{{ b.totals.total }}</div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'dash.kpiWalkedToday' | t }}</div>
          <div class="text-xl font-bold text-emerald-400">{{ b.totals.walkedToday }}</div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'sceneState.ON_WALK' | t }}</div>
          <div class="text-xl font-bold text-cyan-300">{{ b.totals.onWalk }}</div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'board.pending' | t }}</div>
          <div class="text-xl font-bold text-amber-300">{{ b.totals.pending }}</div>
        </div>
        <div class="kt-card p-3">
          <div class="text-xs text-muted-foreground">{{ 'board.earlyPending' | t }}</div>
          <div class="text-xl font-bold text-red-300">{{ b.totals.earlyWalk }}</div>
        </div>
      </div>
    }

    <div class="kt-card">
      <div class="kt-card-header flex-wrap gap-2 no-print">
        <div class="flex flex-wrap items-center gap-2" data-tour="board-filters">
          <div class="kt-input w-64">
            <i class="ki-filled ki-magnifier"></i
            ><input
              type="search"
              [placeholder]="'board.searchPlaceholder' | t"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              [attr.aria-label]="'common.search' | t"
            />
          </div>
          <button
            type="button"
            class="cnp-pill"
            [attr.aria-pressed]="onlyPending()"
            (click)="onlyPending.set(!onlyPending())"
          >
            <i class="ki-filled ki-time"></i>{{ 'board.onlyPending' | t }}
          </button>
          <button
            type="button"
            class="cnp-pill"
            [attr.aria-pressed]="onlyEarly()"
            (click)="onlyEarly.set(!onlyEarly())"
          >
            <i class="ki-filled ki-drop"></i>{{ 'common.ap' | t }}
          </button>
        </div>
        <div class="flex items-center gap-3 text-xs">
          <span class="font-medium">{{ 'board.daysOut' | t }}</span>
          @for (band of bands(); track band.minDays) {
            <span class="flex items-center gap-1"
              ><span class="cnp-legend-dot" [style.background]="hex(band.color)"></span
              >{{ ($last ? 'board.bandLast' : 'board.band') | t: { days: band.minDays } }}</span
            >
          }
        </div>
        @if (selected().size > 0 && session.can('walk.write')) {
          <button
            type="button"
            class="kt-btn kt-btn-primary"
            (click)="startSelected()"
            data-testid="start-group"
          >
            <i class="ki-filled ki-route"></i
            >{{ 'board.startGroup' | t: { count: selected().size } }}
          </button>
        }
      </div>
      <div class="kt-card-table overflow-x-auto">
        <table
          class="kt-table print-table"
          [attr.aria-label]="'board.tableLabel' | t"
          data-tour="board-table"
        >
          <thead>
            <tr>
              <th class="w-10 no-print">
                <span class="sr-only">{{ 'common.select' | t }}</span>
              </th>
              <th class="w-12">#</th>
              <th>{{ 'board.colDog' | t }}</th>
              <th>{{ 'board.colLastWalk' | t }}</th>
              <th>{{ 'board.colFlags' | t }}</th>
              <th>{{ 'common.status' | t }}</th>
              <th class="text-end no-print">{{ 'common.action' | t }}</th>
            </tr>
          </thead>
          <tbody>
            @for (d of rows(); track d.id) {
              <tr [class.opacity-60]="d.status !== 'PRESENT'">
                <td class="no-print">
                  @if (selectable(d)) {
                    <input
                      type="checkbox"
                      class="kt-checkbox kt-checkbox-sm"
                      [checked]="selected().has(d.id)"
                      (change)="toggle(d.id)"
                      [attr.aria-label]="'board.selectDog' | t: { name: d.name }"
                    />
                  }
                </td>
                <td class="text-muted-foreground">{{ d.priorityRank }}</td>
                <td>
                  <a
                    class="flex items-center gap-2.5 hover:text-primary"
                    [routerLink]="['/perros', d.id]"
                  >
                    <cnp-avatar [src]="d.photoUrl" [alt]="d.name" [size]="36" />
                    <span
                      ><span class="font-semibold">{{ d.boxCode ?? '—' }}</span> · {{ d.name }}
                      @if (d.externalCode) {
                        <span class="block text-xs text-muted-foreground">{{
                          d.externalCode
                        }}</span>
                      }
                    </span>
                  </a>
                </td>
                <td><cnp-walk-age [age]="d.walkAge" /></td>
                <td>
                  <div class="flex flex-wrap gap-1">
                    @if (d.needsEarlyWalk) {
                      <span
                        class="kt-badge kt-badge-sm kt-badge-destructive kt-badge-outline"
                        [title]="'board.apTitle' | t"
                        ><i class="ki-filled ki-drop"></i>{{ 'common.ap' | t }}</span
                      >
                    }
                    @if (d.isGpp) {
                      <span class="kt-badge kt-badge-sm kt-badge-warning kt-badge-outline"
                        ><i class="ki-filled ki-shield-cross"></i>{{ 'common.gpp' | t }}</span
                      >
                    }
                    @if (d.flags.hasRestrictions) {
                      <span class="kt-badge kt-badge-sm kt-badge-info kt-badge-outline"
                        ><i class="ki-filled ki-lock-2"></i>{{ 'common.restriction' | t }}</span
                      >
                    }
                    @if (d.flags.hasPendingVetNotice) {
                      <span class="kt-badge kt-badge-sm kt-badge-warning kt-badge-outline"
                        ><i class="ki-filled ki-pulse"></i>{{ 'common.vetShort' | t }}</span
                      >
                    }
                    @if (d.flags.needsCodeReview) {
                      <span
                        class="kt-badge kt-badge-sm kt-badge-secondary kt-badge-outline"
                        [title]="'board.codeReviewTitle' | t"
                        ><i class="ki-filled ki-barcode"></i>{{ 'common.codeReview' | t }}</span
                      >
                    }
                  </div>
                </td>
                <td><cnp-state-badge [state]="d.sceneState" /></td>
                <td class="text-end no-print">
                  @if (d.activeWalkId) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-sm kt-btn-outline"
                      (click)="finish(d.activeWalkId)"
                    >
                      {{ 'common.finish' | t }}
                    </button>
                  } @else if (selectable(d)) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-sm kt-btn-primary"
                      (click)="start(d)"
                      [attr.data-testid]="'start-' + d.id"
                    >
                      <i class="ki-filled ki-route"></i>{{ 'common.start' | t }}
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="7">
                  <cnp-empty [title]="'common.noResults' | t" [text]="'common.adjustFilters' | t" />
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class DailyBoardComponent {
  private readonly api = inject(Api);
  readonly session = inject(Session);
  private readonly store = inject(CenterStore);
  private readonly dialogs = inject(WalkDialogs);
  private readonly i18n = inject(I18n);
  readonly board = signal<DailyBoardDto | null>(null);
  readonly date = signal<string>('');
  readonly search = signal('');
  readonly onlyPending = signal(false);
  readonly onlyEarly = signal(false);
  readonly selected = signal(new Set<string>());

  readonly bands = computed(() => this.board()?.settings.walkAgeBands ?? []);
  readonly subtitle = computed(() => {
    const b = this.board();
    return b
      ? this.i18n.t('board.subtitle', { date: b.date, tz: b.timezone })
      : this.i18n.t('common.loading');
  });
  readonly rows = computed(() => {
    const q = this.search().trim().toLocaleLowerCase('es');
    return (this.board()?.items ?? []).filter((d) => {
      if (
        q &&
        !`${d.name} ${d.boxCode ?? ''} ${d.externalCode ?? ''}`.toLocaleLowerCase('es').includes(q)
      )
        return false;
      if (this.onlyPending() && (d.walkAge.days === 0 || d.activeWalkId || d.status !== 'PRESENT'))
        return false;
      if (this.onlyEarly() && !d.needsEarlyWalk) return false;
      return true;
    });
  });

  constructor() {
    effect(() => {
      const centerId = this.session.centerId();
      this.store.revision();
      this.dialogs.changed();
      const date = this.date();
      if (centerId) void this.load(centerId, date);
    });
  }

  private async load(centerId: string, date: string): Promise<void> {
    try {
      const b = await this.api.get<DailyBoardDto>(`/centers/${centerId}/daily-board`, {
        date: date || undefined,
      });
      this.board.set(b);
      if (!this.date()) this.date.set(b.date);
      const valid = new Set(b.items.filter((i) => this.selectable(i)).map((i) => i.id));
      this.selected.update((s) => new Set([...s].filter((id) => valid.has(id))));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  selectable(d: DailyBoardItemDto): boolean {
    return d.status === 'PRESENT' && !d.activeWalkId && this.session.can('walk.write');
  }

  toggle(id: string): void {
    this.selected.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else if (n.size < 4) n.add(id);
      else toast(this.i18n.t('board.max4'), 'warning');
      return n;
    });
  }

  start(d: DailyBoardItemDto): void {
    this.dialogs.openStart([
      { id: d.id, name: d.name, boxCode: d.boxCode, photoUrl: d.photoUrl, isGpp: d.isGpp },
    ]);
  }

  startSelected(): void {
    const items = (this.board()?.items ?? []).filter((i) => this.selected().has(i.id));
    this.dialogs.openStart(
      items.map((d) => ({
        id: d.id,
        name: d.name,
        boxCode: d.boxCode,
        photoUrl: d.photoUrl,
        isGpp: d.isGpp,
      })),
    );
    this.selected.set(new Set());
  }

  async finish(walkId: string): Promise<void> {
    // El estado compartido puede no haberse refrescado aún tras iniciar: se consulta a la API.
    const cached = this.store.activeWalks().find((x) => x.id === walkId);
    try {
      const w = cached ?? (await this.api.get<WalkGroupDto>(`/walks/${walkId}`));
      this.dialogs.openComplete(w);
    } catch {
      toast(this.i18n.t('walk.notVisible'), 'warning');
    }
  }

  hex(c: string): string {
    return WALK_AGE_HEX[c as keyof typeof WALK_AGE_HEX] ?? '#94a3b8';
  }

  print(): void {
    window.print();
  }

  exportCsv(): void {
    const b = this.board();
    if (!b) return;
    const csv = toCsv(
      [
        this.i18n.t('csv.priority'),
        this.i18n.t('csv.box'),
        this.i18n.t('common.dog'),
        this.i18n.t('csv.code'),
        this.i18n.t('alertKind.DAYS_WITHOUT_WALK'),
        this.i18n.t('common.ap'),
        this.i18n.t('common.gpp'),
        this.i18n.t('common.restriction'),
        this.i18n.t('common.status'),
      ],
      this.rows().map((d) => [
        d.priorityRank,
        d.boxCode,
        d.name,
        d.externalCode,
        d.walkAge.days ?? this.i18n.t('age.none'),
        d.needsEarlyWalk ? this.i18n.t('relieved.YES') : '',
        d.isGpp ? this.i18n.t('relieved.YES') : '',
        d.flags.hasRestrictions ? this.i18n.t('relieved.YES') : '',
        this.i18n.t(`sceneState.${d.sceneState}`),
      ]),
    );
    downloadBlob(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `${this.i18n.t('csv.dailyFile')}-${b.date}.csv`,
    );
  }
}
