import type { ScenePick } from '@kanimasave/scene';

/** Ruta de la vista de interior al pulsar un edificio del recinto (veterinario o comedor). */
export function interiorRoute(pick: ScenePick | null): string | null {
  if (pick?.kind !== 'building') return null;
  if (pick.buildingKind === 'VET') return '/veterinaria';
  if (pick.buildingKind === 'DINING') return '/comedor';
  return null;
}
