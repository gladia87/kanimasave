import type { Permission } from '@kanimasave/shared';

/**
 * Tutorial guiado (Shepherd.js): definición declarativa de los pasos.
 *
 * Cada paso apunta a un elemento marcado con `data-tour="<target>"` en la plantilla y sus textos
 * están en los catálogos de i18n como `tour.<id>.title` y `tour.<id>.text` (castellano y catalán).
 * Si el elemento no existe o no es visible (sin datos, sin permiso, pantalla estrecha…) el paso se
 * muestra centrado, sin flecha, para que el texto siga teniendo sentido.
 *
 * Para añadir un paso: marque el elemento con `data-tour`, añada la entrada aquí y las dos claves
 * en `es.ts` y `ca.ts` (ver docs/tutorial-guiado.md).
 */

/** Áreas del tutorial: el recorrido completo las encadena; el centro de ayuda las ofrece sueltas. */
export const TOUR_MODULES = [
  'basics',
  'overview',
  'walks',
  'dogs',
  'alerts',
  'facility',
  'management',
] as const;
export type TourModule = (typeof TOUR_MODULES)[number];

export type TourPlacement =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-start'
  | 'top-end'
  | 'bottom-start'
  | 'bottom-end'
  | 'left-start'
  | 'right-start'
  | 'auto';

export interface TourStepDef {
  /** Identificador estable; también da nombre a las claves `tour.<id>.title|text`. */
  id: string;
  module: TourModule;
  /** Icono Keenicons que acompaña al título. */
  icon: string;
  /** Ruta a la que se navega antes de mostrar el paso (si no se está ya en ella). */
  route?: string;
  /** Valor de `data-tour` del elemento a resaltar. Sin él, el paso va centrado. */
  target?: string;
  /** Otros `data-tour` que se resaltan a la vez (p. ej. los enlaces de un grupo del menú). */
  extra?: string[];
  /** Posición del texto. Sin ella el elemento se resalta y el texto va centrado (regiones altas). */
  on?: TourPlacement;
  /** El paso solo se incluye si la persona tiene alguno de estos permisos. */
  perms?: Permission[];
  /** Solo en el recorrido completo (bienvenida y despedida). */
  fullTourOnly?: boolean;
}

export const TOUR_STEPS: readonly TourStepDef[] = [
  // Primeros pasos: el marco de la aplicación
  { id: 'welcome', module: 'basics', icon: 'ki-rocket', route: '/', fullTourOnly: true },
  { id: 'nav', module: 'basics', icon: 'ki-burger-menu-2', target: 'sidebar', on: 'right' },
  {
    id: 'center',
    module: 'basics',
    icon: 'ki-geolocation-home',
    target: 'center-switch',
    on: 'bottom-start',
  },
  {
    id: 'chips',
    module: 'basics',
    icon: 'ki-chart-line-up',
    target: 'header-kpis',
    on: 'bottom-end',
  },
  {
    id: 'user',
    module: 'basics',
    icon: 'ki-profile-circle',
    target: 'user-menu',
    on: 'bottom-end',
  },

  // Vista general
  {
    id: 'dashKpis',
    module: 'overview',
    icon: 'ki-home-3',
    route: '/',
    target: 'dash-kpis',
    on: 'bottom',
  },
  {
    id: 'dashScene',
    module: 'overview',
    icon: 'ki-abstract-26',
    route: '/',
    target: 'dash-scene',
    on: 'right',
  },
  {
    id: 'dashLive',
    module: 'overview',
    icon: 'ki-notification-status',
    route: '/',
    target: 'dash-live',
    on: 'left',
  },
  {
    id: 'dashFilters',
    module: 'overview',
    icon: 'ki-filter',
    route: '/',
    target: 'dash-filters',
    on: 'top',
  },

  // Paseos
  {
    id: 'boardList',
    module: 'walks',
    icon: 'ki-calendar-tick',
    route: '/lista-diaria',
    target: 'board-table',
  },
  {
    id: 'boardTools',
    module: 'walks',
    icon: 'ki-magnifier',
    route: '/lista-diaria',
    target: 'board-filters',
    on: 'bottom-start',
  },
  {
    id: 'boardStart',
    module: 'walks',
    icon: 'ki-route',
    route: '/lista-diaria',
    target: 'board-table',
    perms: ['walk.write'],
  },
  {
    id: 'live',
    module: 'walks',
    icon: 'ki-route',
    route: '/paseos',
    target: 'live-list',
    on: 'left',
  },

  // Perros
  {
    id: 'dogsList',
    module: 'dogs',
    icon: 'ki-abstract-26',
    route: '/perros',
    target: 'dogs-filters',
    on: 'bottom-start',
  },
  {
    id: 'dogsAdd',
    module: 'dogs',
    icon: 'ki-plus-squared',
    route: '/perros',
    target: 'dogs-actions',
    on: 'bottom-end',
    perms: ['dog.write', 'dog.import'],
  },

  // Alertas e incidencias
  {
    id: 'alertsList',
    module: 'alerts',
    icon: 'ki-notification-status',
    route: '/alertas',
    target: 'alerts-list',
    on: 'left',
  },
  {
    id: 'alertsFilters',
    module: 'alerts',
    icon: 'ki-filter',
    route: '/alertas',
    target: 'alerts-filters',
    on: 'top',
  },
  {
    id: 'tracking',
    module: 'alerts',
    icon: 'ki-kanban',
    route: '/seguimientos',
    target: 'tracking-board',
    on: 'top',
  },

  // Recinto y gestión: se explican sobre el propio menú
  {
    id: 'facility',
    module: 'facility',
    icon: 'ki-home-2',
    target: 'nav-group-facility',
    extra: ['nav-boxes', 'nav-vet', 'nav-dining', 'nav-cleaning'],
    on: 'right-start',
  },
  {
    id: 'management',
    module: 'management',
    icon: 'ki-setting-2',
    target: 'nav-group-management',
    extra: ['nav-team', 'nav-reports', 'nav-settings', 'nav-audit'],
    on: 'right-start',
    perms: ['walk.read.all', 'reports.read', 'center.settings', 'audit.read'],
  },

  // Despedida
  {
    id: 'help',
    module: 'basics',
    icon: 'ki-question-2',
    target: 'help-button',
    on: 'bottom-end',
    fullTourOnly: true,
  },
];

/**
 * Pasos aplicables: todo el recorrido o solo un área, filtrados por los permisos de la persona.
 * Función pura para poder probarla sin DOM.
 */
export function selectTourSteps(
  can: (p: Permission) => boolean,
  module?: TourModule,
  steps: readonly TourStepDef[] = TOUR_STEPS,
): TourStepDef[] {
  const allowed = steps.filter((s) => !s.perms || s.perms.some((p) => can(p)));
  if (!module) {
    // Orden del recorrido completo: por área y, dentro de cada área, el de la lista; la
    // despedida (ayuda) siempre al final.
    const order = (s: TourStepDef) =>
      s.id === 'help' ? TOUR_MODULES.length : TOUR_MODULES.indexOf(s.module);
    return allowed
      .map((s, i) => ({ s, i }))
      .sort((a, b) => order(a.s) - order(b.s) || a.i - b.i)
      .map(({ s }) => s);
  }
  return allowed.filter((s) => s.module === module && !s.fullTourOnly);
}

/** Áreas con al menos un paso visible para la persona (para el centro de ayuda). */
export function availableModules(can: (p: Permission) => boolean): TourModule[] {
  return TOUR_MODULES.filter((m) => selectTourSteps(can, m).length > 0);
}
