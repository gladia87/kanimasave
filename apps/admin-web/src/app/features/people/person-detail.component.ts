import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { DogListItemDto, Role, UserDetailDto } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtDate, fmtDateTime, minutesSince } from '../../shared/format';
import { SceneCanvasComponent } from '../../shared/scene/scene-canvas.component';
import {
  AvatarComponent,
  EmptyStateComponent,
  ModalComponent,
  SeverityBadgeComponent,
} from '../../shared/ui/ui';
import { WalkDialogs } from '../../shared/walks/walk-dialogs.component';

/** Ficha de paseador/voluntario (§7.3.5): foto, identidad, roles, licencias, autorizaciones, paseos e incidencias. */
@Component({
  selector: 'cnp-person-detail',
  imports: [
    FormsModule,
    RouterLink,
    SceneCanvasComponent,
    AvatarComponent,
    EmptyStateComponent,
    ModalComponent,
    SeverityBadgeComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (person(); as p) {
      <div class="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section
          class="cnp-scene-frame h-[280px] xl:h-[calc(100vh-130px)]"
          [attr.aria-label]="'person.scene' | t"
        >
          <cnp-scene-canvas [snapshot]="store.scene()" mode="walks" [focus]="focus()" />
        </section>
        <div class="flex flex-col gap-3">
          <nav class="flex items-center gap-2 text-sm text-muted-foreground">
            <a routerLink="/personas" class="hover:text-primary"
              ><i class="ki-filled ki-people"></i> {{ 'nav.team' | t }}</a
            >
            / <span class="text-foreground">{{ p.displayName }}</span>
          </nav>
          <div class="kt-card p-4">
            <div class="flex flex-wrap items-center gap-4">
              <cnp-avatar
                [src]="p.photoUrl"
                [alt]="'common.photoOf' | t: { name: p.displayName }"
                [size]="104"
                kind="person"
              />
              <div class="grow">
                <h1 class="text-2xl font-bold">{{ p.displayName }}</h1>
                <div class="text-sm text-muted-foreground">
                  &#64;{{ p.username }} {{ p.email ? '· ' + p.email : '' }}
                </div>
                <div class="mt-2 flex flex-wrap gap-1.5">
                  @for (r of p.roles; track r) {
                    <span class="kt-badge kt-badge-outline kt-badge-info"
                      ><i class="ki-filled ki-people"></i>{{ role(r) }}</span
                    >
                  }
                  @if (p.onWalk) {
                    <span class="kt-badge kt-badge-success"
                      ><i class="ki-filled ki-route"></i>{{ 'sceneState.ON_WALK' | t }}</span
                    >
                  }
                  @if (p.status !== 'ACTIVE') {
                    <span class="kt-badge kt-badge-secondary">{{ 'person.disabled' | t }}</span>
                  }
                </div>
              </div>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div class="cnp-stat border-emerald-500/40 bg-emerald-500/10">
              <b class="text-2xl">{{ p.walksLast30d }}</b
              ><span class="text-xs">{{ 'person.walks30' | t }}</span>
            </div>
            <div class="cnp-stat border-cyan-500/40 bg-cyan-500/10">
              <b class="text-2xl">{{ activeAuth().length }}</b
              ><span class="text-xs">{{ 'person.authorizedDogs' | t }}</span>
            </div>
            <div class="cnp-stat border-amber-500/40 bg-amber-500/10">
              <b class="text-2xl">{{ p.incidents.length }}</b
              ><span class="text-xs">{{ 'person.incidents' | t }}</span>
            </div>
          </div>
          <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div class="kt-card">
              <div class="kt-card-header min-h-12">
                <h2 class="kt-card-title text-sm">{{ 'person.licenses' | t }}</h2>
                @if (session.can('license.manage')) {
                  <button
                    type="button"
                    class="kt-btn kt-btn-ghost kt-btn-sm"
                    (click)="licenseOpen.set(true)"
                  >
                    <i class="ki-filled ki-plus"></i>{{ 'common.add' | t }}
                  </button>
                }
              </div>
              <div class="kt-card-content flex flex-col gap-2 text-sm">
                @for (l of p.gppLicenses; track l.id) {
                  <div class="cnp-list-item">
                    <i
                      class="ki-filled ki-shield-tick"
                      [class]="valid(l) ? 'text-emerald-400' : 'text-red-400'"
                    ></i>
                    <div class="grow">
                      {{ l.licenseRef ?? ('person.noRef' | t) }}
                      <div class="text-xs text-muted-foreground">
                        {{ date(l.validFrom) }} → {{ date(l.expiresAt) }} ·
                        {{ 'person.verifiedBy' | t: { name: l.verifiedBy.displayName } }}
                      </div>
                    </div>
                    <span
                      class="kt-badge kt-badge-sm"
                      [class]="valid(l) ? 'kt-badge-success' : 'kt-badge-destructive'"
                      >{{ (valid(l) ? 'common.valid' : 'detail.expired') | t }}</span
                    >
                  </div>
                } @empty {
                  <p class="text-muted-foreground">{{ 'person.noLicense' | t }}</p>
                }
              </div>
            </div>
            <div class="kt-card">
              <div class="kt-card-header min-h-12">
                <h2 class="kt-card-title text-sm">{{ 'person.authorizedDogsTitle' | t }}</h2>
                @if (session.can('authorization.grant') && p.status === 'ACTIVE') {
                  <button type="button" class="kt-btn kt-btn-ghost kt-btn-sm" (click)="openAuth()">
                    <i class="ki-filled ki-plus"></i>{{ 'person.addDog' | t }}
                  </button>
                }
              </div>
              <div class="kt-card-content flex flex-col gap-1.5 text-sm">
                @for (a of activeAuth(); track a.id) {
                  <a class="cnp-list-item hover:border-primary" [routerLink]="['/perros', a.dogId]"
                    ><i class="ki-filled ki-abstract-26"></i>{{ a.boxCode }} · {{ a.dogName
                    }}<span class="ms-auto text-xs text-muted-foreground">{{
                      a.expiresAt ? ('person.until' | t: { date: date(a.expiresAt) }) : ''
                    }}</span></a
                  >
                } @empty {
                  <p class="text-muted-foreground">{{ 'person.noAuth' | t }}</p>
                }
              </div>
            </div>
          </div>
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <h2 class="kt-card-title text-sm">{{ 'person.recentWalks' | t }}</h2>
            </div>
            <div class="kt-card-table">
              <table class="kt-table text-sm">
                <thead>
                  <tr>
                    <th>{{ 'walk.startTime' | t }}</th>
                    <th>{{ 'person.dogs' | t }}</th>
                    <th>{{ 'detail.duration' | t }}</th>
                    <th>{{ 'common.status' | t }}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (w of p.recentWalks; track w.id) {
                    <tr>
                      <td>{{ dateTime(w.startedAt) }}</td>
                      <td>{{ names(w.dogs) }}</td>
                      <td>
                        {{
                          w.status === 'ACTIVE'
                            ? ('person.minsOngoing' | t: { mins: mins(w.startedAt) })
                            : w.durationMinutes + ' min'
                        }}
                      </td>
                      <td>
                        <span
                          class="kt-badge kt-badge-sm kt-badge-outline"
                          [class]="w.status === 'ACTIVE' ? 'kt-badge-success' : ''"
                          >{{ 'walkStatus.' + w.status | t }}</span
                        >
                      </td>
                      <td class="text-end">
                        @if (w.status === 'ACTIVE') {
                          <button
                            type="button"
                            class="kt-btn kt-btn-sm kt-btn-primary"
                            (click)="dialogs.openComplete(w)"
                          >
                            {{ 'common.finish' | t }}
                          </button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="5"><cnp-empty [title]="'person.noWalks' | t" /></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
          @if (p.incidents.length) {
            <div class="kt-card">
              <div class="kt-card-header min-h-12">
                <h2 class="kt-card-title text-sm">{{ 'person.incidentsTitle' | t }}</h2>
              </div>
              <div class="kt-card-content flex flex-col gap-2 text-sm">
                @for (i of p.incidents; track i.id) {
                  <div class="cnp-list-item">
                    <cnp-severity [severity]="i.severity" />{{ 'incidentType.' + i.type | t }} ·
                    {{ i.description }}
                  </div>
                }
              </div>
            </div>
          }
          <div class="kt-card">
            <div class="kt-card-header min-h-12">
              <h2 class="kt-card-title text-sm">{{ 'person.permissions' | t }}</h2>
            </div>
            <div class="kt-card-content flex flex-wrap gap-1.5">
              @for (perm of p.permissions; track perm) {
                <span class="kt-badge kt-badge-sm kt-badge-outline"
                  ><i class="ki-filled ki-check text-emerald-400"></i>{{ perm }}</span
                >
              }
            </div>
          </div>
          @if (session.can('user.manage') && p.id !== session.me()?.user?.id) {
            <div class="kt-card p-4 flex flex-wrap items-center gap-2">
              <span class="text-sm font-medium">{{ 'person.centerRoles' | t }}</span>
              @for (r of allRoles; track r) {
                <label class="flex items-center gap-1 text-sm"
                  ><input
                    type="checkbox"
                    class="kt-checkbox kt-checkbox-sm"
                    [checked]="p.roles.includes(r)"
                    (change)="toggleRole(r)"
                  />{{ role(r) }}</label
                >
              }
              <button
                type="button"
                class="kt-btn kt-btn-outline kt-btn-sm ms-auto"
                (click)="saveRoles()"
              >
                {{ 'person.saveRoles' | t }}
              </button>
              <button
                type="button"
                class="kt-btn kt-btn-ghost kt-btn-sm text-destructive"
                (click)="toggleStatus()"
              >
                {{ (p.status === 'ACTIVE' ? 'person.disable' : 'person.enable') | t }}
              </button>
            </div>
          }
        </div>
      </div>
      <cnp-modal
        [open]="licenseOpen()"
        [title]="'person.licenseTitle' | t"
        (closed)="licenseOpen.set(false)"
      >
        <div class="grid grid-cols-2 gap-3">
          <label class="col-span-2 flex flex-col gap-1 text-sm"
            >{{ 'person.refOptional' | t
            }}<input class="kt-input" [(ngModel)]="lic.licenseRef" name="lr"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'person.from' | t
            }}<input type="date" class="kt-input" [(ngModel)]="lic.validFrom" name="lf"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'detail.expires' | t
            }}<input type="date" class="kt-input" [(ngModel)]="lic.expiresAt" name="le"
          /></label>
          <p class="col-span-2 text-xs text-muted-foreground">{{ 'person.noDocs' | t }}</p>
        </div>
        <div footer class="flex w-full justify-end gap-2">
          <button type="button" class="kt-btn kt-btn-outline" (click)="licenseOpen.set(false)">
            {{ 'common.cancel' | t }}</button
          ><button
            type="button"
            class="kt-btn kt-btn-primary"
            [disabled]="!lic.validFrom || !lic.expiresAt"
            (click)="addLicense()"
          >
            {{ 'common.register' | t }}
          </button>
        </div>
      </cnp-modal>
      <cnp-modal
        [open]="authOpen()"
        [title]="'person.addDogTitle' | t"
        (closed)="authOpen.set(false)"
      >
        <div class="flex flex-col gap-3">
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'common.dog' | t }}
            <select class="kt-select" [(ngModel)]="auth.dogId" name="ad">
              <option value="" disabled>{{ 'person.chooseDog' | t }}</option>
              @for (d of dogCandidates(); track d.id) {
                <option [value]="d.id">
                  {{ d.boxCode ? d.boxCode + ' · ' : '' }}{{ d.name }}{{ d.isGpp ? ' (GPP)' : '' }}
                </option>
              }
            </select></label
          >
          @if (!dogCandidates().length) {
            <p class="text-xs text-muted-foreground">{{ 'person.noMoreDogs' | t }}</p>
          }
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'detail.expiryOptional' | t
            }}<input type="date" class="kt-input" [(ngModel)]="auth.expiresAt" name="ae"
          /></label>
          @if (selectedDogIsGpp()) {
            <p class="text-xs text-amber-300">{{ 'detail.gppGrantHint' | t }}</p>
          }
        </div>
        <div footer class="flex w-full justify-end gap-2">
          <button type="button" class="kt-btn kt-btn-outline" (click)="authOpen.set(false)">
            {{ 'common.cancel' | t }}</button
          ><button
            type="button"
            class="kt-btn kt-btn-primary"
            [disabled]="!auth.dogId"
            (click)="addAuth()"
          >
            {{ 'detail.grant' | t }}
          </button>
        </div>
      </cnp-modal>
    } @else {
      <cnp-empty [title]="'common.loading' | t" icon="ki-loading" />
    }
  `,
})
export class PersonDetailComponent {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  readonly session = inject(Session);
  readonly store = inject(CenterStore);
  readonly dialogs = inject(WalkDialogs);
  private readonly i18n = inject(I18n);
  readonly person = signal<UserDetailDto | null>(null);
  readonly licenseOpen = signal(false);
  readonly allRoles: Role[] = ['VOLUNTEER', 'WALKER_CMS', 'ETHOLOGY', 'VET', 'COORDINATOR'];
  private roleDraft = new Set<Role>();
  lic = { licenseRef: '', validFrom: '', expiresAt: '' };
  readonly activeAuth = computed(() =>
    (this.person()?.authorizations ?? []).filter((a) => a.active),
  );
  readonly authOpen = signal(false);
  readonly dogs = signal<DogListItemDto[]>([]);
  auth = { dogId: '', expiresAt: '' };
  /** Perros presentes del centro que esta persona aún no tiene autorizados. */
  readonly dogCandidates = computed(() => {
    const authorized = new Set(this.activeAuth().map((a) => a.dogId));
    return this.dogs()
      .filter((d) => d.status === 'PRESENT' && !authorized.has(d.id))
      .sort(
        (a, b) =>
          (a.boxCode ?? '').localeCompare(b.boxCode ?? '', undefined, { numeric: true }) ||
          a.name.localeCompare(b.name),
      );
  });
  readonly focus = computed(() => {
    const w = this.person()?.recentWalks.find((x) => x.status === 'ACTIVE');
    return w?.dogs[0] ? { kind: 'dog' as const, id: w.dogs[0].dogId } : null;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      this.store.revision();
      this.dialogs.changed();
      void this.api
        .get<UserDetailDto>(`/users/${id}`)
        .then((p) => {
          this.person.set(p);
          this.roleDraft = new Set(p.roles);
        })
        .catch((e: Error) => toast(this.i18n.error(e), 'error'));
    });
  }

  role(r: string): string {
    return this.i18n.tOr(`role.${r}`, r);
  }
  valid(l: { validFrom: string; expiresAt: string }): boolean {
    const n = Date.now();
    return new Date(l.validFrom).getTime() <= n && new Date(l.expiresAt).getTime() > n;
  }
  toggleRole(r: Role): void {
    if (this.roleDraft.has(r)) this.roleDraft.delete(r);
    else this.roleDraft.add(r);
  }
  async saveRoles(): Promise<void> {
    try {
      await this.api.patch(`/users/${this.id()}/roles`, {
        centerId: this.session.centerId(),
        roles: [...this.roleDraft],
      });
      toast(this.i18n.t('person.rolesSaved'), 'success');
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }
  async toggleStatus(): Promise<void> {
    const p = this.person();
    if (!p) return;
    await this.api
      .patch(`/users/${p.id}/status`, { status: p.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' })
      .catch((e: Error) => toast(this.i18n.error(e), 'error'));
    this.person.set(await this.api.get<UserDetailDto>(`/users/${p.id}`));
  }
  async addLicense(): Promise<void> {
    try {
      await this.api.post(`/users/${this.id()}/gpp-licenses`, {
        licenseRef: this.lic.licenseRef || undefined,
        validFrom: new Date(this.lic.validFrom).toISOString(),
        expiresAt: new Date(this.lic.expiresAt).toISOString(),
      });
      toast(this.i18n.t('person.licenseSaved'), 'success');
      this.licenseOpen.set(false);
      this.person.set(await this.api.get<UserDetailDto>(`/users/${this.id()}`));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }
  selectedDogIsGpp(): boolean {
    return this.dogs().some((d) => d.id === this.auth.dogId && d.isGpp);
  }
  async openAuth(): Promise<void> {
    this.auth = { dogId: '', expiresAt: '' };
    this.authOpen.set(true);
    const c = this.session.centerId();
    if (!c) return;
    try {
      this.dogs.set(await this.api.get<DogListItemDto[]>(`/centers/${c}/dogs`));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }
  async addAuth(): Promise<void> {
    try {
      await this.api.post(`/dogs/${this.auth.dogId}/authorizations`, {
        userId: this.id(),
        ...(this.auth.expiresAt ? { expiresAt: new Date(this.auth.expiresAt).toISOString() } : {}),
      });
      toast(this.i18n.t('detail.grantedToast'), 'success');
      this.authOpen.set(false);
      this.person.set(await this.api.get<UserDetailDto>(`/users/${this.id()}`));
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }
  names(d: { name: string }[]): string {
    return d.map((x) => x.name).join(', ');
  }
  date = fmtDate;
  dateTime = fmtDateTime;
  mins = minutesSince;
}
