import { addDays, diffCalendarDays, localDate } from './dates.js';

/**
 * Ajustes configurables por centro (§1.1 regla 3 y 6). Se guardan en `Center.settings` (JSON).
 * Los colores de ANTIGÜEDAD de paseo son independientes de los colores de severidad/estado.
 */
export interface WalkAgeBand {
  /** Días mínimos (incluidos) desde el último paseo cerrado para aplicar la banda. */
  minDays: number;
  /** Clave de color de la paleta de antigüedad. */
  color: WalkAgeColor;
  label: string;
}

export type WalkAgeColor = 'green' | 'yellow' | 'orange' | 'lilac' | 'blue' | 'gray';

export interface CenterSettings {
  walkAgeBands: WalkAgeBand[];
  /** Duración objetivo del paseo en minutos (referencia, no obligatoria). */
  targetWalkMinutes: number;
  /** Rango aceptable; fuera de él se avisa sin impedir finalizar. */
  shortWalkMinutes: number;
  longWalkMinutes: number;
  /** Paseo ACTIVE más allá de este límite se señala para corrección/alerta. */
  abandonedWalkMinutes: number;
  /** Días sin paseo que generan alerta automática. */
  alertDaysWithoutWalk: number;
  /** Validez (horas) de la instantánea de permisos offline en la PWA. */
  offlineSnapshotMaxHours: number;
  /** Hora local «HH:MM» a la que se sirve cada turno de comida. */
  mealShiftTimes: MealShiftTimes;
  /**
   * Minutos tras la hora del turno sin ración registrada (o registrada como «no ha comido») que
   * generan una alerta automática. `null` = desactivado.
   */
  mealAlertMinutes: number | null;
  /** Minutos tras la hora del turno a partir de los cuales la alerta pasa a incidencia (gravedad alta). `null` = sin escalado. */
  mealIncidentMinutes: number | null;
  /**
   * Inicio de sesión en las tablets registradas: `true` muestra los avatares del personal del centro
   * para elegir usuario (solo se escribe la contraseña); `false` pide escribir el usuario.
   */
  loginUserPicker: boolean;
  /** Cada cuántos días toca limpiar un box o dependencia (por defecto; cada una puede tener el suyo). */
  cleaningIntervalDays: number;
}

export interface MealShiftTimes {
  MORNING: string;
  MIDDAY: string;
  EVENING: string;
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** «HH:MM» → minutos desde medianoche, o `null` si no es una hora válida. */
export function hhmmToMinutes(s: string): number | null {
  const m = HHMM.exec(s);
  return m ? +m[1]! * 60 + +m[2]! : null;
}

export const WALK_AGE_HEX: Record<WalkAgeColor, string> = {
  green: '#22c55e',
  yellow: '#eab308',
  orange: '#f97316',
  lilac: '#a78bfa',
  blue: '#3b82f6',
  gray: '#94a3b8',
};

export const DEFAULT_CENTER_SETTINGS: CenterSettings = {
  walkAgeBands: [
    { minDays: 1, color: 'green', label: '1 día' },
    { minDays: 2, color: 'orange', label: '2 días' },
    { minDays: 3, color: 'lilac', label: '3 días' },
    { minDays: 4, color: 'blue', label: '4+ días' },
  ],
  targetWalkMinutes: 30,
  shortWalkMinutes: 10,
  longWalkMinutes: 60,
  abandonedWalkMinutes: 120,
  alertDaysWithoutWalk: 3,
  offlineSnapshotMaxHours: 12,
  mealShiftTimes: { MORNING: '08:00', MIDDAY: '13:00', EVENING: '19:00' },
  mealAlertMinutes: 120,
  mealIncidentMinutes: 240,
  loginUserPicker: false,
  cleaningIntervalDays: 7,
};

/** Configuración de referencia de Help Guau (HG). */
export const HG_SETTINGS: CenterSettings = { ...DEFAULT_CENTER_SETTINGS };

/** Configuración de referencia de CAACB. */
export const CAACB_SETTINGS: CenterSettings = {
  ...DEFAULT_CENTER_SETTINGS,
  walkAgeBands: [
    { minDays: 1, color: 'yellow', label: '1 día' },
    { minDays: 2, color: 'orange', label: '2 días' },
    { minDays: 3, color: 'lilac', label: '3+ días' },
  ],
};

export function mergeCenterSettings(raw: unknown): CenterSettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_CENTER_SETTINGS;
  const r = raw as Partial<CenterSettings>;
  return {
    ...DEFAULT_CENTER_SETTINGS,
    ...r,
    walkAgeBands:
      Array.isArray(r.walkAgeBands) && r.walkAgeBands.length > 0
        ? [...r.walkAgeBands].sort((a, b) => a.minDays - b.minDays)
        : DEFAULT_CENTER_SETTINGS.walkAgeBands,
    mealShiftTimes: { ...DEFAULT_CENTER_SETTINGS.mealShiftTimes, ...(r.mealShiftTimes ?? {}) },
  };
}

export interface WalkAgeInfo {
  days: number | null;
  color: WalkAgeColor | null;
  hex: string | null;
  label: string;
}

/**
 * Banda de antigüedad para unos días sin paseo. 0 días (paseó hoy) → sin color.
 * `null` (nunca ha salido) → banda máxima.
 */
export function walkAgeInfo(days: number | null, settings: CenterSettings): WalkAgeInfo {
  const bands = settings.walkAgeBands;
  if (days === 0) return { days, color: null, hex: null, label: 'Hoy' };
  const top = bands[bands.length - 1];
  if (days === null) {
    return top
      ? { days, color: top.color, hex: WALK_AGE_HEX[top.color], label: 'Sin registro' }
      : { days, color: null, hex: null, label: 'Sin registro' };
  }
  let match: WalkAgeBand | undefined;
  for (const b of bands) if (days >= b.minDays) match = b;
  if (!match) return { days, color: null, hex: null, label: `${days} d` };
  return { days, color: match.color, hex: WALK_AGE_HEX[match.color], label: `${days} d` };
}

export type DurationCheck = 'SHORT' | 'OK' | 'LONG';

/** Aviso de duración fuera de rango (nunca bloquea la finalización). */
export function checkWalkDuration(minutes: number, settings: CenterSettings): DurationCheck {
  if (minutes < settings.shortWalkMinutes) return 'SHORT';
  if (minutes > settings.longWalkMinutes) return 'LONG';
  return 'OK';
}

/** Clave de deduplicación de la alerta «comida no registrada» de un perro, turno y día local. */
export function mealAlertKey(dogId: string, shift: 'MORNING' | 'MIDDAY' | 'EVENING', day: string): string {
  return `meal:${dogId}:${shift}:${day}`;
}

/** Nota con la que se resuelve sola la alerta de comida al registrar la ración. */
export const MEAL_AUTO_RESOLVE_NOTE = 'Ración registrada en el comedor.';

export type CleaningStatus = 'OK' | 'DUE' | 'OVERDUE' | 'NEVER';

export interface CleaningSchedule {
  /** Fecha local `YYYY-MM-DD` de la próxima limpieza; `null` si nunca se ha limpiado. */
  nextDue: string | null;
  /** Días que faltan (negativo = retraso); `null` si nunca se ha limpiado. */
  daysLeft: number | null;
  status: CleaningStatus;
}

/**
 * Próxima limpieza de un box o dependencia: día local de la última limpieza + intervalo.
 * Sin limpiezas registradas → `NEVER` (toca limpiar ya).
 */
export function cleaningSchedule(
  lastCleanedAt: Date | null | undefined,
  intervalDays: number,
  now: Date,
  timeZone: string,
): CleaningSchedule {
  if (!lastCleanedAt) return { nextDue: null, daysLeft: null, status: 'NEVER' };
  const nextDue = addDays(localDate(lastCleanedAt, timeZone), Math.max(1, intervalDays));
  const daysLeft = diffCalendarDays(localDate(now, timeZone), nextDue);
  return { nextDue, daysLeft, status: daysLeft > 0 ? 'OK' : daysLeft === 0 ? 'DUE' : 'OVERDUE' };
}
