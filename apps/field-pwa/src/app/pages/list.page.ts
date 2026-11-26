import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { WALK_AGE_HEX, type PolicyDecision } from '@kanimasave/shared';
import {
  IonAvatar,
  IonButton,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonText,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import type { LocalDog } from '../core/db';
import { FieldStore } from '../core/field-store.service';
import { Network } from '../core/network.service';
import { I18n, TPipe } from '../core/i18n/i18n.service';
import { Session } from '../core/session.service';
import { StatusHeaderComponent } from '../shared/status-header.component';

/** Lista del día: búsqueda por nombre/código/box, prioridad, días sin salir y chips GPP/restricciones. */
@Component({
  selector: 'cnp-list',
  imports: [
    FormsModule,
    StatusHeaderComponent,
    IonContent,
    IonSearchbar,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonList,
    IonItem,
    IonAvatar,
    IonButton,
    IonIcon,
    IonCheckbox,
    IonModal,
    IonFooter,
    IonToolbar,
    IonText,
    IonRefresher,
    IonRefresherContent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-status-header [title]="session.meta()?.centerName ?? 'KanimaSave'" />
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refresh($event)"
        ><ion-refresher-content
      /></ion-refresher>
      <div class="bar">
        <ion-searchbar
          [placeholder]="'list.searchPlaceholder' | t"
          [(ngModel)]="query"
          (ionInput)="q.set(query)"
          [debounce]="150"
          [attr.aria-label]="'list.search' | t"
        />
        <ion-segment [value]="view()" (ionChange)="setView($event.detail.value)">
          <ion-segment-button value="pending"
            ><ion-label>{{ 'list.pending' | t }}</ion-label></ion-segment-button
          >
          <ion-segment-button value="all"
            ><ion-label>{{ 'list.all' | t }}</ion-label></ion-segment-button
          >
        </ion-segment>
        <ion-button fill="outline" (click)="toggleGroup()" [color]="group() ? 'primary' : 'medium'"
          ><ion-icon slot="start" name="people-outline" />{{ 'list.group' | t }}</ion-button
        >
      </div>
      @if (offlineExpired()) {
        <ion-text color="warning"
          ><p class="warn" role="alert">
            <ion-icon name="lock-closed-outline" /> {{ 'list.offlineExpired' | t }}
          </p></ion-text
        >
      }
      <ion-list lines="full">
        @for (d of rows(); track d.id) {
          <ion-item
            [button]="!group()"
            (click)="group() ? toggle(d) : open(d)"
            [attr.data-testid]="'dog-' + d.id"
          >
            @if (group()) {
              <ion-checkbox
                slot="start"
                [checked]="selected().has(d.id)"
                [disabled]="!startable(d)"
                [attr.aria-label]="'list.select' | t: { name: d.name }"
              />
            }
            <ion-avatar slot="start">
              @if (store.photo(d.id); as src) {
                <img [src]="src" [alt]="d.name" />
              } @else {
                <div class="ph"><ion-icon name="paw-outline" /></div>
              }
            </ion-avatar>
            <ion-label>
              <h2>
                <b>{{ d.boxCode ?? '—' }}</b> · {{ d.name }}
              </h2>
              <p class="chips">
                @if (d.walkAge.days === 0) {
                  <span class="chip ok">✓ {{ 'age.today' | t }}</span>
                } @else {
                  <span class="chip age" [style.background]="hex(d.walkAge.color)">{{
                    d.walkAge.days === null
                      ? ('age.none' | t)
                      : ('list.daysOut' | t: { days: d.walkAge.days })
                  }}</span>
                }
                @if (d.needsEarlyWalk) {
                  <span class="chip ap">💧 AP</span>
                }
                @if (d.isGpp) {
                  <span class="chip gpp">⚠ {{ 'list.gpp' | t }}</span>
                }
                @if (d.restrictions.length) {
                  <span class="chip res">🔒 {{ 'list.restriction' | t }}</span>
                }
                @if (d.flags.hasPendingVetNotice) {
                  <span class="chip vet">✚ {{ 'list.vet' | t }}</span>
                }
                @if (d.status !== 'PRESENT') {
                  <span class="chip off">{{ 'dogStatus.UNAVAILABLE' | t }}</span>
                }
              </p>
            </ion-label>
            @if (onWalk(d.id)) {
              <span class="chip walk" slot="end">{{ 'sceneState.ON_WALK' | t }}</span>
            } @else if (!group() && startable(d)) {
              <ion-button
                slot="end"
                size="default"
                (click)="$event.stopPropagation(); askStart([d])"
                [attr.data-testid]="'start-' + d.id"
              >
                <ion-icon slot="start" name="walk-outline" />{{ 'list.start' | t }}
              </ion-button>
            }
          </ion-item>
        } @empty {
          <p class="empty">
            {{ (store.dogs().length ? 'list.noResults' : 'list.noCatalog') | t }}
          </p>
        }
      </ion-list>
    </ion-content>
    @if (group() && selected().size) {
      <ion-footer
        ><ion-toolbar class="ion-padding-horizontal">
          <ion-button
            expand="block"
            size="large"
            (click)="askStart(selectedDogs())"
            data-testid="start-group"
            >{{ 'list.startGroup' | t: { count: selected().size } }}</ion-button
          >
        </ion-toolbar></ion-footer
      >
    }

    <!-- Detalle rápido -->
    <ion-modal
      [isOpen]="!!detail()"
      (didDismiss)="detail.set(null)"
      [initialBreakpoint]="0.6"
      [breakpoints]="[0, 0.6, 0.95]"
    >
      <ng-template>
        @if (detail(); as d) {
          <ion-content class="ion-padding">
            <div class="detail">
              @if (store.photo(d.id); as src) {
                <img class="big" [src]="src" [alt]="'list.photoOf' | t: { name: d.name }" />
              }
              <h1>{{ d.boxCode }} · {{ d.name }}</h1>
              <p class="chips">
                <span class="chip age" [style.background]="hex(d.walkAge.color)">{{
                  d.walkAge.days === 0
                    ? ('list.walkedToday' | t)
                    : ('list.daysOut' | t: { days: d.walkAge.days ?? '—' })
                }}</span>
                @if (d.isGpp) {
                  <span class="chip gpp">⚠ {{ 'list.gppDetail' | t }}</span>
                }
                @if (d.needsEarlyWalk) {
                  <span class="chip ap">💧 {{ 'list.earlyWalk' | t }}</span>
                }
              </p>
              @if (d.handlingSummary) {
                <p class="handling">
                  <ion-icon name="information-circle-outline" /> {{ d.handlingSummary }}
                </p>
              }
              @if (d.flags.hasPendingVetNotice) {
                <p class="handling vet">✚ {{ 'list.vetNotice' | t }}</p>
              }
              @if (!onWalk(d.id) && startable(d)) {
                <ion-button expand="block" size="large" (click)="askStart([d])"
                  ><ion-icon slot="start" name="walk-outline" />{{
                    'list.startWalk' | t
                  }}</ion-button
                >
              }
            </div>
          </ion-content>
        }
      </ng-template>
    </ion-modal>

    <!-- Confirmación de inicio -->
    <ion-modal [isOpen]="!!pendingStart()" (didDismiss)="pendingStart.set(null)">
      <ng-template>
        <ion-content class="ion-padding">
          <h2>{{ 'list.startWalk' | t }}</h2>
          @for (d of pendingStart() ?? []; track d.id) {
            <p class="who">
              <b>{{ d.boxCode }} · {{ d.name }}</b>
            </p>
          }
          @if (openWalkNames(); as names) {
            <p class="reason open-walk" role="alert" data-testid="open-walk-warning">
              <ion-icon name="alert-circle-outline" />
              {{ 'list.openWalkWarning' | t: { names } }}
            </p>
          }
          @for (r of reasons(); track $index) {
            <p class="reason" [class.block]="r.level === 'block'" role="alert">
              <ion-icon
                [name]="r.level === 'block' ? 'lock-closed-outline' : 'alert-circle-outline'"
              />
              {{ i18n.policy(r) }}
            </p>
          }
          @if (needsConfirm() && !blocked()) {
            <ion-item lines="none"
              ><ion-checkbox [(ngModel)]="confirm" labelPlacement="end">{{
                'list.confirm' | t
              }}</ion-checkbox></ion-item
            >
          }
          @if (!network.online()) {
            <p class="hint">{{ 'list.offlineSave' | t }}</p>
          }
          <div class="actions">
            <ion-button fill="outline" size="large" (click)="pendingStart.set(null)">{{
              'common.cancel' | t
            }}</ion-button>
            <ion-button
              size="large"
              [disabled]="blocked() || (needsConfirm() && !confirm) || busy()"
              (click)="doStart()"
              data-testid="confirm-start"
              >{{ (openWalkNames() ? 'list.startAnyway' : 'list.start') | t }}</ion-button
            >
          </div>
        </ion-content>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      padding: 8px 12px 0;
    }
    .bar ion-searchbar {
      flex: 1 1 280px;
    }
    .bar ion-segment {
      flex: 0 1 280px;
    }
    ion-item {
      --min-height: 76px;
    }
    ion-avatar {
      width: 54px;
      height: 54px;
    }
    .ph {
      width: 100%;
      height: 100%;
      display: grid;
      place-items: center;
      background: #171a45;
      border-radius: 50%;
      font-size: 24px;
    }
    h2 {
      font-size: 18px !important;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 4px !important;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 13px;
      font-weight: 700;
      color: #fff;
    }
    .chip.ok {
      background: #14532d;
      color: #86efac;
    }
    .chip.ap {
      background: #7f1d1d;
    }
    .chip.gpp {
      background: #78350f;
      color: #fde68a;
    }
    .chip.res {
      background: #164e63;
    }
    .chip.vet {
      background: #713f12;
      color: #fde68a;
    }
    .chip.off {
      background: #334155;
    }
    .chip.walk {
      background: #166534;
      color: #bbf7d0;
      font-size: 14px;
      padding: 6px 10px;
    }
    .warn,
    .hint {
      padding: 0 16px;
      font-size: 14px;
    }
    .empty {
      text-align: center;
      color: #a0a2cb;
      padding: 40px;
    }
    .detail {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .big {
      width: 160px;
      height: 160px;
      border-radius: 50%;
      object-fit: cover;
      align-self: center;
    }
    .handling {
      background: #171a45;
      border-radius: 10px;
      padding: 10px;
    }
    .handling.vet {
      background: #713f1240;
    }
    .reason {
      padding: 10px;
      border-radius: 10px;
      background: #78350f40;
    }
    .reason.block {
      background: #7f1d1d66;
    }
    .actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      margin-top: 16px;
    }
  `,
})
export class ListPage {
  readonly store = inject(FieldStore);
  readonly session = inject(Session);
  readonly network = inject(Network);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastController);
  readonly i18n = inject(I18n);
  readonly q = signal('');
  query = '';
  readonly view = signal<'pending' | 'all'>('pending');
  readonly group = signal(false);
  readonly selected = signal(new Set<string>());
  readonly detail = signal<LocalDog | null>(null);
  readonly pendingStart = signal<LocalDog[] | null>(null);
  readonly decisions = signal<PolicyDecision[]>([]);
  readonly busy = signal(false);
  confirm = false;

  readonly offlineExpired = computed(() => {
    const exp = this.store.snapshotExpiresAt();
    return !exp || new Date(exp).getTime() < Date.now();
  });
  readonly rows = computed(() => {
    const q = this.q().trim().toLocaleLowerCase();
    const onWalk = this.store.dogsOnWalk();
    return this.store.board().filter((d) => {
      if (
        q &&
        !`${d.name} ${d.boxCode ?? ''} ${d.externalCode ?? ''}`.toLocaleLowerCase().includes(q)
      )
        return false;
      if (
        this.view() === 'pending' &&
        (d.walkAge.days === 0 || onWalk.has(d.id) || d.status !== 'PRESENT')
      )
        return false;
      return true;
    });
  });
  readonly reasons = computed(() => this.decisions().flatMap((d) => d.reasons));
  readonly blocked = computed(() => this.decisions().some((d) => !d.allowed));
  readonly needsConfirm = computed(() => this.decisions().some((d) => d.requiresConfirmation));
  /** Perros de los paseos que la persona tiene aún abiertos (aviso antes de iniciar otro). */
  readonly openWalkNames = computed(() =>
    this.store
      .myActiveWalks()
      .flatMap((w) => w.dogs.map((d) => d.name))
      .join(', '),
  );
  readonly selectedDogs = computed(() =>
    this.store.dogs().filter((d) => this.selected().has(d.id)),
  );

  onWalk(id: string): boolean {
    return this.store.dogsOnWalk().has(id);
  }
  startable(d: LocalDog): boolean {
    return d.status === 'PRESENT' && !this.onWalk(d.id) && this.session.can('walk.write');
  }
  hex(c: string | null): string {
    return c ? WALK_AGE_HEX[c as keyof typeof WALK_AGE_HEX] : '#475569';
  }
  setView(v: unknown): void {
    if (v === 'pending' || v === 'all') this.view.set(v);
  }
  open(d: LocalDog): void {
    this.detail.set(d);
  }
  toggleGroup(): void {
    this.group.update((g) => !g);
    this.selected.set(new Set());
  }
  toggle(d: LocalDog): void {
    if (!this.startable(d)) return;
    this.selected.update((s) => {
      const n = new Set(s);
      if (n.has(d.id)) n.delete(d.id);
      else if (n.size < 4) n.add(d.id);
      return n;
    });
  }

  async askStart(dogs: LocalDog[]): Promise<void> {
    this.detail.set(null);
    this.confirm = false;
    this.decisions.set(await this.store.evaluate(dogs.map((d) => d.id)));
    this.pendingStart.set(dogs);
  }

  async doStart(): Promise<void> {
    const dogs = this.pendingStart();
    if (!dogs) return;
    this.busy.set(true);
    try {
      await this.store.startWalk(
        dogs.map((d) => d.id),
        this.confirm,
      );
      this.pendingStart.set(null);
      this.selected.set(new Set());
      this.group.set(false);
      await (
        await this.toast.create({
          message: this.i18n.t('list.started', { names: dogs.map((d) => d.name).join(', ') }),
          duration: 2500,
          color: 'success',
          position: 'top',
        })
      ).present();
      await this.router.navigateByUrl('/tabs/activos');
    } catch (e) {
      await (
        await this.toast.create({
          message: this.i18n.error(e),
          duration: 4000,
          color: 'danger',
          position: 'top',
        })
      ).present();
    } finally {
      this.busy.set(false);
    }
  }

  async refresh(ev: CustomEvent): Promise<void> {
    try {
      if (this.network.online()) await this.store.downloadCatalog();
      else await this.store.loadLocal();
    } finally {
      void (ev.target as HTMLIonRefresherElement).complete();
    }
  }
}
