import { Injectable, Pipe, type PipeTransform, computed, inject, signal } from '@angular/core';
import {
  browserLocale,
  type Catalog,
  createTranslator,
  domainEs,
  type DomainKey,
  intlLocale,
  isLocale,
  type Locale,
  type PolicyReason,
  type TranslateParams,
} from '@kanimasave/shared';
// Subruta sin Three.js: el servicio está en el bundle inicial y no debe arrastrar el motor 3D.
import { SCENE_STRINGS_ES, type SceneStrings } from '@kanimasave/scene/strings';
import { setFormatLocale } from '../../shared/format';
import { es, type AppKey } from './es';
import type { HelpKey } from './help.es';

const STORAGE_KEY = 'kanimasave.locale';
/**
 * El castellano (referencia y respaldo) va en el bundle inicial; el catalán se descarga al
 * elegirlo o al arrancar si es el idioma guardado (el arranque lo espera: sin parpadeo).
 */
const catalogs: Record<Locale, Catalog> = { es: { ...domainEs, ...es }, ca: {} };
const translate = createTranslator(catalogs);
let caLoading: Promise<void> | null = null;
/** Textos del tutorial guiado y del centro de ayuda (largos): se descargan al pedirlos. */
let helpRequested = false;
const helpLoading: Partial<Record<Locale, Promise<void>>> = {};

function loadCatalog(l: Locale): Promise<void> {
  if (l !== 'ca') return Promise.resolve();
  caLoading ??= Promise.all([import('./ca'), import('@kanimasave/shared/i18n/domain.ca')]).then(
    ([app, domain]) => {
      catalogs.ca = { ...catalogs.ca, ...domain.domainCa, ...app.ca };
    },
  );
  return caLoading;
}

/** Incorpora al catálogo los textos de ayuda del idioma (el castellano siempre, como respaldo). */
function loadHelpCatalog(l: Locale): Promise<void> {
  helpLoading.es ??= import('./help.es').then((m) => {
    Object.assign(catalogs.es, m.helpEs);
  });
  if (l === 'ca')
    helpLoading.ca ??= Promise.all([helpLoading.es, loadCatalog('ca'), import('./help.ca')]).then(
      ([, , m]) => {
        Object.assign(catalogs.ca, m.helpCa);
      },
    );
  return Promise.all([helpLoading.es, helpLoading[l]]).then(() => undefined);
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

/** Clave existente en el catálogo de la app o en el de dominio (comprobada por TypeScript). */
export type TKey = AppKey | DomainKey | HelpKey;

/**
 * Traducción en caliente (castellano y catalán) basada en signals: al cambiar el idioma se
 * re-renderiza todo lo que use `| t` o `i18n.t()` dentro de una plantilla o `computed`.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  readonly locale = signal<Locale>(initialLocale());
  readonly intl = computed(() => intlLocale(this.locale()));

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

  /**
   * Descarga los textos del tutorial guiado y del centro de ayuda (resolver de `/ayuda` y antes de
   * iniciar el tutorial). Una vez pedidos, se cargan también al cambiar de idioma.
   */
  loadHelp(): Promise<void> {
    helpRequested = true;
    return loadHelpCatalog(this.locale());
  }

  private async switchTo(l: Locale): Promise<void> {
    try {
      await loadCatalog(l);
      if (helpRequested) await loadHelpCatalog(l);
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
    setFormatLocale(intlLocale(l));
    if (typeof document !== 'undefined') document.documentElement.lang = l;
  }

  /** Mensaje de error traducido por su código estable (`error.CODE`); si no, el del servidor. */
  error(e: unknown): string {
    const err = e as { code?: string; message?: string };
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

  sceneStrings(): SceneStrings {
    const k = (key: keyof SceneStrings) => this.tOr(`scene.${key}`, SCENE_STRINGS_ES[key]);
    return Object.fromEntries(
      (Object.keys(SCENE_STRINGS_ES) as (keyof SceneStrings)[]).map((key) => [key, k(key)]),
    ) as unknown as SceneStrings;
  }
}

/**
 * `{{ 'clave' | t }}` · `{{ 'clave' | t: { n: 3 } }}` · `{{ 'role.' + r | t }}`.
 * Acepta claves compuestas en plantilla (prefijo + valor de enumerado); `pnpm check:i18n`
 * verifica que las claves literales existen. Impuro para reaccionar al cambio de idioma.
 */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(key: string, params?: TranslateParams): string {
    return this.i18n.t(key as TKey, params);
  }
}
