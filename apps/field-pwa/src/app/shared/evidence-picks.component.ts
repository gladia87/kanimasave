import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IonIcon, IonInput } from '@ionic/angular';
import { TPipe } from '../core/i18n/i18n.service';
import { CAPTION_MAX, type EvidencePicker } from './evidence-picker';

/**
 * Evidencias seleccionadas y aún sin guardar: previsualización, pie de foto opcional y botón
 * para quitarla. Se usa en el alta de incidencia y al añadir evidencias a una ya registrada.
 */
@Component({
  selector: 'cnp-evidence-picks',
  imports: [TPipe, IonIcon, IonInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (f of picker().files(); track f.url; let i = $index) {
      <div class="pick">
        <div class="media">
          @if (f.video) {
            <video
              [src]="f.url"
              muted
              playsinline
              preload="metadata"
              [attr.aria-label]="'incident.videoAlt' | t: { n: i + 1 }"
            ></video>
            <span class="badge"><ion-icon name="videocam-outline" aria-hidden="true" /></span>
          } @else {
            <img [src]="f.url" [alt]="'incident.photoAlt' | t: { n: i + 1 }" />
          }
        </div>
        <ion-input
          class="caption"
          fill="outline"
          labelPlacement="stacked"
          [label]="'incident.caption' | t"
          [placeholder]="'incident.captionPlaceholder' | t"
          [value]="f.caption"
          [maxlength]="captionMax"
          [counter]="false"
          (ionInput)="picker().setCaption(i, $event.detail.value ?? '')"
          data-testid="evidence-caption"
        />
        <button
          type="button"
          class="remove"
          (click)="picker().remove(i)"
          [attr.aria-label]="'incident.removePhoto' | t: { n: i + 1 }"
        >
          <ion-icon name="close-outline" aria-hidden="true" />
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 10px;
      margin-top: 10px;
    }
    :host:empty {
      display: none;
    }
    .pick {
      display: grid;
      grid-template-columns: 88px 1fr 40px;
      gap: 10px;
      align-items: center;
    }
    .media {
      position: relative;
      width: 88px;
      aspect-ratio: 1;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #262a5e;
    }
    .media img,
    .media video {
      width: 100%;
      height: 100%;
      object-fit: cover;
      background: #000;
      display: block;
    }
    .badge {
      position: absolute;
      left: 4px;
      bottom: 4px;
      background: #000b;
      color: #fff;
      border-radius: 999px;
      padding: 2px 5px;
      display: grid;
      place-items: center;
    }
    .remove {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      border: 0;
      background: #262a5e;
      color: #fff;
      font-size: 22px;
      display: grid;
      place-items: center;
    }
  `,
})
export class EvidencePicksComponent {
  readonly picker = input.required<EvidencePicker>();
  readonly captionMax = CAPTION_MAX;
}
