import type { TKey } from '../../core/i18n/i18n.service';

/**
 * Preguntas frecuentes del centro de ayuda. Los textos están en los catálogos de i18n:
 * categoría `faqCat.<cat>`, pregunta `faq.<id>.q` y respuesta `faq.<id>.a`.
 * `link` (opcional) añade un acceso directo a la pantalla de la que habla la respuesta.
 */
export const FAQ_CATEGORIES = [
  'start',
  'walks',
  'dogs',
  'alerts',
  'facility',
  'tablet',
  'data',
] as const;
export type FaqCategory = (typeof FAQ_CATEGORIES)[number];

export interface FaqItem {
  id: string;
  cat: FaqCategory;
  link?: { path: string; label: TKey };
}

export const FAQ_ICONS: Record<FaqCategory, string> = {
  start: 'ki-rocket',
  walks: 'ki-route',
  dogs: 'ki-abstract-26',
  alerts: 'ki-notification-status',
  facility: 'ki-home-2',
  tablet: 'ki-tablet',
  data: 'ki-shield-tick',
};

export const FAQ: readonly FaqItem[] = [
  { id: 'access', cat: 'start' },
  { id: 'password', cat: 'start' },
  { id: 'roles', cat: 'start' },
  { id: 'center', cat: 'start' },
  { id: 'prefs', cat: 'start' },
  { id: 'live', cat: 'start' },
  { id: 'startWalk', cat: 'walks', link: { path: '/lista-diaria', label: 'nav.dailyBoard' } },
  { id: 'blocked', cat: 'walks' },
  { id: 'finishWalk', cat: 'walks', link: { path: '/paseos', label: 'nav.liveWalks' } },
  { id: 'fixWalk', cat: 'walks', link: { path: '/paseos', label: 'nav.liveWalks' } },
  { id: 'priority', cat: 'walks', link: { path: '/lista-diaria', label: 'nav.dailyBoard' } },
  { id: 'gps', cat: 'walks' },
  { id: 'findDog', cat: 'dogs', link: { path: '/perros', label: 'nav.dogs' } },
  { id: 'addDog', cat: 'dogs', link: { path: '/perros', label: 'nav.dogs' } },
  { id: 'authorize', cat: 'dogs' },
  { id: 'moveDog', cat: 'dogs' },
  { id: 'incident', cat: 'alerts', link: { path: '/alertas', label: 'nav.alerts' } },
  { id: 'alertVsIncident', cat: 'alerts' },
  { id: 'resolveAlert', cat: 'alerts', link: { path: '/alertas', label: 'nav.alerts' } },
  { id: 'tracking', cat: 'alerts', link: { path: '/seguimientos', label: 'nav.tracking' } },
  { id: 'vetNotice', cat: 'facility', link: { path: '/veterinaria', label: 'nav.vet' } },
  { id: 'meds', cat: 'facility', link: { path: '/veterinaria', label: 'nav.vet' } },
  { id: 'meal', cat: 'facility', link: { path: '/comedor', label: 'nav.dining' } },
  { id: 'cleaning', cat: 'facility', link: { path: '/limpieza', label: 'nav.cleaning' } },
  { id: 'tabletApp', cat: 'tablet' },
  { id: 'tabletSetup', cat: 'tablet' },
  { id: 'offline', cat: 'tablet' },
  { id: 'audit', cat: 'data' },
  { id: 'photos', cat: 'data' },
];

/** Minúsculas y sin tildes, para buscar «medicacion» y encontrar «medicación». */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}
