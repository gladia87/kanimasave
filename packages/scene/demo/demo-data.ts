import { manifestBoxKeys, DEMO_MANIFEST, type SceneDataInput } from '../src/index.js';

const NAMES = [
  'Luna',
  'Rocky',
  'Kira',
  'Nala',
  'Bruno',
  'Coco',
  'Max',
  'Thor',
  'Lola',
  'Toby',
  'Duna',
  'Simba',
  'Bimba',
  'Zeus',
  'Mía',
  'Ares',
  'Kiara',
  'Rex',
  'Nora',
  'Leo',
  'Maya',
  'Odín',
  'Sasha',
  'Bobby',
  'Lúa',
  'Trufa',
  'Chispa',
  'Canela',
  'Pipo',
  'Atila',
  'Gala',
  'Kenzo',
  'Runa',
  'Boira',
  'Lupe',
  'Milo',
  'Nuka',
  'Turrón',
  'Brisa',
  'Frida',
];

/** Datos 100 % ficticios para la demo de la escena. */
export function demoSceneData(): SceneDataInput {
  const keys = manifestBoxKeys(DEMO_MANIFEST);
  const locations = keys.slice(0, 28).map((k, i) => ({
    id: `loc-${i + 1}`,
    code: `B${String(i + 1).padStart(2, '0')}`,
    name: `Box ${i + 1}`,
    type: 'BOX' as const,
    sceneKey: k,
  }));
  locations.push({ id: 'loc-vet', code: 'VET', name: 'Consulta', type: 'BOX' as never, sceneKey: 'vet' });
  locations[locations.length - 1]!.type = 'VET' as never;
  const dogs = [] as SceneDataInput['dogs'];
  let n = 0;
  locations.slice(0, 28).forEach((l, i) => {
    const count = i % 5 === 3 ? 0 : 1 + (i % 3);
    for (let k = 0; k < count; k++) {
      const name =
        NAMES[n % NAMES.length]! + (n >= NAMES.length ? ` ${Math.floor(n / NAMES.length) + 1}` : '');
      dogs.push({
        id: `dog-${n}`,
        name,
        boxCode: l.code,
        locationId: l.id,
        locationSceneKey: l.sceneKey,
        sceneState: 'IN_BOX',
      });
      n++;
    }
  });
  const walkDogs = [[0], [5], [9, 10], [14], [20], [25]];
  const now = Date.now();
  const walkers = ['Marta Ruiz', 'Diego P.', 'Lucía G.', 'Pablo M.', 'Sofía L.', 'Iván R.'];
  const walks = walkDogs.map((ids, i) => ({
    id: `walk-${i}`,
    walker: { id: `user-${i}`, displayName: walkers[i]! },
    dogIds: ids.map((x) => `dog-${x}`),
    startedAt: new Date(now - (8 + i * 5) * 60000).toISOString(),
    tooLong: i === 4,
  }));
  for (const w of walks) for (const id of w.dogIds) dogs.find((d) => d.id === id)!.sceneState = 'ON_WALK';
  dogs[6]!.sceneState = 'NEEDS_ATTENTION';
  dogs[12]!.sceneState = 'VET_PENDING';
  dogs[30]!.sceneState = 'UNAVAILABLE';
  const alerts = [
    {
      id: 'al-1',
      severity: 'CRITICAL' as const,
      title: `Box ${dogs[6]!.boxCode} · Atención urgente`,
      sceneKey: locations.find((l) => l.code === dogs[6]!.boxCode)!.sceneKey,
      dogId: dogs[6]!.id,
    },
    {
      id: 'al-2',
      severity: 'MEDIUM' as const,
      title: 'Veterinaria · Medicación 12:30',
      sceneKey: 'vet',
      dogId: null,
    },
  ];
  return { locations, dogs, walks, alerts };
}
