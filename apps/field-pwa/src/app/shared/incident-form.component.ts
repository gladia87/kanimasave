import {
  ChangeDetectionStrategy,
  Component,
  type OnDestroy,
  type OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Severity } from '@kanimasave/shared';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonItem,
  IonList,
  IonNote,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonToggle,
  ToastController,
} from '@ionic/angular';
import type { LocalWalk } from '../core/db';
import { FieldStore } from '../core/field-store.service';
import { I18n, TPipe } from '../core/i18n/i18n.service';
import { EvidencePicker, pickerParams } from './evidence-picker';
import { EvidencePicksComponent } from './evidence-picks.component';

/** Tipos de incidencia que afectan a un perro. */
export const DOG_INCIDENT_TYPES = [
  'Conducta',
  'Lesión o salud observada',
  'Pelea',
  'Mordedura',
  'Fuga o escape',
  'Otro',
] as const;
/** Tipos de incidencia general (sin perro). */
export const GENERAL_INCIDENT_TYPES = ['Instalaciones', 'Material', 'Otro'] as const;
export const INCIDENT_SEVERITIES: Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
/** Fotos por incidencia nueva (la API admite hasta 10 contando las añadidas después). */
export const MAX_NEW_EVIDENCE = 6;

/**
 * Alta de incidencia (contenido de un `ion-modal`): opcionalmente asociada a un paseo en curso,
 * con perro, tipo, gravedad, descripción y fotos de evidencia. Funciona sin conexión.
 */
@Component({
  selector: 'cnp-incident-form',
  imports: [
    FormsModule,
    TPipe,
    IonContent,
    IonList,
    IonItem,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonButton,
    IonIcon,
    IonNote,
    IonToggle,
    EvidencePicksComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Dentro de un ion-modal, el host debe ser `.ion-page` para que ion-content tenga altura
  // (si no, el modal se abre vacío).
  host: { class: 'ion-page' },
  template: `
    <ion-content class="ion-padding">
      <h2>{{ 'incident.newTitle' | t }}</h2>
      <ion-list>
        @if (walks().length) {
          <ion-item>
            <ion-select
              [label]="'incident.walk' | t"
              [value]="walkId()"
              (ionChange)="setWalk($event.detail.value)"
              data-testid="incident-walk"
            >
              <ion-select-option value="">{{ 'incident.noWalk' | t }}</ion-select-option>
              @for (w of walks(); track w.id) {
                <ion-select-option [value]="w.id">{{ walkLabel(w) }}</ion-select-option>
              }
            </ion-select>
          </ion-item>
        }
        <ion-item>
          <ion-toggle
            [checked]="aboutDog()"
            (ionChange)="setAboutDog($event.detail.checked)"
            data-testid="incident-about-dog"
            >{{ 'incident.aboutDog' | t }}</ion-toggle
          >
        </ion-item>
        @if (aboutDog()) {
          <ion-item>
            <ion-select
              [label]="'incident.dog' | t"
              [placeholder]="'incident.chooseDog' | t"
              [value]="dogId()"
              (ionChange)="dogId.set($event.detail.value ?? '')"
              data-testid="incident-dog"
            >
              @for (d of dogOptions(); track d.id) {
                <ion-select-option [value]="d.id">{{ d.label }}</ion-select-option>
              }
            </ion-select>
          </ion-item>
        } @else {
          <ion-item lines="none">
            <ion-note>{{ 'incident.general' | t }}</ion-note>
          </ion-item>
        }
        <ion-item>
          <ion-select
            [label]="'incident.type' | t"
            [value]="type()"
            (ionChange)="type.set($event.detail.value)"
            data-testid="incident-type"
          >
            @for (t of types(); track t) {
              <ion-select-option [value]="t">{{ 'incidentType.' + t | t }}</ion-select-option>
            }
          </ion-select>
        </ion-item>
        <ion-item>
          <ion-select [label]="'incident.severity' | t" [(ngModel)]="severity">
            @for (s of severities; track s) {
              <ion-select-option [value]="s">{{ 'severity.' + s | t }}</ion-select-option>
            }
          </ion-select>
        </ion-item>
      </ion-list>
      <ion-textarea
        [(ngModel)]="description"
        [placeholder]="'incident.describe' | t"
        [autoGrow]="true"
        fill="outline"
        [maxlength]="2000"
        data-testid="incident-description"
      />

      <h3 class="ev-title">
        {{ 'incident.evidence' | t: { count: picker.files().length, max: max } }}
      </h3>
      <div class="ev-actions">
        <ion-button
          fill="outline"
          (click)="camera.click()"
          [disabled]="picker.files().length >= max"
          ><ion-icon slot="start" name="camera-outline" />{{ 'incident.takePhoto' | t }}</ion-button
        >
        <ion-button
          fill="outline"
          (click)="recorder.click()"
          [disabled]="picker.files().length >= max"
          data-testid="incident-record-video"
          ><ion-icon slot="start" name="videocam-outline" />{{
            'incident.recordVideo' | t
          }}</ion-button
        >
        <ion-button
          fill="outline"
          (click)="gallery.click()"
          [disabled]="picker.files().length >= max"
          ><ion-icon slot="start" name="images-outline" />{{ 'incident.gallery' | t }}</ion-button
        >
        <input
          #camera
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          (change)="pick($event)"
        />
        <input
          #recorder
          type="file"
          accept="video/*"
          capture="environment"
          hidden
          (change)="pick($event)"
        />
        <input
          #gallery
          type="file"
          accept="image/*,video/mp4,video/quicktime,video/webm,video/*"
          multiple
          hidden
          (change)="pick($event)"
          data-testid="incident-files"
        />
      </div>
      <cnp-evidence-picks [picker]="picker" />
      <ion-note class="hint">{{ 'incident.evidenceHint' | t }}</ion-note>

      <div class="actions">
        <ion-button fill="outline" size="large" (click)="closed.emit()">{{
          'common.cancel' | t
        }}</ion-button>
        <ion-button
          size="large"
          [disabled]="
            description.trim().length < 3 || (aboutDog() && !dogId()) || busy() || picker.busy()
          "
          (click)="save()"
          data-testid="incident-save"
          >{{ 'incident.register' | t }}</ion-button
        >
      </div>
    </ion-content>
  `,
  styles: `
    .ev-title {
      margin: 18px 0 8px;
      font-size: 16px;
    }
    .ev-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .hint {
      display: block;
      margin-top: 8px;
      font-size: 13px;
    }
    .actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      margin-top: 16px;
      flex-wrap: wrap;
    }
  `,
})
export class IncidentFormComponent implements OnInit, OnDestroy {
  private readonly store = inject(FieldStore);
  private readonly toast = inject(ToastController);
  readonly i18n = inject(I18n);
  /** Paseos en curso a los que se puede asociar. */
  readonly walks = input<LocalWalk[]>([]);
  /** Paseo preseleccionado (p. ej. desde «Mis paseos»). */
  readonly presetWalkId = input<string | null>(null);
  readonly closed = output<void>();

  readonly severities = INCIDENT_SEVERITIES;
  readonly max = MAX_NEW_EVIDENCE;
  readonly picker = new EvidencePicker(MAX_NEW_EVIDENCE);
  readonly walkId = signal('');
  readonly busy = signal(false);
  /** Binario: la incidencia es de un perro (tipos de perro) o general (instalaciones, material…). */
  readonly aboutDog = signal(true);
  readonly dogId = signal('');
  readonly type = signal<string>(DOG_INCIDENT_TYPES[0]);
  readonly types = computed<readonly string[]>(() =>
    this.aboutDog() ? DOG_INCIDENT_TYPES : GENERAL_INCIDENT_TYPES,
  );
  severity: Severity = 'MEDIUM';
  description = '';

  readonly dogOptions = computed(() => {
    const w = this.walks().find((x) => x.id === this.walkId());
    if (w) return w.dogs.map((d) => ({ id: d.dogId, label: this.dogLabel(d.boxCode, d.name) }));
    return [...this.store.dogs()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((d) => ({ id: d.id, label: this.dogLabel(d.boxCode, d.name) }));
  });

  ngOnInit(): void {
    const preset = this.presetWalkId();
    const walks = this.walks();
    // Con un único paseo en curso, se asocia por defecto (se puede quitar).
    const id = preset ?? (walks.length === 1 ? walks[0]!.id : '');
    this.walkId.set(walks.some((w) => w.id === id) ? id : '');
    this.syncDog();
  }

  setWalk(v: unknown): void {
    this.walkId.set(typeof v === 'string' ? v : '');
    this.syncDog();
  }

  setAboutDog(on: boolean): void {
    this.aboutDog.set(on);
    if (!this.types().includes(this.type())) this.type.set(this.types()[0]!);
    this.syncDog();
  }

  /** Descarta un perro que ya no es del paseo; si el paseo lleva un único perro, lo elige. */
  private syncDog(): void {
    const opts = this.dogOptions();
    if (this.dogId() && !opts.some((d) => d.id === this.dogId())) this.dogId.set('');
    if (!this.dogId() && this.walkId() && opts.length === 1) this.dogId.set(opts[0]!.id);
  }

  walkLabel(w: LocalWalk): string {
    return `${this.i18n.time(w.startedAt)} · ${w.dogs.map((d) => d.name).join(', ')}`;
  }

  private dogLabel(box: string | null, name: string): string {
    return box ? `${box} · ${name}` : name;
  }

  async pick(ev: Event): Promise<void> {
    const msg = await this.picker.add(ev);
    if (msg) await this.notify(this.i18n.t(msg, pickerParams(this.max)), 'warning');
  }

  async save(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await this.store.reportIncident({
        walkId: this.walkId() || undefined,
        dogId: (this.aboutDog() && this.dogId()) || undefined,
        type: this.type(),
        severity: this.severity,
        description: this.description.trim(),
        evidence: this.picker.items(),
      });
      await this.notify(this.i18n.t('incident.saved'), 'success');
      this.closed.emit();
    } catch (e) {
      await this.notify(this.i18n.error(e), 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  private async notify(message: string, color: string): Promise<void> {
    await (await this.toast.create({ message, duration: 2500, color, position: 'top' })).present();
  }

  ngOnDestroy(): void {
    this.picker.clear();
  }
}
