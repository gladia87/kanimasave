import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LOCALES, isLocale } from '@kanimasave/shared';
import { IonSegment, IonSegmentButton, IonLabel } from '@ionic/angular';
import { I18n, TPipe } from './i18n.service';

/** Cambio de idioma de la tablet (botones grandes, aptos para uso con guantes). */
@Component({
  selector: 'cnp-locale-switch',
  imports: [IonSegment, IonSegmentButton, IonLabel, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-segment
      [value]="i18n.locale()"
      (ionChange)="set($event.detail.value)"
      [attr.aria-label]="'app.language' | t"
      data-testid="locale-select"
    >
      @for (l of locales; track l.code) {
        <ion-segment-button [value]="l.code" [attr.data-testid]="'locale-' + l.code"
          ><ion-label>{{ l.label }}</ion-label></ion-segment-button
        >
      }
    </ion-segment>
  `,
  styles: `
    ion-segment {
      max-width: 260px;
    }
  `,
})
export class LocaleSwitchComponent {
  readonly i18n = inject(I18n);
  readonly locales = LOCALES;

  set(v: unknown): void {
    if (isLocale(v)) this.i18n.setLocale(v);
  }
}
