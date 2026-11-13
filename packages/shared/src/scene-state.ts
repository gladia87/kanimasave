import { SceneDogState } from './enums.js';

export interface SceneStateInput {
  status: string;
  onWalk: boolean;
  hasOpenCriticalAlert: boolean;
  hasPendingVetNotice: boolean;
}

/**
 * Estado visual derivado (§7.2) con prioridad: emergencia > pendiente > paseo > en box.
 */
export function deriveSceneDogState(i: SceneStateInput): SceneDogState {
  if (i.status !== 'PRESENT') return SceneDogState.UNAVAILABLE;
  if (i.hasOpenCriticalAlert) return SceneDogState.NEEDS_ATTENTION;
  if (i.hasPendingVetNotice) return SceneDogState.VET_PENDING;
  if (i.onWalk) return SceneDogState.ON_WALK;
  return SceneDogState.IN_BOX;
}
