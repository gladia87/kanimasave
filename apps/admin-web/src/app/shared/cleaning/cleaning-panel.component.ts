import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { CleaningDetailDto, CleaningStatus } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtDate, fmtDateTime } from '../format';

/** Clases del distintivo de estado de limpieza. */
export function cleaningBadge(s: CleaningStatus | null | undefined): string {
  switch (s) {
    case 'OVERDUE':
      return 'kt-badge-destructive';
    case 'DUE':
    case 'NEVER':
      return 'kt-badge-warning';
    default:
      return 'kt-badge-success';
  }
}

/** Fecha local `YYYY-MM-DD` → texto corto (mediodía UTC para no cambiar de día al formatear). */
export const fmtDay = (d: string | null | undefined) => (d ? fmtDate(`${d}T12:00:00Z`) : '—');

/**
 * Limpieza de un box o dependencia: estado, próxima fecha, intervalo, registro y histórico.
 * Se usa en la ficha del box y en la sección «Limpieza» del recinto.
 */
@Component({
  selector: 'cnp-cleaning-panel',
  imports: [FormsModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (detail(); as d) {
      <div class="flex flex-col gap-3" data-testid="cleaning-panel">
        <div class="flex items-center justify-between gap-2">
          <div class="cnp-section-title">
            <i class="ki-filled ki-brush"></i>{{ 'cleaning.title' | t }}
          </div>
          <span class="kt-badge kt-badge-sm" [class]="badge(d.summary.status)">
            {{ 'cleaningStatus.' + d.summary.status | t }}
          </span>
        </div>

        <div class="grid grid-cols-2 gap-2 text-sm">
          <div class="rounded-lg border border-border p-2">
            <div class="text-xs text-muted-foreground">{{ 'cleaning.last' | t }}</div>
            <div class="font-semibold">{{ dateTime(d.summary.lastCleanedAt) }}</div>
          </div>
          <div
            class="rounded-lg border p-2"
            [class]="
              d.summary.status === 'OVERDUE'
                ? 'border-red-500/50 bg-red-500/10'
                : d.summary.status === 'OK'
                  ? 'border-border'
                  : 'border-amber-500/50 bg-amber-500/10'
            "
          >
            <div class="text-xs text-muted-foreground">{{ 'cleaning.next' | t }}</div>
            <div class="font-semibold" data-testid="cleaning-next">
              {{ d.summary.nextDue ? day(d.summary.nextDue) : ('cleaning.asap' | t) }}
            </div>
            @if (d.summary.daysLeft !== null) {
              <div class="text-xs text-muted-foreground">
                {{ dueText(d.summary.daysLeft) }}
              </div>
            }
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <i class="ki-filled ki-calendar"></i>
          @if (editingInterval()) {
            <input
              type="number"
              min="1"
              max="365"
              class="kt-input kt-input-sm w-20"
              [(ngModel)]="intervalDraft"
              name="interval"
              [attr.aria-label]="'cleaning.intervalDays' | t"
            />
            <span>{{ 'cleaning.days' | t }}</span>
            <button type="button" class="kt-btn kt-btn-sm kt-btn-primary" (click)="saveInterval()">
              {{ 'common.save' | t }}
            </button>
            @if (d.summary.intervalDays !== null) {
              <button type="button" class="kt-btn kt-btn-sm kt-btn-ghost" (click)="resetInterval()">
                {{ 'cleaning.useCenterDefault' | t }}
              </button>
            }
            <button
              type="button"
              class="kt-btn kt-btn-sm kt-btn-ghost"
              (click)="editingInterval.set(false)"
            >
              {{ 'common.cancel' | t }}
            </button>
          } @else {
            <span>
              {{ 'cleaning.every' | t: { count: d.summary.effectiveIntervalDays } }}
              @if (d.summary.intervalDays === null) {
                · {{ 'cleaning.centerDefault' | t }}
              }
            </span>
            @if (canWrite()) {
              <button
                type="button"
                class="text-primary hover:underline"
                (click)="startInterval(d.summary.effectiveIntervalDays)"
              >
                {{ 'common.edit' | t }}
              </button>
            }
          }
        </div>

        @if (canWrite()) {
          @if (registering()) {
            <form class="flex flex-col gap-2 rounded-lg border border-border p-2" (ngSubmit)="register()">
              <label class="flex flex-col gap-1 text-xs"
                >{{ 'cleaning.when' | t }}
                <input
                  type="datetime-local"
                  class="kt-input kt-input-sm"
                  [(ngModel)]="when"
                  name="when"
                  [max]="maxWhen"
              /></label>
              <label class="flex flex-col gap-1 text-xs"
                >{{ 'cleaning.note' | t }}
                <input
                  type="text"
                  class="kt-input kt-input-sm"
                  maxlength="500"
                  [(ngModel)]="note"
                  name="note"
                  [placeholder]="'cleaning.notePlaceholder' | t"
              /></label>
              <div class="flex justify-end gap-2">
                <button
                  type="button"
                  class="kt-btn kt-btn-sm kt-btn-ghost"
                  (click)="registering.set(false)"
                >
                  {{ 'common.cancel' | t }}
                </button>
                <button type="submit" class="kt-btn kt-btn-sm kt-btn-primary" [disabled]="busy()">
                  <i class="ki-filled ki-check"></i>{{ 'cleaning.save' | t }}
                </button>
              </div>
            </form>
          } @else {
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="kt-btn kt-btn-primary justify-center"
                data-testid="cleaning-now"
                [disabled]="busy()"
                (click)="quick()"
              >
                <i class="ki-filled ki-brush"></i>{{ 'cleaning.cleanedNow' | t }}
              </button>
              <button
                type="button"
                class="kt-btn kt-btn-outline justify-center"
                (click)="openForm()"
              >
                <i class="ki-filled ki-notepad-edit"></i>{{ 'cleaning.withDetails' | t }}
              </button>
            </div>
          }
        }

        <div>
          <div class="mb-1 text-xs font-semibold uppercase text-muted-foreground">
            {{ 'cleaning.history' | t }}
          </div>
          <ul class="flex flex-col gap-1" data-testid="cleaning-history">
            @for (r of visibleRecords(); track r.id) {
              <li class="flex items-start gap-2 rounded-md border border-border px-2 py-1.5 text-xs">
                <i class="ki-filled ki-check-circle mt-0.5 text-emerald-400"></i>
                <div class="min-w-0 grow">
                  <div class="font-medium">{{ dateTime(r.cleanedAt) }}</div>
                  <div class="text-muted-foreground">
                    {{ r.cleanedBy?.displayName ?? '—' }}
                    @if (r.note) {
                      · {{ r.note }}
                    }
                  </div>
                </div>
                @if (canWrite()) {
                  @if (confirmDelete() === r.id) {
                    <span class="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        class="kt-btn kt-btn-xs kt-btn-destructive"
                        (click)="remove(r.id)"
                      >
                        {{ 'cleaning.delete' | t }}
                      </button>
                      <button
                        type="button"
                        class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-xs"
                        [attr.aria-label]="'common.cancel' | t"
                        (click)="confirmDelete.set(null)"
                      >
                        <i class="ki-filled ki-cross"></i>
                      </button>
                    </span>
                  } @else {
                    <button
                      type="button"
                      class="kt-btn kt-btn-icon kt-btn-ghost kt-btn-xs"
                      [attr.aria-label]="'cleaning.delete' | t"
                      [title]="'cleaning.delete' | t"
                      (click)="confirmDelete.set(r.id)"
                    >
                      <i class="ki-filled ki-trash"></i>
                    </button>
                  }
                }
              </li>
            } @empty {
              <li class="text-xs text-muted-foreground">{{ 'cleaning.noHistory' | t }}</li>
            }
          </ul>
          @if (d.records.length > visibleRecords().length) {
            <button
              type="button"
              class="mt-1 text-xs text-primary hover:underline"
              (click)="showAll.set(true)"
            >
              {{ 'cleaning.showAll' | t: { count: d.records.length } }}
            </button>
          }
        </div>
      </div>
    } @else {
      <p class="text-xs text-muted-foreground">{{ 'common.loading' | t }}</p>
    }
  `,
})
export class CleaningPanelComponent {
  readonly locationId = input.required<string>();
  /** Máximo de registros visibles antes de «ver todo». */
  readonly limit = input(5);
  readonly changed = output<CleaningDetailDto>();

  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  private readonly store = inject(CenterStore);
  readonly session = inject(Session);

  readonly detail = signal<CleaningDetailDto | null>(null);
  readonly busy = signal(false);
  readonly registering = signal(false);
  readonly editingInterval = signal(false);
  readonly showAll = signal(false);
  readonly confirmDelete = signal<string | null>(null);
  readonly canWrite = computed(() => this.session.can('location.write'));
  readonly visibleRecords = computed(() => {
    const r = this.detail()?.records ?? [];
    return this.showAll() ? r : r.slice(0, this.limit());
  });

  when = '';
  note = '';
  intervalDraft = 7;
  maxWhen = '';

  readonly badge = cleaningBadge;
  readonly day = fmtDay;
  readonly dateTime = fmtDateTime;

  constructor() {
    effect(() => {
      const id = this.locationId();
      this.store.revision();
      this.showAll.set(false);
      void this.load(id);
    });
  }

  private async load(id: string): Promise<void> {
    try {
      const d = await this.api.get<CleaningDetailDto>(`/locations/${id}/cleanings`);
      if (id === this.locationId()) this.detail.set(d);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  dueText(days: number): string {
    if (days === 0) return this.i18n.t('cleaning.dueToday');
    return days > 0
      ? this.i18n.t('cleaning.inDays', { count: days })
      : this.i18n.t('cleaning.lateDays', { count: -days });
  }

  private apply(d: CleaningDetailDto): void {
    this.detail.set(d);
    this.changed.emit(d);
  }

  async quick(): Promise<void> {
    await this.post({});
  }

  openForm(): void {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
    this.maxWhen = local.toISOString().slice(0, 16);
    this.when = this.maxWhen;
    this.note = '';
    this.registering.set(true);
  }

  async register(): Promise<void> {
    const ok = await this.post({
      cleanedAt: this.when ? new Date(this.when).toISOString() : undefined,
      note: this.note.trim() || undefined,
    });
    if (ok) this.registering.set(false);
  }

  private async post(body: { cleanedAt?: string; note?: string }): Promise<boolean> {
    this.busy.set(true);
    try {
      this.apply(
        await this.api.post<CleaningDetailDto>(`/locations/${this.locationId()}/cleanings`, body),
      );
      toast(this.i18n.t('cleaning.saved'), 'success');
      return true;
    } catch (e) {
      toast(this.i18n.error(e), 'error');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  async remove(id: string): Promise<void> {
    this.confirmDelete.set(null);
    try {
      this.apply(await this.api.delete<CleaningDetailDto>(`/cleanings/${id}`));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  startInterval(current: number): void {
    this.intervalDraft = current;
    this.editingInterval.set(true);
  }

  async saveInterval(): Promise<void> {
    const n = Math.round(Number(this.intervalDraft));
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      toast(this.i18n.t('cleaning.intervalInvalid'), 'error');
      return;
    }
    await this.patchInterval(n);
  }

  async resetInterval(): Promise<void> {
    await this.patchInterval(null);
  }

  private async patchInterval(value: number | null): Promise<void> {
    try {
      await this.api.patch(`/locations/${this.locationId()}`, { cleaningIntervalDays: value });
      this.editingInterval.set(false);
      await this.load(this.locationId());
      const d = this.detail();
      if (d) this.changed.emit(d);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }
}
