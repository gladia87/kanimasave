import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  WALK_AGE_HEX,
  type CenterDto,
  type CenterSettings,
  type LocationDto,
  type RegistrationRequestDto,
  type Role,
} from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtDateTime } from '../../shared/format';
import { PageHeaderComponent } from '../../shared/ui/ui';

interface Device {
  id: string;
  label: string;
  kiosk: boolean;
  status: string;
  lastSeenAt: string | null;
}

/** Configuración (§7.3.9): umbrales de colores, duración objetivo, ubicaciones, dispositivos y solicitudes de alta. */
@Component({
  selector: 'cnp-settings',
  imports: [FormsModule, PageHeaderComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'settings.title' | t"
      [subtitle]="center()?.name ?? ''"
      icon="ki-setting-2"
    />
    <div class="grid grid-cols-1 gap-3 xl:grid-cols-2">
      @if (settings(); as s) {
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'settings.ageTitle' | t }}</h2>
          </div>
          <div class="kt-card-content flex flex-col gap-2">
            @for (b of s.walkAgeBands; track $index) {
              <div class="flex items-center gap-2">
                <span class="cnp-legend-dot size-4" [style.background]="hex(b.color)"></span>
                <label class="text-sm"
                  >{{ 'settings.from' | t }}
                  <input
                    type="number"
                    min="1"
                    class="kt-input kt-input-sm w-20"
                    [(ngModel)]="b.minDays"
                    [name]="'d' + $index"
                  />
                  {{ 'settings.days' | t }}</label
                >
                <select
                  class="kt-select kt-select-sm w-32"
                  [(ngModel)]="b.color"
                  [name]="'c' + $index"
                  [attr.aria-label]="'settings.color' | t"
                >
                  @for (c of colors; track c) {
                    <option [value]="c">{{ c }}</option>
                  }
                </select>
                <input
                  class="kt-input kt-input-sm w-28"
                  [(ngModel)]="b.label"
                  [name]="'l' + $index"
                  [attr.aria-label]="'settings.label' | t"
                />
                <button
                  type="button"
                  class="kt-btn kt-btn-ghost kt-btn-sm"
                  (click)="s.walkAgeBands.splice($index, 1)"
                  [attr.aria-label]="'settings.removeBand' | t"
                >
                  <i class="ki-filled ki-trash"></i>
                </button>
              </div>
            }
            <button
              type="button"
              class="kt-btn kt-btn-ghost kt-btn-sm self-start"
              (click)="addBand(s)"
            >
              <i class="ki-filled ki-plus"></i>{{ 'settings.addBand' | t }}
            </button>
            <p class="text-xs text-muted-foreground">
              {{ 'settings.colorsHint' | t }}
            </p>
          </div>
        </div>
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'settings.durationTitle' | t }}</h2>
          </div>
          <div class="kt-card-content grid grid-cols-2 gap-3 text-sm">
            <label class="flex flex-col gap-1"
              >{{ 'settings.target' | t
              }}<input type="number" class="kt-input" [(ngModel)]="s.targetWalkMinutes" name="t"
            /></label>
            <label class="flex flex-col gap-1"
              >{{ 'settings.short' | t
              }}<input type="number" class="kt-input" [(ngModel)]="s.shortWalkMinutes" name="sh"
            /></label>
            <label class="flex flex-col gap-1"
              >{{ 'settings.long' | t
              }}<input type="number" class="kt-input" [(ngModel)]="s.longWalkMinutes" name="lo"
            /></label>
            <label class="flex flex-col gap-1"
              >{{ 'settings.abandoned' | t
              }}<input
                type="number"
                class="kt-input"
                [(ngModel)]="s.abandonedWalkMinutes"
                name="ab"
            /></label>
            <label class="flex flex-col gap-1"
              >{{ 'settings.alertDays' | t
              }}<input
                type="number"
                class="kt-input"
                [(ngModel)]="s.alertDaysWithoutWalk"
                name="ad"
            /></label>
            <label class="flex flex-col gap-1"
              >{{ 'settings.offlineHours' | t
              }}<input
                type="number"
                class="kt-input"
                [(ngModel)]="s.offlineSnapshotMaxHours"
                name="of"
            /></label>
            <label class="flex flex-col gap-1"
              >{{ 'settings.cleaningInterval' | t
              }}<input
                type="number"
                class="kt-input"
                min="1"
                max="365"
                [(ngModel)]="s.cleaningIntervalDays"
                name="ci"
            /></label>
          </div>
          <div class="kt-card-content flex flex-col gap-1.5 border-t border-border text-sm">
            <label class="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                class="kt-switch"
                [(ngModel)]="s.loginUserPicker"
                name="lup"
              />{{ 'settings.loginUserPicker' | t }}
            </label>
            <p class="text-xs text-muted-foreground">{{ 'settings.loginUserPickerHint' | t }}</p>
          </div>
          <div class="kt-card-footer justify-end">
            <button type="button" class="kt-btn kt-btn-primary" (click)="save()">
              <i class="ki-filled ki-check"></i>{{ 'settings.save' | t }}
            </button>
          </div>
        </div>
      }
      @if (session.can('user.manage')) {
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'settings.requestsTitle' | t }}</h2>
          </div>
          <div class="kt-card-content flex flex-col gap-2 text-sm">
            @for (r of requests(); track r.id) {
              <div class="cnp-list-item">
                <div class="grow">
                  <b>{{ r.firstName }} {{ r.lastName }}</b> · &#64;{{ r.username }}
                  <div class="text-xs text-muted-foreground">
                    {{ r.email ?? ('settings.noEmail' | t) }} · {{ dateTime(r.createdAt) }}
                  </div>
                </div>
                @if (r.state === 'PENDING') {
                  <select
                    class="kt-select kt-select-sm w-36"
                    [(ngModel)]="approveRole[r.id]"
                    [name]="'ar' + r.id"
                    [attr.aria-label]="'settings.approveRole' | t"
                  >
                    @for (role of approveRoles; track role) {
                      <option [value]="role">{{ roleLabel(role) }}</option>
                    }
                  </select>
                  <button
                    type="button"
                    class="kt-btn kt-btn-primary kt-btn-sm"
                    (click)="review(r, 'APPROVE')"
                  >
                    {{ 'settings.approve' | t }}
                  </button>
                  <button
                    type="button"
                    class="kt-btn kt-btn-ghost kt-btn-sm"
                    (click)="review(r, 'REJECT')"
                  >
                    {{ 'settings.reject' | t }}
                  </button>
                } @else {
                  <span class="kt-badge kt-badge-sm kt-badge-outline">{{
                    'regState.' + r.state | t
                  }}</span>
                }
              </div>
            } @empty {
              <p class="text-muted-foreground">{{ 'settings.noRequests' | t }}</p>
            }
            <p class="text-xs text-muted-foreground">
              {{ 'settings.identityHint' | t }}
            </p>
          </div>
        </div>
      }
      @if (session.can('center.settings')) {
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'settings.devicesTitle' | t }}</h2>
          </div>
          <div class="kt-card-content flex flex-col gap-2 text-sm">
            @for (d of devices(); track d.id) {
              <div class="cnp-list-item">
                <i class="ki-filled ki-tablet"></i>
                <div class="grow">
                  {{ d.label }} <span class="text-xs text-muted-foreground">· {{ d.id }}</span>
                  <div class="text-xs text-muted-foreground">
                    {{ 'settings.lastSeen' | t: { date: dateTime(d.lastSeenAt) } }}
                  </div>
                </div>
                <span
                  class="kt-badge kt-badge-sm"
                  [class]="d.status === 'ACTIVE' ? 'kt-badge-success' : 'kt-badge-secondary'"
                  >{{ 'deviceStatus.' + d.status | t }}</span
                >
                @if (d.status === 'ACTIVE') {
                  <button type="button" class="kt-btn kt-btn-ghost kt-btn-sm" (click)="revoke(d)">
                    {{ 'settings.revoke' | t }}
                  </button>
                }
              </div>
            }
            <p class="text-xs text-muted-foreground">
              {{ 'settings.devicesHint' | t }}
            </p>
          </div>
        </div>
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'settings.locations' | t }}</h2>
          </div>
          <div class="kt-card-content">
            <div class="mb-3 flex flex-wrap gap-2">
              <input
                class="kt-input w-24"
                [placeholder]="'settings.code' | t"
                [(ngModel)]="newLoc.code"
                name="nc"
                [attr.aria-label]="'settings.code' | t"
              />
              <input
                class="kt-input w-40"
                [placeholder]="'common.name' | t"
                [(ngModel)]="newLoc.name"
                name="nn"
                [attr.aria-label]="'common.name' | t"
              />
              <select
                class="kt-select w-32"
                [(ngModel)]="newLoc.type"
                name="nt"
                [attr.aria-label]="'settings.type' | t"
              >
                @for (lt of locationTypes; track lt) {
                  <option [value]="lt">{{ 'locationType.' + lt | t }}</option>
                }
              </select>
              <button type="button" class="kt-btn kt-btn-outline" (click)="addLocation()">
                {{ 'common.add' | t }}
              </button>
            </div>
            <div class="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto text-xs md:grid-cols-3">
              @for (l of locations(); track l.id) {
                <div class="rounded-md border border-border px-2 py-1">
                  <b>{{ l.code }}</b> · {{ 'locationType.' + l.type | t }} ·
                  {{ 'settings.sceneKey' | t: { key: l.sceneKey ?? 'auto' } }}
                </div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class SettingsComponent {
  private readonly api = inject(Api);
  readonly session = inject(Session);
  private readonly store = inject(CenterStore);
  private readonly i18n = inject(I18n);
  readonly locationTypes = ['BOX', 'VET', 'DINING', 'YARD', 'OTHER'] as const;
  readonly center = signal<CenterDto | null>(null);
  readonly settings = signal<CenterSettings | null>(null);
  readonly requests = signal<RegistrationRequestDto[]>([]);
  readonly devices = signal<Device[]>([]);
  readonly locations = signal<LocationDto[]>([]);
  readonly colors = Object.keys(WALK_AGE_HEX);
  readonly approveRoles: Role[] = ['VOLUNTEER', 'WALKER_CMS'];
  approveRole: Record<string, Role> = {};
  newLoc = { code: '', name: '', type: 'BOX' };

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      if (c) void this.load(c);
    });
  }

  private async load(c: string): Promise<void> {
    const center = await this.api.get<CenterDto>(`/centers/${c}`);
    this.center.set(center);
    this.settings.set(structuredClone(center.settings));
    if (this.session.can('user.manage')) {
      const reqs = await this.api.get<RegistrationRequestDto[]>(
        `/centers/${c}/registration-requests`,
      );
      this.requests.set(reqs);
      for (const r of reqs) this.approveRole[r.id] ??= 'VOLUNTEER';
    }
    if (this.session.can('center.settings')) {
      this.devices.set(await this.api.get<Device[]>(`/centers/${c}/devices`));
      this.locations.set(await this.api.get<LocationDto[]>(`/centers/${c}/locations`));
    }
  }

  hex(c: string): string {
    return WALK_AGE_HEX[c as keyof typeof WALK_AGE_HEX];
  }
  roleLabel(r: Role): string {
    return this.i18n.t(`role.${r}`);
  }
  addBand(s: CenterSettings): void {
    s.walkAgeBands.push({ minDays: 5, color: 'gray', label: this.i18n.t('settings.newBand') });
  }

  async save(): Promise<void> {
    try {
      const s = this.settings()!;
      const updated = await this.api.patch<CenterDto>(
        `/centers/${this.session.centerId()}/settings`,
        {
          ...s,
          walkAgeBands: s.walkAgeBands.map((b) => ({ ...b, minDays: Number(b.minDays) })),
        },
      );
      this.settings.set(structuredClone(updated.settings));
      toast(this.i18n.t('settings.saved'), 'success');
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  async review(r: RegistrationRequestDto, decision: 'APPROVE' | 'REJECT'): Promise<void> {
    try {
      await this.api.patch(`/users/registration-requests/${r.id}`, {
        decision,
        ...(decision === 'APPROVE' ? { role: this.approveRole[r.id] } : {}),
      });
      toast(
        this.i18n.t(decision === 'APPROVE' ? 'settings.approved' : 'settings.rejected'),
        'success',
      );
      await this.load(this.session.centerId()!);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  async revoke(d: Device): Promise<void> {
    await this.api
      .post(`/devices/${d.id}/revoke`)
      .catch((e: unknown) => toast(this.i18n.error(e), 'error'));
    await this.load(this.session.centerId()!);
  }

  async addLocation(): Promise<void> {
    try {
      await this.api.post(`/centers/${this.session.centerId()}/locations`, this.newLoc);
      this.newLoc = { code: '', name: '', type: 'BOX' };
      await this.load(this.session.centerId()!);
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  dateTime = fmtDateTime;
}
