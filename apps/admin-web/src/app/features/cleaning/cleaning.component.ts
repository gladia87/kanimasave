import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { CleaningStatus, LocationDto } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import {
  CleaningPanelComponent,
  cleaningBadge,
  fmtDay,
} from '../../shared/cleaning/cleaning-panel.component';
import { fmtAgo } from '../../shared/format';
import { EmptyStateComponent, ModalComponent, PageHeaderComponent } from '../../shared/ui/ui';

type Scope = 'all' | 'boxes' | 'rooms';
type StatusFilter = 'all' | CleaningStatus;

/** Orden de urgencia: vencidas (más retraso primero), sin registro, hoy y al día por fecha. */
const RANK: Record<CleaningStatus, number> = { OVERDUE: 0, NEVER: 1, DUE: 2, OK: 3 };

/** Limpieza del recinto: boxes y dependencias (oficina, aseos…), con histórico y próxima fecha. */
@Component({
  selector: 'cnp-cleaning',
  imports: [
    FormsModule,
    TPipe,
    PageHeaderComponent,
    EmptyStateComponent,
    ModalComponent,
    CleaningPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'nav.cleaning' | t"
      [subtitle]="'cleaning.subtitle' | t"
      icon="ki-brush"
    >
      @if (session.can('location.write')) {
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          data-testid="cleaning-new-room"
          (click)="openNew()"
        >
          <i class="ki-filled ki-plus"></i>{{ 'cleaning.newRoom' | t }}
        </button>
      }
    </cnp-page-header>

    <div class="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <button
        type="button"
        class="cnp-stat border-red-500/40 bg-red-500/10"
        (click)="status.set('OVERDUE')"
      >
        <b class="text-xl">{{ count('OVERDUE') }}</b
        ><span class="text-xs">{{ 'cleaningStatus.OVERDUE' | t }}</span>
      </button>
      <button
        type="button"
        class="cnp-stat border-amber-500/40 bg-amber-500/10"
        (click)="status.set('DUE')"
      >
        <b class="text-xl">{{ count('DUE') }}</b
        ><span class="text-xs">{{ 'cleaningStatus.DUE' | t }}</span>
      </button>
      <button
        type="button"
        class="cnp-stat border-slate-500/40 bg-slate-500/10"
        (click)="status.set('NEVER')"
      >
        <b class="text-xl">{{ count('NEVER') }}</b
        ><span class="text-xs">{{ 'cleaningStatus.NEVER' | t }}</span>
      </button>
      <button
        type="button"
        class="cnp-stat border-emerald-500/40 bg-emerald-500/10"
        (click)="status.set('OK')"
      >
        <b class="text-xl">{{ count('OK') }}</b
        ><span class="text-xs">{{ 'cleaningStatus.OK' | t }}</span>
      </button>
    </div>

    <div class="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_400px]">
      <div class="kt-card min-w-0">
        <div class="kt-card-header flex-wrap gap-2">
          <div class="flex flex-wrap gap-1.5">
            @for (s of scopes; track s.id) {
              <button
                type="button"
                class="cnp-pill"
                [attr.aria-pressed]="scope() === s.id"
                (click)="scope.set(s.id)"
              >
                {{ s.label | t }} ({{ scopeCount(s.id) }})
              </button>
            }
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <select
              class="kt-select kt-select-sm w-40"
              [ngModel]="status()"
              (ngModelChange)="status.set($event)"
              name="status"
              [attr.aria-label]="'common.status' | t"
            >
              <option value="all">{{ 'cleaning.allStatuses' | t }}</option>
              @for (s of statuses; track s) {
                <option [value]="s">{{ 'cleaningStatus.' + s | t }}</option>
              }
            </select>
            <input
              class="kt-input kt-input-sm w-44"
              type="search"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              name="q"
              [placeholder]="'cleaning.search' | t"
              [attr.aria-label]="'cleaning.search' | t"
            />
          </div>
        </div>
        <div class="kt-card-table overflow-x-auto">
          <table class="kt-table text-sm" data-testid="cleaning-table">
            <thead>
              <tr>
                <th>{{ 'cleaning.place' | t }}</th>
                <th>{{ 'cleaning.last' | t }}</th>
                <th>{{ 'cleaning.next' | t }}</th>
                <th>{{ 'common.status' | t }}</th>
                @if (session.can('location.write')) {
                  <th class="w-0"><span class="sr-only">{{ 'common.action' | t }}</span></th>
                }
              </tr>
            </thead>
            <tbody>
              @for (l of rows(); track l.id) {
                <tr
                  class="cursor-pointer"
                  [class.bg-primary/5]="selectedId() === l.id"
                  (click)="selectedId.set(l.id)"
                >
                  <td>
                    <button
                      type="button"
                      class="flex items-center gap-2 text-start"
                      (click)="selectedId.set(l.id); $event.stopPropagation()"
                    >
                      <i
                        class="ki-filled text-lg"
                        [class]="
                          l.type === 'BOX' ? 'ki-home-2 text-cyan-400' : 'ki-office-bag text-violet-400'
                        "
                      ></i>
                      <span>
                        <span class="font-semibold">{{ l.type === 'BOX' ? ('common.boxN' | t: { code: l.code }) : l.name }}</span>
                        <span class="block text-xs text-muted-foreground">
                          {{ 'locationType.' + l.type | t }} · {{ l.code }}
                        </span>
                      </span>
                    </button>
                  </td>
                  <td class="whitespace-nowrap">{{ ago(l.cleaning?.lastCleanedAt) }}</td>
                  <td class="whitespace-nowrap">
                    {{ l.cleaning?.nextDue ? day(l.cleaning?.nextDue) : ('cleaning.asap' | t) }}
                  </td>
                  <td>
                    <span class="kt-badge kt-badge-sm" [class]="badge(l.cleaning?.status)">
                      @if (l.cleaning?.status === 'OVERDUE') {
                        <i class="ki-filled ki-brush"></i>
                      }
                      {{ 'cleaningStatus.' + (l.cleaning?.status ?? 'NEVER') | t }}
                    </span>
                  </td>
                  @if (session.can('location.write')) {
                    <td>
                      <button
                        type="button"
                        class="kt-btn kt-btn-sm kt-btn-outline whitespace-nowrap"
                        [disabled]="busy() === l.id"
                        (click)="quick(l); $event.stopPropagation()"
                      >
                        <i class="ki-filled ki-check"></i>{{ 'cleaning.cleaned' | t }}
                      </button>
                    </td>
                  }
                </tr>
              } @empty {
                <tr>
                  <td colspan="5">
                    <cnp-empty
                      [title]="'cleaning.empty' | t"
                      [text]="'common.adjustFilters' | t"
                      icon="ki-brush"
                    />
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <aside class="kt-card h-fit p-4 xl:sticky xl:top-3">
        @if (selected(); as s) {
          <div class="mb-3 flex items-start justify-between gap-2">
            <div>
              <div class="text-lg font-semibold">
                {{ s.type === 'BOX' ? ('common.boxN' | t: { code: s.code }) : s.name }}
              </div>
              <div class="text-xs text-muted-foreground">
                {{ 'locationType.' + s.type | t }} · {{ s.code }}
              </div>
            </div>
            <button
              type="button"
              class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-sm"
              (click)="selectedId.set(null)"
              [attr.aria-label]="'common.close' | t"
            >
              <i class="ki-filled ki-cross"></i>
            </button>
          </div>
          <cnp-cleaning-panel [locationId]="s.id" [limit]="10" (changed)="reload()" />
        } @else {
          <cnp-empty [title]="'cleaning.selectHint' | t" icon="ki-brush" />
        }
      </aside>
    </div>

    <cnp-modal
      [open]="newOpen()"
      [title]="'cleaning.newRoom' | t"
      width="440px"
      (closed)="newOpen.set(false)"
    >
      <form class="flex flex-col gap-3 text-sm" (ngSubmit)="createRoom()" id="new-room">
        <label class="flex flex-col gap-1"
          >{{ 'common.name' | t }}
          <input
            class="kt-input"
            required
            maxlength="80"
            [(ngModel)]="draft.name"
            name="name"
            [placeholder]="'cleaning.roomNamePlaceholder' | t"
        /></label>
        <label class="flex flex-col gap-1"
          >{{ 'cleaning.code' | t }}
          <input
            class="kt-input uppercase"
            required
            maxlength="20"
            pattern="[A-Za-z0-9._-]+"
            [(ngModel)]="draft.code"
            name="code"
            [placeholder]="'cleaning.codePlaceholder' | t"
        /></label>
        <label class="flex flex-col gap-1"
          >{{ 'cleaning.intervalDays' | t }}
          <input
            class="kt-input"
            type="number"
            min="1"
            max="365"
            [(ngModel)]="draft.days"
            name="days"
        /></label>
      </form>
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="newOpen.set(false)">
          {{ 'common.cancel' | t }}
        </button>
        <button type="submit" form="new-room" class="kt-btn kt-btn-primary" [disabled]="saving()">
          <i class="ki-filled ki-check"></i>{{ 'common.save' | t }}
        </button>
      </div>
    </cnp-modal>
  `,
})
export class CleaningComponent {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  private readonly store = inject(CenterStore);

  readonly locations = signal<LocationDto[]>([]);
  readonly scope = signal<Scope>('all');
  readonly status = signal<StatusFilter>('all');
  readonly search = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly busy = signal<string | null>(null);
  readonly newOpen = signal(false);
  readonly saving = signal(false);
  draft = { name: '', code: '', days: 7 };

  readonly scopes: { id: Scope; label: 'cleaning.scopeAll' | 'nav.boxes' | 'cleaning.rooms' }[] = [
    { id: 'all', label: 'cleaning.scopeAll' },
    { id: 'boxes', label: 'nav.boxes' },
    { id: 'rooms', label: 'cleaning.rooms' },
  ];
  readonly statuses: CleaningStatus[] = ['OVERDUE', 'DUE', 'NEVER', 'OK'];

  readonly badge = cleaningBadge;
  readonly day = fmtDay;
  readonly ago = fmtAgo;

  private readonly active = computed(() => this.locations().filter((l) => l.active));
  private readonly inScope = computed(() => {
    const s = this.scope();
    return this.active().filter((l) =>
      s === 'all' ? true : s === 'boxes' ? l.type === 'BOX' : l.type !== 'BOX',
    );
  });
  readonly rows = computed(() => {
    const st = this.status();
    const q = this.search().trim().toLowerCase();
    return this.inScope()
      .filter((l) => st === 'all' || (l.cleaning?.status ?? 'NEVER') === st)
      .filter((l) => !q || l.code.toLowerCase().includes(q) || l.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const ra = RANK[a.cleaning?.status ?? 'NEVER'];
        const rb = RANK[b.cleaning?.status ?? 'NEVER'];
        if (ra !== rb) return ra - rb;
        return (a.cleaning?.daysLeft ?? 0) - (b.cleaning?.daysLeft ?? 0);
      });
  });
  readonly selected = computed(
    () => this.active().find((l) => l.id === this.selectedId()) ?? null,
  );

  constructor() {
    effect(() => {
      this.session.centerId();
      this.store.revision();
      void this.reload();
    });
  }

  count(s: CleaningStatus): number {
    return this.inScope().filter((l) => (l.cleaning?.status ?? 'NEVER') === s).length;
  }

  scopeCount(s: Scope): number {
    const a = this.active();
    return s === 'all' ? a.length : a.filter((l) => (s === 'boxes') === (l.type === 'BOX')).length;
  }

  async reload(): Promise<void> {
    const c = this.session.centerId();
    if (!c) return;
    try {
      this.locations.set(await this.api.get<LocationDto[]>(`/centers/${c}/locations`));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  async quick(l: LocationDto): Promise<void> {
    this.busy.set(l.id);
    try {
      await this.api.post(`/locations/${l.id}/cleanings`, {});
      toast(this.i18n.t('cleaning.saved'), 'success');
      await this.reload();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.busy.set(null);
    }
  }

  openNew(): void {
    this.draft = { name: '', code: '', days: 7 };
    this.newOpen.set(true);
  }

  async createRoom(): Promise<void> {
    const c = this.session.centerId();
    const name = this.draft.name.trim();
    const code = this.draft.code.trim().toUpperCase();
    const days = Math.round(Number(this.draft.days));
    if (!c || !name || !/^[A-Z0-9._-]{1,20}$/.test(code)) {
      toast(this.i18n.t('cleaning.roomInvalid'), 'error');
      return;
    }
    this.saving.set(true);
    try {
      const loc = await this.api.post<{ id: string }>(`/centers/${c}/locations`, {
        code,
        name,
        type: 'OTHER',
        cleaningIntervalDays: days >= 1 && days <= 365 ? days : null,
      });
      this.newOpen.set(false);
      toast(this.i18n.t('cleaning.roomCreated'), 'success');
      await this.reload();
      this.scope.set('rooms');
      this.selectedId.set(loc.id);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.saving.set(false);
    }
  }
}
