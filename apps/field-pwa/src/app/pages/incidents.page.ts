import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { IncidentDto, IncidentEvidenceDto } from '@kanimasave/shared';
import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonModal,
  IonNote,
  ToastController,
} from '@ionic/angular';
import { api } from '../core/api';
import { FieldStore } from '../core/field-store.service';
import { I18n, TPipe } from '../core/i18n/i18n.service';
import { Network } from '../core/network.service';
import { Session } from '../core/session.service';
import { SyncEngine } from '../core/sync.service';
import { isVideo } from '../core/image';
import { EvidencePicker, pickerParams } from '../shared/evidence-picker';
import { IncidentFormComponent } from '../shared/incident-form.component';
import { StatusHeaderComponent } from '../shared/status-header.component';

/** Máximo de evidencias por incidencia en la API (contando las ya subidas). */
const MAX_EVIDENCE = 10;

/**
 * Incidencias: alta (con fotos de evidencia y, si hay, asociada a un paseo en curso), las
 * pendientes de enviar y las ya registradas visibles para la persona. Offline-first.
 */
@Component({
  selector: 'cnp-incidents',
  imports: [
    StatusHeaderComponent,
    IncidentFormComponent,
    TPipe,
    IonContent,
    IonButton,
    IonIcon,
    IonCard,
    IonCardContent,
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonBadge,
    IonNote,
    IonModal,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-status-header [title]="'tabs.incidents' | t" />
    <ion-content class="ion-padding">
      <ion-button expand="block" size="large" (click)="openForm(null)" data-testid="new-incident"
        ><ion-icon slot="start" name="add-outline" />{{ 'incidents.new' | t }}</ion-button
      >

      @for (w of walks(); track w.id) {
        <ion-card class="walk">
          <ion-card-content>
            <div class="walk-row">
              <div>
                <b>{{ 'incidents.walkInProgress' | t }}</b>
                <p>{{ i18n.time(w.startedAt) }} · {{ dogNames(w.dogs) }}</p>
              </div>
              <ion-button fill="outline" (click)="openForm(w.id)" data-testid="walk-incident"
                ><ion-icon slot="start" name="attach-outline" />{{
                  'incidents.attachToWalk' | t
                }}</ion-button
              >
            </div>
          </ion-card-content>
        </ion-card>
      }

      @if (pending().length) {
        <ion-list>
          <ion-list-header>{{
            'incidents.pendingTitle' | t: { count: pending().length }
          }}</ion-list-header>
          @for (op of pending(); track op.id) {
            <ion-item>
              <ion-label class="ion-text-wrap">
                <h3>
                  {{ 'incidentType.' + str(op.payload['type']) | t }}
                  @if (dogName(op.payload['dogId']); as n) {
                    · {{ n }}
                  }
                </h3>
                <p>
                  {{ i18n.dateTime(op.clientCreatedAt) }} ·
                  {{ 'severity.' + str(op.payload['severity']) | t }}
                  @if (op.payload['walkId']) {
                    · {{ 'incidents.linkedWalk' | t }}
                  }
                </p>
                <p class="desc">{{ str(op.payload['description']) }}</p>
                @if (localEvidence(op.id, null).length) {
                  <div class="thumbs small">
                    @for (e of localEvidence(op.id, null); track e.id; let i = $index) {
                      @if (isVideo(e.mimeType)) {
                        <div class="vthumb">
                          <video
                            [src]="store.evidenceUrls().get(e.id)"
                            muted
                            playsinline
                            preload="metadata"
                            [attr.aria-label]="'incident.videoAlt' | t: { n: i + 1 }"
                          ></video>
                          <ion-icon name="videocam-outline" aria-hidden="true" />
                        </div>
                      } @else {
                        <img
                          [src]="store.evidenceUrls().get(e.id)"
                          [alt]="'incident.photoAlt' | t: { n: i + 1 }"
                        />
                      }
                    }
                  </div>
                }
                @if (op.lastError) {
                  <p class="err">{{ i18n.error(op.lastError) }}</p>
                }
              </ion-label>
              @if (op.state === 'NEEDS_ATTENTION') {
                <ion-badge color="danger" slot="end">{{ 'sync.attention' | t }}</ion-badge>
              } @else {
                <ion-badge color="tertiary" slot="end">{{ 'sync.pending' | t }}</ion-badge>
              }
            </ion-item>
          }
        </ion-list>
      }

      <ion-list>
        <ion-list-header>
          <ion-label>{{
            'incidents.listTitle' | t: { count: store.incidents().length }
          }}</ion-label>
          <ion-button
            (click)="refresh()"
            [disabled]="!network.online() || loading()"
            data-testid="incidents-refresh"
            >{{ 'incidents.refresh' | t }}</ion-button
          >
        </ion-list-header>
        @if (!network.online() && store.incidentsAt(); as at) {
          <ion-note class="hint">{{
            'incidents.offlineCopy' | t: { date: i18n.dateTime(at) }
          }}</ion-note>
        }
        @for (i of store.incidents(); track i.id) {
          <ion-item button (click)="openDetail(i)" [detail]="true">
            <ion-label class="ion-text-wrap">
              <h3>{{ 'incidentType.' + i.type | t }}{{ i.dogName ? ' · ' + i.dogName : '' }}</h3>
              <p>
                {{ i18n.dateTime(i.occurredAt) }} · {{ 'severity.' + i.severity | t }}
                @if (i.walkGroupId) {
                  · {{ 'incidents.linkedWalk' | t }}
                }
              </p>
              <p class="desc">{{ i.description }}</p>
              @if (i.evidenceCount || localEvidence(null, i.id).length) {
                <p class="ev">
                  <ion-icon name="attach-outline" aria-hidden="true" />
                  {{ 'incidents.photos' | t: { count: i.evidenceCount ?? 0 } }}
                  @if (localEvidence(null, i.id).length; as n) {
                    · {{ 'incidents.photosPending' | t: { count: n } }}
                  }
                </p>
              }
            </ion-label>
            <ion-badge slot="end" [color]="statusColor(i.status)">{{
              'incidentStatus.' + i.status | t
            }}</ion-badge>
          </ion-item>
        } @empty {
          <ion-item
            ><ion-label class="ion-text-wrap">{{ 'incidents.empty' | t }}</ion-label></ion-item
          >
        }
      </ion-list>
    </ion-content>

    <ion-modal [isOpen]="formOpen()" (didDismiss)="formOpen.set(false)">
      <ng-template>
        <cnp-incident-form
          [walks]="walks()"
          [presetWalkId]="presetWalk()"
          (closed)="formOpen.set(false)"
        />
      </ng-template>
    </ion-modal>

    <ion-modal [isOpen]="!!detail()" (didDismiss)="closeDetail()">
      <ng-template>
        <ion-content class="ion-padding">
          @if (detail(); as i) {
            <h2>{{ 'incidentType.' + i.type | t }}{{ i.dogName ? ' · ' + i.dogName : '' }}</h2>
            <p>
              <ion-badge [color]="statusColor(i.status)">{{
                'incidentStatus.' + i.status | t
              }}</ion-badge>
              {{ 'severity.' + i.severity | t }} · {{ i18n.dateTime(i.occurredAt) }}
            </p>
            <p class="muted">
              {{ 'incidents.reportedBy' | t: { name: i.reportedBy.displayName } }}
            </p>
            <p class="desc-full">{{ i.description }}</p>

            <h3>{{ 'incidents.evidenceTitle' | t }}</h3>
            @if (evidenceError()) {
              <ion-note class="hint">{{ evidenceError() }}</ion-note>
            }
            <div class="thumbs">
              @for (e of evidence(); track e.id; let n = $index) {
                @if (e.kind === 'VIDEO') {
                  <video
                    class="wide"
                    [src]="e.fullUrl"
                    controls
                    playsinline
                    preload="metadata"
                    [attr.aria-label]="'incident.videoAlt' | t: { n: n + 1 }"
                  ></video>
                } @else {
                  <a [href]="e.fullUrl" target="_blank" rel="noopener">
                    <img [src]="e.thumbUrl" [alt]="'incident.photoAlt' | t: { n: n + 1 }" />
                  </a>
                }
              }
              @for (e of localEvidence(null, i.id); track e.id; let n = $index) {
                <div class="local" [class.wide]="isVideo(e.mimeType)">
                  @if (isVideo(e.mimeType)) {
                    <video
                      [src]="store.evidenceUrls().get(e.id)"
                      controls
                      playsinline
                      preload="metadata"
                      [attr.aria-label]="'incident.videoAlt' | t: { n: n + 1 }"
                    ></video>
                  } @else {
                    <img
                      [src]="store.evidenceUrls().get(e.id)"
                      [alt]="'incident.photoAlt' | t: { n: n + 1 }"
                    />
                  }
                  <span>{{ 'sync.pendingShort' | t }}</span>
                </div>
              }
              @for (f of picker.files(); track f.url; let n = $index) {
                <div class="local new">
                  @if (f.video) {
                    <video
                      [src]="f.url"
                      muted
                      playsinline
                      preload="metadata"
                      [attr.aria-label]="'incident.videoAlt' | t: { n: n + 1 }"
                    ></video>
                  } @else {
                    <img [src]="f.url" [alt]="'incident.photoAlt' | t: { n: n + 1 }" />
                  }
                  <button
                    type="button"
                    (click)="picker.remove(n)"
                    [attr.aria-label]="'incident.removePhoto' | t: { n: n + 1 }"
                  >
                    <ion-icon name="close-outline" aria-hidden="true" />
                  </button>
                </div>
              }
            </div>
            @if (
              !evidenceLoading() &&
              !evidence().length &&
              !localEvidence(null, i.id).length &&
              !picker.files().length
            ) {
              <p class="muted">{{ 'incidents.noEvidence' | t }}</p>
            }

            @if (canAdd(i)) {
              <div class="actions left">
                <ion-button fill="outline" (click)="camera.click()" [disabled]="room(i) <= 0"
                  ><ion-icon slot="start" name="camera-outline" />{{
                    'incident.takePhoto' | t
                  }}</ion-button
                >
                <ion-button fill="outline" (click)="recorder.click()" [disabled]="room(i) <= 0"
                  ><ion-icon slot="start" name="videocam-outline" />{{
                    'incident.recordVideo' | t
                  }}</ion-button
                >
                <ion-button fill="outline" (click)="gallery.click()" [disabled]="room(i) <= 0"
                  ><ion-icon slot="start" name="images-outline" />{{
                    'incident.gallery' | t
                  }}</ion-button
                >
                <input
                  #recorder
                  type="file"
                  accept="video/*"
                  capture="environment"
                  hidden
                  (change)="pick($event, i)"
                />
                <input
                  #camera
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  (change)="pick($event, i)"
                />
                <input
                  #gallery
                  type="file"
                  accept="image/*,video/mp4,video/quicktime,video/webm,video/*"
                  multiple
                  hidden
                  (change)="pick($event, i)"
                />
              </div>
              <ion-note class="hint">{{ 'incident.evidenceHint' | t }}</ion-note>
            }

            <div class="actions">
              <ion-button fill="outline" size="large" (click)="closeDetail()">{{
                'incidents.close' | t
              }}</ion-button>
              @if (picker.files().length) {
                <ion-button size="large" (click)="saveEvidence(i)" [disabled]="picker.busy()">{{
                  'incidents.saveEvidence' | t: { count: picker.files().length }
                }}</ion-button>
              }
            </div>
          }
        </ion-content>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .walk {
      margin: 14px 0 0;
      border-radius: 16px;
      border: 1.5px solid #22c55e66;
    }
    .walk-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .walk-row p {
      margin: 2px 0 0;
      color: #a0a2cb;
    }
    ion-list {
      margin-top: 14px;
    }
    .desc {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .desc-full {
      white-space: pre-wrap;
    }
    .ev {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .err {
      color: #fca5a5 !important;
    }
    .muted {
      color: #a0a2cb;
    }
    .hint {
      display: block;
      font-size: 13px;
      padding: 4px 16px 8px;
    }
    .thumbs {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
      gap: 8px;
      margin: 8px 0;
    }
    .thumbs.small {
      grid-template-columns: repeat(auto-fill, 56px);
    }
    .thumbs img,
    .thumbs video {
      width: 100%;
      aspect-ratio: 1;
      object-fit: cover;
      border-radius: 10px;
      display: block;
      background: #000;
    }
    .thumbs .wide {
      grid-column: 1 / -1;
    }
    .thumbs video.wide,
    .thumbs .wide video {
      aspect-ratio: 16 / 9;
      object-fit: contain;
    }
    .vthumb {
      position: relative;
    }
    .vthumb ion-icon {
      position: absolute;
      left: 4px;
      bottom: 4px;
      color: #fff;
      background: #000b;
      border-radius: 999px;
      padding: 2px;
    }
    .local {
      position: relative;
    }
    .local span {
      position: absolute;
      left: 4px;
      bottom: 4px;
      font-size: 11px;
      background: #000b;
      color: #67e8f9;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .local button {
      position: absolute;
      top: 4px;
      right: 4px;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      border: 0;
      background: #000a;
      color: #fff;
      font-size: 20px;
      display: grid;
      place-items: center;
    }
    .actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      margin-top: 14px;
      flex-wrap: wrap;
    }
    .actions.left {
      justify-content: flex-start;
    }
  `,
})
export class IncidentsPage {
  readonly store = inject(FieldStore);
  readonly sync = inject(SyncEngine);
  readonly network = inject(Network);
  readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly toast = inject(ToastController);

  readonly formOpen = signal(false);
  readonly presetWalk = signal<string | null>(null);
  readonly loading = signal(false);
  readonly detail = signal<IncidentDto | null>(null);
  readonly evidence = signal<IncidentEvidenceDto[]>([]);
  readonly evidenceLoading = signal(false);
  readonly evidenceError = signal<string | null>(null);
  readonly isVideo = isVideo;
  /** Los vídeos ya subidos o pendientes de la incidencia abierta cuentan para el límite. */
  readonly picker = new EvidencePicker(MAX_EVIDENCE, () => {
    const i = this.detail();
    if (!i) return 0;
    return (
      this.evidence().filter((e) => e.kind === 'VIDEO').length +
      this.localEvidence(null, i.id).filter((e) => isVideo(e.mimeType)).length
    );
  });

  /** Paseos en curso a los que se puede asociar una incidencia (mismo criterio que «Mis paseos»). */
  readonly walks = computed(() =>
    this.session.can('walk.correct') ? this.store.activeWalks() : this.store.myActiveWalks(),
  );
  /** Altas de incidencia aún no aplicadas por el servidor (de la persona con sesión). */
  readonly pending = computed(() =>
    this.sync
      .mine()
      .filter((o) => o.opType === 'INCIDENT_CREATE')
      .reverse(),
  );

  ionViewWillEnter(): void {
    void this.store.loadIncidentsLocal();
    if (this.network.online()) void this.refresh();
  }

  async refresh(): Promise<void> {
    this.loading.set(true);
    try {
      await this.store.refreshIncidents();
    } catch (e) {
      await this.notify(this.i18n.error(e), 'danger');
    } finally {
      this.loading.set(false);
    }
  }

  openForm(walkId: string | null): void {
    this.presetWalk.set(walkId);
    this.formOpen.set(true);
  }

  str(v: unknown): string {
    return typeof v === 'string' ? v : '';
  }
  dogName(id: unknown): string | null {
    return typeof id === 'string'
      ? (this.store.dogs().find((d) => d.id === id)?.name ?? null)
      : null;
  }
  dogNames(dogs: { name: string }[]): string {
    return dogs.map((d) => d.name).join(', ');
  }
  localEvidence(opId: string | null, incidentId: string | null) {
    return this.store
      .localEvidence()
      .filter((e) => (opId ? e.opId === opId : e.incidentId === incidentId));
  }
  statusColor(s: IncidentDto['status']): string {
    return s === 'RESOLVED' ? 'success' : s === 'IN_PROGRESS' ? 'warning' : 'danger';
  }
  canAdd(i: IncidentDto): boolean {
    return (
      i.status !== 'RESOLVED' &&
      (i.reportedBy.id === this.session.meta()?.userId || this.session.can('incident.resolve'))
    );
  }
  /** Huecos libres para evidencias (contando subidas, pendientes y seleccionadas). */
  room(i: IncidentDto): number {
    return (
      MAX_EVIDENCE -
      Math.max(i.evidenceCount ?? 0, this.evidence().length) -
      this.localEvidence(null, i.id).length -
      this.picker.files().length
    );
  }

  async openDetail(i: IncidentDto): Promise<void> {
    this.picker.clear();
    this.evidence.set([]);
    this.evidenceError.set(null);
    this.detail.set(i);
    if (!i.evidenceCount) return;
    if (!this.network.online()) {
      this.evidenceError.set(this.i18n.t('incidents.evidenceOffline'));
      return;
    }
    this.evidenceLoading.set(true);
    try {
      this.evidence.set(await api<IncidentEvidenceDto[]>(`/incidents/${i.id}/evidence`));
    } catch (e) {
      this.evidenceError.set(this.i18n.error(e));
    } finally {
      this.evidenceLoading.set(false);
    }
  }

  closeDetail(): void {
    this.picker.clear();
    this.detail.set(null);
  }

  async pick(ev: Event, i: IncidentDto): Promise<void> {
    if (this.room(i) <= 0) return;
    const msg = await this.picker.add(ev);
    if (this.room(i) < 0) {
      while (this.room(i) < 0) this.picker.remove(this.picker.files().length - 1);
      await this.notify(
        this.i18n.t('incident.evidenceLimit', pickerParams(MAX_EVIDENCE)),
        'warning',
      );
    } else if (msg) await this.notify(this.i18n.t(msg, pickerParams(MAX_EVIDENCE)), 'warning');
  }

  async saveEvidence(i: IncidentDto): Promise<void> {
    const blobs = this.picker.blobs();
    // Las URLs locales se recrean desde IndexedDB; se liberan las de la selección.
    this.picker.clear();
    await this.store.addEvidence(i.id, blobs);
    await this.notify(this.i18n.t('incidents.evidenceSaved'), 'success');
  }

  private async notify(message: string, color: string): Promise<void> {
    await (await this.toast.create({ message, duration: 2500, color, position: 'top' })).present();
  }
}
