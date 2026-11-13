import { Injectable, Pipe, type PipeTransform, computed, inject, signal } from '@angular/core';
import {
  browserLocale,
  type Catalog,
  createTranslator,
  domainEs,
  intlLocale,
  isLocale,
  type DomainKey,
  type Locale,
  type PolicyReason,
  type TranslateParams,
} from '@kanimasave/shared';
// Subruta sin Three.js: el servicio está en el bundle inicial y no debe arrastrar el motor 3D.
import { SCENE_STRINGS_ES, type SceneStrings } from '@kanimasave/scene/strings';
import { es, type AppKey } from './es';

const STORAGE_KEY = 'kanimasave.locale';
/**
 * El castellano (referencia y respaldo) va en el bundle inicial; el catalán se descarga al
 * elegirlo o al arrancar si es el idioma guardado (el arranque lo espera: sin parpadeo).
 */
const catalogs: Record<Locale, Catalog> = { es: { ...domainEs, ...es }, ca: {} };
const translate = createTranslator(catalogs);
let caLoading: Promise<void> | null = null;

function loadCatalog(l: Locale): Promise<void> {
  if (l !== 'ca') return Promise.resolve();
  caLoading ??= Promise.all([import('./ca'), import('@kanimasave/shared/i18n/domain.ca')]).then(
    ([app, domain]) => {
      catalogs.ca = { ...domain.domainCa, ...app.ca };
    },
  );
  return caLoading;
}

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLocale(saved)) return saved;
  } catch {
    /* preferencia opcional */
  }
  return browserLocale();
}

/** Clave existente en el catálogo de la PWA o en el de dominio (comprobada por TypeScript). */
export type TKey = AppKey | DomainKey;

/**
 * Traducción en caliente (castellano y catalán). El idioma es una preferencia de la tablet
 * (localStorage), no de la persona: se puede cambiar en el acceso y en la cabecera.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  readonly locale = signal<Locale>(initialLocale());
  readonly intl = computed(() => intlLocale(this.locale()));
  private readonly fmt = computed(() => ({
    time: new Intl.DateTimeFormat(this.intl(), { hour: '2-digit', minute: '2-digit' }),
    dateTime: new Intl.DateTimeFormat(this.intl(), {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
  }));

  /** Catálogo del idioma inicial cargado (se espera en `provideAppInitializer`). */
  readonly ready: Promise<void>;

  constructor() {
    this.apply(this.locale());
    this.ready = loadCatalog(this.locale()).catch(() => this.locale.set('es'));
  }

  t(key: TKey, params?: TranslateParams): string {
    return translate(this.locale(), key, params);
  }

  /** Igual que `t`, pero si no existe la clave devuelve `fallback`. */
  tOr(key: string, fallback: string, params?: TranslateParams): string {
    const v = translate(this.locale(), key, params);
    return v === key ? fallback : v;
  }

  setLocale(l: Locale): void {
    void this.switchTo(l);
  }

  private async switchTo(l: Locale): Promise<void> {
    try {
      await loadCatalog(l);
    } catch {
      return; // sin red y sin caché: se mantiene el idioma actual
    }
    this.locale.set(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* opcional */
    }
    this.apply(l);
  }

  private apply(l: Locale): void {
    if (typeof document !== 'undefined') document.documentElement.lang = l;
  }

  /**
   * Mensaje de error traducido por su código estable (`error.CODE`). Un bloqueo de la política
   * local (`WALK_BLOCKED`) lleva el motivo en `details` y se traduce como tal.
   */
  error(e: unknown): string {
    const err = e as { code?: string; message?: string; details?: unknown };
    if (err?.code === 'WALK_BLOCKED' && err.details)
      return this.policy(err.details as Pick<PolicyReason, 'code' | 'message' | 'params'>);
    return err?.code
      ? this.tOr(`error.${err.code}`, err.message ?? err.code)
      : (err?.message ?? String(e));
  }

  /** Motivo de la política de paseo traducido por código. */
  policy(r: Pick<PolicyReason, 'code' | 'message' | 'params'>): string {
    const role = r.params?.['role'];
    return this.tOr(`policy.${r.code}`, r.message, {
      role: role ? this.tOr(`role.${role}`, role) : '',
    });
  }

  time(iso: string): string {
    return this.fmt().time.format(new Date(iso));
  }

  dateTime(iso: string): string {
    return this.fmt().dateTime.format(new Date(iso));
  }

  sceneStrings(): SceneStrings {
    const keys = Object.keys(SCENE_STRINGS_ES) as (keyof SceneStrings)[];
    return Object.fromEntries(
      keys.map((k) => [k, this.tOr(`scene.${k}`, SCENE_STRINGS_ES[k])]),
    ) as unknown as SceneStrings;
  }
}

/**
 * `{{ 'clave' | t }}` · `{{ 'clave' | t: { n: 3 } }}` · `{{ 'role.' + r | t }}`.
 * Impuro para reaccionar al cambio de idioma; `pnpm check:i18n` valida las claves literales.
 */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(key: string, params?: TranslateParams): string {
    return this.i18n.t(key as TKey, params);
  }
}
