import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LOCALES, isLocale } from '@kanimasave/shared';
import { I18n, TPipe } from './i18n.service';

/** Selector de idioma para pantallas sin sesión (acceso, registro). */
@Component({
  selector: 'cnp-locale-switch',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="flex items-center gap-2 text-sm text-muted-foreground">
      <i class="ki-filled ki-message-text"></i>
      <span class="sr-only">{{ 'shell.language' | t }}</span>
      <select
        class="kt-select kt-select-sm w-32"
        [value]="i18n.locale()"
        (change)="set($event)"
        data-testid="locale-select"
      >
        @for (l of locales; track l.code) {
          <option [value]="l.code">{{ l.label }}</option>
        }
      </select>
    </label>
  `,
})
export class LocaleSwitchComponent {
  readonly i18n = inject(I18n);
  readonly locales = LOCALES;

  set(ev: Event): void {
    const v = (ev.target as HTMLSelectElement).value;
    if (isLocale(v)) this.i18n.setLocale(v);
  }
}
