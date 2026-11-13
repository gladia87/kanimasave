/**
 * Núcleo de traducción sin dependencias (web, PWA y escena).
 *
 * Catálogos planos `clave → texto`. Interpolación:
 *  - `{nombre}`              → valor del parámetro
 *  - `{count|perro|perros}`  → singular si count === 1, plural en otro caso
 * El catálogo castellano es la referencia: los demás se tipan contra él, de modo que una clave
 * sin traducir es un error de compilación.
 */
export type Locale = 'es' | 'ca';

export const DEFAULT_LOCALE: Locale = 'es';

export const LOCALES: readonly { code: Locale; label: string; intl: string }[] = [
  { code: 'es', label: 'Castellano', intl: 'es-ES' },
  { code: 'ca', label: 'Català', intl: 'ca-ES' },
];

export type TranslateParams = Record<string, string | number | null | undefined>;

export function isLocale(v: unknown): v is Locale {
  return v === 'es' || v === 'ca';
}

export function intlLocale(l: Locale): string {
  return LOCALES.find((x) => x.code === l)?.intl ?? 'es-ES';
}

const PLACEHOLDER = /\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g;

export function interpolate(text: string, params?: TranslateParams): string {
  if (!params) return text;
  return text.replace(PLACEHOLDER, (whole, name: string, one?: string, other?: string) => {
    const v = params[name];
    if (one !== undefined && other !== undefined) return Number(v) === 1 ? one : other;
    return v === undefined || v === null ? whole : String(v);
  });
}

export type Catalog = Record<string, string>;

/** Traductor puro: busca en el idioma activo, después en castellano y, si no, devuelve la clave. */
export function createTranslator(catalogs: Record<Locale, Catalog>) {
  return (locale: Locale, key: string, params?: TranslateParams): string => {
    const text = catalogs[locale]?.[key] ?? catalogs.es[key];
    return text === undefined ? key : interpolate(text, params);
  };
}

/** Detecta el idioma preferido del navegador entre los soportados. */
export function browserLocale(): Locale {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
  for (const l of navigator.languages ?? [navigator.language]) {
    const code = l.toLowerCase().slice(0, 2);
    if (isLocale(code)) return code;
  }
  return DEFAULT_LOCALE;
}
