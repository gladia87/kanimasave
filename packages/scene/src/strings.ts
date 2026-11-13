/**
 * Textos visibles de la escena. El motor no depende de ningún sistema de i18n: las apps pasan
 * estos textos ya traducidos (`SceneOptions.strings` / `KanimaSaveScene.setStrings`).
 */
export interface SceneStrings {
  canvasLabel: string;
  labelsLabel: string;
  noteIllustrative: string;
  note: string;
  alert: string;
  notice: string;
  walking: string;
  longWalk: string;
  vetPending: string;
  /** `{names}`, `{walker}`, `{mins}` */
  walkAria: string;
  /** `{code}`, `{count}` */
  boxWithDogs: string;
  boxDemo: string;
  /** `{code}` — marcador de limpieza vencida. */
  cleaningDue: string;
  vet: string;
  dining: string;
  entrance: string;
  /** Rótulos de los edificios 3D (se aplican al crear la escena). */
  signVet: string;
  signDining: string;
  signCenter: string;
  contextLost: string;
  /** Vista de interior (consulta veterinaria / comedor). */
  interiorVetLabel: string;
  interiorDiningLabel: string;
  interiorNote: string;
  signPrep: string;
  signWaiting: string;
}

export const SCENE_STRINGS_ES: SceneStrings = {
  canvasLabel:
    'Recinto 3D del centro. Use la lista o el plano 2D como alternativa accesible. Flechas para desplazar, + y - para zoom.',
  labelsLabel: 'Marcadores del recinto',
  noteIllustrative: 'Recinto ilustrativo · Representación del estado del paseo (no es localización GPS)',
  note: 'Representación del estado del paseo (no es localización GPS)',
  alert: 'Alerta',
  notice: 'Aviso',
  walking: 'Paseando',
  longWalk: 'Paseo largo',
  vetPending: 'Revisión pendiente',
  walkAria: 'Paseo de {names} con {walker}, {mins} minutos',
  boxWithDogs: 'Box {code} · {count} {count|perro|perros}',
  boxDemo: 'Box demo (sin asignar)',
  cleaningDue: 'Limpieza pendiente · Box {code}',
  vet: 'Veterinaria',
  dining: 'Comedor',
  entrance: 'Acceso',
  signVet: 'VETERINARIO',
  signDining: 'COMEDOR',
  signCenter: 'CENTRO CANINO',
  contextLost: 'Se perdió el contexto WebGL',
  interiorVetLabel:
    'Interior 3D de la zona veterinaria. Use el panel lateral como alternativa accesible. Flechas para desplazar, + y - para zoom.',
  interiorDiningLabel:
    'Interior 3D del comedor. Use el panel lateral como alternativa accesible. Flechas para desplazar, + y - para zoom.',
  interiorNote: 'Interior ilustrativo · Los puestos representan el estado registrado',
  signPrep: 'PREPARACIÓN',
  signWaiting: 'ESPERA',
};

/** Interpolación mínima compatible con los catálogos de `@kanimasave/shared`. */
export function fill(text: string, params: Record<string, string | number>): string {
  return text.replace(
    /\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g,
    (whole, name: string, one?: string, other?: string) => {
      const v = params[name];
      if (one !== undefined && other !== undefined) return Number(v) === 1 ? one : other;
      return v === undefined ? whole : String(v);
    },
  );
}
