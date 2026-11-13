/**
 * Utilidades de fecha por zona horaria del centro. El cambio de día se calcula con la fecha LOCAL
 * del centro (no UTC), lo que hace el cálculo inmune a los cambios de horario (DST).
 */

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

/** Devuelve la fecha local `YYYY-MM-DD` de un instante en la zona horaria indicada. */
export function localDate(instant: Date, timeZone: string): string {
  const parts = formatter(timeZone).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const hourFormatterCache = new Map<string, Intl.DateTimeFormat>();

/** Hora local (0-23) de un instante en la zona horaria indicada. */
export function localHour(instant: Date, timeZone: string): number {
  let f = hourFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' });
    hourFormatterCache.set(timeZone, f);
  }
  return Number(f.formatToParts(instant).find((p) => p.type === 'hour')?.value ?? 0) % 24;
}

const timeFormatterCache = new Map<string, Intl.DateTimeFormat>();

/** Hora local «HH:MM» de un instante en la zona horaria indicada. */
export function localTime(instant: Date, timeZone: string): string {
  let f = timeFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    timeFormatterCache.set(timeZone, f);
  }
  const parts = f.formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('hour').padStart(2, '0')}:${get('minute').padStart(2, '0')}`;
}

/** Suma días naturales a una fecha `YYYY-MM-DD`. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Turno de comedor según la hora local: mañana (<11h), mediodía (<17h) y tarde. */
export function mealShiftAt(instant: Date, timeZone: string): 'MORNING' | 'MIDDAY' | 'EVENING' {
  const h = localHour(instant, timeZone);
  return h < 11 ? 'MORNING' : h < 17 ? 'MIDDAY' : 'EVENING';
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(s: string): boolean {
  const m = ISO_DATE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!;
}

/** Diferencia en días naturales entre dos fechas `YYYY-MM-DD` (b - a). */
export function diffCalendarDays(a: string, b: string): number {
  const pa = ISO_DATE.exec(a);
  const pb = ISO_DATE.exec(b);
  if (!pa || !pb) throw new Error(`Fecha inválida: ${a} / ${b}`);
  const ta = Date.UTC(+pa[1]!, +pa[2]! - 1, +pa[3]!);
  const tb = Date.UTC(+pb[1]!, +pb[2]! - 1, +pb[3]!);
  return Math.round((tb - ta) / 86_400_000);
}

/**
 * Días locales desde el último paseo CERRADO. `null` si nunca ha salido.
 * 0 = ha salido hoy; 1 = salió ayer; etc.
 */
export function daysSinceLastWalk(
  lastClosedWalkEndedAt: Date | null | undefined,
  now: Date,
  timeZone: string,
): number | null {
  if (!lastClosedWalkEndedAt) return null;
  return Math.max(0, diffCalendarDays(localDate(lastClosedWalkEndedAt, timeZone), localDate(now, timeZone)));
}

/** Minutos enteros entre dos instantes. */
export function minutesBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 60_000);
}

/** Rango UTC [start, end) que cubre el día local `date` en `timeZone`. */
export function localDayRangeUtc(date: string, timeZone: string): { start: Date; end: Date } {
  const m = ISO_DATE.exec(date);
  if (!m) throw new Error(`Fecha inválida: ${date}`);
  const y = +m[1]!;
  const mo = +m[2]! - 1;
  const d = +m[3]!;
  return { start: zonedMidnightToUtc(y, mo, d, timeZone), end: zonedMidnightToUtc(y, mo, d + 1, timeZone) };
}

function zonedMidnightToUtc(y: number, mo: number, d: number, timeZone: string): Date {
  // Aproximación iterativa: parte de medianoche UTC y corrige con el offset real de la zona.
  const guess = Date.UTC(y, mo, d);
  let t = guess;
  for (let i = 0; i < 3; i++) {
    const offset = tzOffsetMinutes(new Date(t), timeZone);
    t = guess - offset * 60_000;
  }
  return new Date(t);
}

const offsetFormatterCache = new Map<string, Intl.DateTimeFormat>();

/** Offset (minutos) de la zona respecto a UTC en un instante. Europa/Madrid invierno = 60. */
export function tzOffsetMinutes(instant: Date, timeZone: string): number {
  let f = offsetFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    offsetFormatterCache.set(timeZone, f);
  }
  const parts = f.formatToParts(instant);
  const get = (t: string) => +(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}
