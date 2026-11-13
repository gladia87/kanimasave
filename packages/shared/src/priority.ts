export interface PrioritizableDog {
  id: string;
  name: string;
  boxCode: string | null;
  needsEarlyWalk: boolean;
  /** Días desde el último paseo cerrado; `null` si nunca ha salido. */
  daysSinceLastWalk: number | null;
  /** Ya tiene un paseo activo: se manda al final de la lista operativa. */
  onWalk?: boolean;
  /** No disponible: tras los disponibles. */
  unavailable?: boolean;
}

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/**
 * Orden de la lista diaria (§1.1 regla 2):
 *  1. Disponibles y sin paseo activo antes que el resto.
 *  2. `needsEarlyWalk` («aguanta el pipí») primero.
 *  3. Más días desde el último paseo cerrado (sin registro = máximo).
 *  4. Box y nombre como desempate estable.
 */
export function compareDailyPriority(a: PrioritizableDog, b: PrioritizableDog): number {
  const rank = (d: PrioritizableDog) => (d.unavailable ? 2 : d.onWalk ? 1 : 0);
  const r = rank(a) - rank(b);
  if (r !== 0) return r;
  if (a.needsEarlyWalk !== b.needsEarlyWalk) return a.needsEarlyWalk ? -1 : 1;
  const da = a.daysSinceLastWalk ?? Number.POSITIVE_INFINITY;
  const db = b.daysSinceLastWalk ?? Number.POSITIVE_INFINITY;
  if (da !== db) return db - da;
  const box = collator.compare(a.boxCode ?? '~', b.boxCode ?? '~');
  if (box !== 0) return box;
  const n = collator.compare(a.name, b.name);
  return n !== 0 ? n : a.id.localeCompare(b.id);
}

export function sortDailyBoard<T extends PrioritizableDog>(dogs: readonly T[]): T[] {
  return [...dogs].sort(compareDailyPriority);
}

/** Identificador visible obligatorio: box + nombre (nunca solo el nombre). */
export function dogDisplayName(dog: { name: string; boxCode: string | null }): string {
  return dog.boxCode ? `${dog.boxCode} · ${dog.name}` : `(sin box) · ${dog.name}`;
}
