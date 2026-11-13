/**
 * Página de origen de una ficha: quien navega a ella la pasa en el estado del historial
 * (`router.navigate(..., { state: { from } })`) para que la X de cerrar vuelva allí.
 */
export function fichaState(from: string): { from: string } {
  return { from };
}

export function returnUrl(fallback: string): string {
  try {
    const from = (history.state as { from?: unknown } | null)?.from;
    return typeof from === 'string' && from.startsWith('/') ? from : fallback;
  } catch {
    return fallback;
  }
}
