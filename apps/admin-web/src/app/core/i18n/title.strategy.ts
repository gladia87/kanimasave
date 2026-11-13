import { Injectable, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18n } from './i18n.service';

/**
 * El `title` de cada ruta es una clave de catálogo. Se traduce al navegar y se vuelve a
 * traducir al cambiar de idioma, para que la pestaña del navegador coincida con la interfaz.
 */
@Injectable({ providedIn: 'root' })
export class I18nTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly i18n = inject(I18n);
  private key: string | undefined;

  constructor() {
    super();
    effect(() => {
      this.i18n.locale();
      this.apply();
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.key = this.buildTitle(snapshot);
    this.apply();
  }

  private apply(): void {
    const section = this.key ? this.i18n.tOr(this.key, this.key) : null;
    this.title.setTitle(section ? `KanimaSave · ${section}` : 'KanimaSave');
  }
}
