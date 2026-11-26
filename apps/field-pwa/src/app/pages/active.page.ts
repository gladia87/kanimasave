import { ChangeDetectionStrategy, Component, type OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Relieved } from '@kanimasave/shared';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonContent,
  IonIcon,
  IonModal,
  IonSegment,
  IonSegmentButton,
  IonLabel,
  IonTextarea,
  ToastController,
} from '@ionic/angular';
import type { LocalWalk } from '../core/db';
import { FieldStore } from '../core/field-store.service';
import { I18n, TPipe } from '../core/i18n/i18n.service';
import { IncidentFormComponent } from '../shared/incident-form.component';
import { StatusHeaderComponent } from '../shared/status-header.component';

/** Paseo activo: tiempo, perros, «Finalizar», «Incidencia» y estado de envío. */
@Component({
  selector: 'cnp-active',
  imports: [
    FormsModule,
    StatusHeaderComponent,
    IonContent,
    IonCard,
    IonCardContent,
    IonButton,
    IonIcon,
    IonModal,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonTextarea,
    IncidentFormComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-status-header [title]="'tabs.active' | t" />
    <ion-content class="ion-padding">
      @for (w of walks(); track w.id) {
        <ion-card class="walk" [class.long]="mins(w) > 60">
          <ion-card-content>
            <div class="row">
              <div class="dogs">
                @for (d of w.dogs; track d.dogId) {
                  <div class="dog">
                    @if (store.photo(d.dogId); as src) {
                      <img [src]="src" [alt]="d.name" />
                    }
                    <b>{{ d.boxCode }} · {{ d.name }}</b>
                  </div>
                }
              </div>
              <div class="time" aria-live="polite">
                <span>{{ mins(w) }}</span> min
              </div>
            </div>
            <p class="meta">
              {{ 'active.startedAt' | t: { time: i18n.time(w.startedAt) } }} ·
              @if (w.sync === 'pending') {
                <span class="pend">⏳ {{ 'sync.pending' | t }}</span>
              } @else {
                <span class="ok">✓ {{ 'active.registered' | t }}</span>
              }
            </p>
            @if (mins(w) > 60) {
              <p class="warnl">{{ 'active.longWarn' | t }}</p>
            }
            <div class="actions">
              <ion-button fill="outline" size="large" (click)="openIncident(w)"
                ><ion-icon slot="start" name="alert-circle-outline" />{{
                  'active.incident' | t
                }}</ion-button
              >
              <ion-button size="large" (click)="openFinish(w)" data-testid="finish-walk"
                ><ion-icon slot="start" name="checkmark-circle-outline" />{{
                  'active.finish' | t
                }}</ion-button
              >
            </div>
          </ion-card-content>
        </ion-card>
      } @empty {
        <p class="empty">{{ 'active.empty' | t }}</p>
      }
    </ion-content>

    <ion-modal [isOpen]="!!finishing()" (didDismiss)="finishing.set(null)">
      <ng-template>
        <ion-content class="ion-padding">
          @if (finishing(); as w) {
            <h2>{{ 'active.finishTitle' | t: { mins: mins(w) } }}</h2>
            @if (mins(w) < 10) {
              <p class="warnl">{{ 'active.shortWarn' | t: { mins: mins(w) } }}</p>
            }
            @for (d of w.dogs; track d.dogId) {
              <div class="dogres">
                <h3>{{ d.boxCode }} · {{ d.name }}</h3>
                <p>{{ 'active.relievedQ' | t }}</p>
                <ion-segment
                  [value]="results[d.dogId]!.relieved"
                  (ionChange)="setRelieved(d.dogId, $event.detail.value)"
                >
                  <ion-segment-button value="YES"
                    ><ion-label>{{ 'relieved.YES' | t }}</ion-label></ion-segment-button
                  >
                  <ion-segment-button value="NO"
                    ><ion-label>{{ 'relieved.NO' | t }}</ion-label></ion-segment-button
                  >
                  <ion-segment-button value="UNKNOWN"
                    ><ion-label>{{ 'relieved.UNKNOWN' | t }}</ion-label></ion-segment-button
                  >
                </ion-segment>
                <ion-textarea
                  [(ngModel)]="results[d.dogId]!.notes"
                  [placeholder]="'active.notePlaceholder' | t"
                  [autoGrow]="true"
                  [maxlength]="1000"
                  fill="outline"
                />
                @if (vetPending(d.dogId)) {
                  <p class="vet">✚ {{ 'active.vetPending' | t: { name: d.name } }}</p>
                }
              </div>
            }
            <div class="actions">
              <ion-button fill="outline" size="large" (click)="finishing.set(null)">{{
                'common.cancel' | t
              }}</ion-button>
              <ion-button
                size="large"
                (click)="finish()"
                [disabled]="busy()"
                data-testid="confirm-finish"
                >{{ 'active.finishWalk' | t }}</ion-button
              >
            </div>
          }
        </ion-content>
      </ng-template>
    </ion-modal>

    <ion-modal [isOpen]="!!incidentFor()" (didDismiss)="incidentFor.set(null)">
      <ng-template>
        <cnp-incident-form
          [walks]="walks()"
          [presetWalkId]="incidentFor()?.id ?? null"
          (closed)="incidentFor.set(null)"
        />
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .walk {
      border-radius: 16px;
      border: 1.5px solid #22c55e66;
    }
    .walk.long {
      border-color: #f59e0b;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: center;
    }
    .dogs {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .dog {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 18px;
    }
    .dog img {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      object-fit: cover;
    }
    .time {
      font-size: 18px;
      color: #a0a2cb;
    }
    .time span {
      font-size: 44px;
      font-weight: 800;
      color: #4ade80;
    }
    .meta {
      margin-top: 8px;
    }
    .pend {
      color: #67e8f9;
    }
    .ok {
      color: #4ade80;
    }
    .warnl {
      color: #fbbf24;
    }
    .actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      margin-top: 12px;
      flex-wrap: wrap;
    }
    .dogres {
      border: 1px solid #262a5e;
      border-radius: 12px;
      padding: 12px;
      margin-bottom: 12px;
    }
    .vet {
      color: #fde68a;
      background: #713f1240;
      padding: 8px;
      border-radius: 8px;
    }
    .empty {
      text-align: center;
      color: #a0a2cb;
      padding: 40px;
    }
  `,
})
export class ActivePage implements OnDestroy {
  readonly store = inject(FieldStore);
  private readonly toast = inject(ToastController);
  readonly i18n = inject(I18n);
  private readonly now = signal(Date.now());
  private readonly timer = setInterval(() => this.now.set(Date.now()), 15_000);
  readonly finishing = signal<LocalWalk | null>(null);
  readonly incidentFor = signal<LocalWalk | null>(null);
  readonly busy = signal(false);
  results: Record<string, { relieved: Relieved; notes: string }> = {};

  readonly walks = this.store.visibleActiveWalks;

  mins(w: LocalWalk): number {
    return Math.max(0, Math.round((this.now() - new Date(w.startedAt).getTime()) / 60000));
  }
  vetPending(dogId: string): boolean {
    return this.store.dogs().find((d) => d.id === dogId)?.flags.hasPendingVetNotice ?? false;
  }
  setRelieved(dogId: string, v: unknown): void {
    if (v === 'YES' || v === 'NO' || v === 'UNKNOWN') this.results[dogId]!.relieved = v;
  }
  openFinish(w: LocalWalk): void {
    this.results = Object.fromEntries(
      w.dogs.map((d) => [d.dogId, { relieved: 'UNKNOWN' as Relieved, notes: '' }]),
    );
    this.finishing.set(w);
  }
  async finish(): Promise<void> {
    const w = this.finishing();
    if (!w) return;
    this.busy.set(true);
    try {
      await this.store.completeWalk(
        w,
        w.dogs.map((d) => ({
          dogId: d.dogId,
          relieved: this.results[d.dogId]!.relieved,
          notes: this.results[d.dogId]!.notes || undefined,
        })),
      );
      this.finishing.set(null);
      await (
        await this.toast.create({
          message: this.i18n.t('active.finished'),
          duration: 2000,
          color: 'success',
          position: 'top',
        })
      ).present();
    } finally {
      this.busy.set(false);
    }
  }
  openIncident(w: LocalWalk): void {
    this.incidentFor.set(w);
  }
  ngOnDestroy(): void {
    clearInterval(this.timer);
  }
}
