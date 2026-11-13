let currentIntl = 'es-ES';
const cache = new Map<string, Intl.DateTimeFormat>();

/** Lo fija el servicio I18n al cambiar de idioma. Zona horaria del centro: Europe/Madrid. */
export function setFormatLocale(intl: string): void {
  currentIntl = intl;
}

function fmt(kind: 'time' | 'date' | 'dateTime'): Intl.DateTimeFormat {
  const key = `${currentIntl}:${kind}`;
  let f = cache.get(key);
  if (!f) {
    const opts: Intl.DateTimeFormatOptions =
      kind === 'time'
        ? { hour: '2-digit', minute: '2-digit' }
        : kind === 'date'
          ? { day: '2-digit', month: 'short', year: 'numeric' }
          : { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' };
    f = new Intl.DateTimeFormat(currentIntl, { ...opts, timeZone: 'Europe/Madrid' });
    cache.set(key, f);
  }
  return f;
}

export const fmtTime = (iso: string | null | undefined) =>
  iso ? fmt('time').format(new Date(iso)) : '—';
export const fmtDate = (iso: string | null | undefined) =>
  iso ? fmt('date').format(new Date(iso)) : '—';
export const fmtDateTime = (iso: string | null | undefined) =>
  iso ? fmt('dateTime').format(new Date(iso)) : '—';

/** Fecha larga «mar, 10 nov 2026» y hora del reloj de cabecera. */
export function fmtToday(d: Date): string {
  return new Intl.DateTimeFormat(currentIntl, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}
export function fmtClock(d: Date, seconds = false): string {
  return new Intl.DateTimeFormat(currentIntl, {
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
  }).format(d);
}

export function fmtAgo(iso: string | null | undefined): string {
  if (!iso) return '—';
  const rel = new Intl.RelativeTimeFormat(currentIntl, { numeric: 'auto' });
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (Math.abs(mins) < 60) return rel.format(-mins, 'minute');
  const h = Math.round(mins / 60);
  if (Math.abs(h) < 48) return rel.format(-h, 'hour');
  return rel.format(-Math.round(h / 24), 'day');
}

export const minutesSince = (iso: string) =>
  Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
