import {
  KanimaInteriorScene,
  KanimaSaveScene,
  type InteriorKind,
  type SceneFilter,
  type SceneMode,
} from '../src/index.js';
import { demoSceneData } from './demo-data.js';

const params = new URLSearchParams(location.search);
const interior = params.get('interior') as InteriorKind | null;
if (interior) {
  // Demo de interiores: `?interior=VET` o `?interior=DINING`.
  const s = new KanimaInteriorScene(document.getElementById('scene')!, { kind: interior });
  const ids = ['d-luna', 'd-max', 'd-rocky', 'd-nala', 'd-toby', 'd-kira'];
  s.setData(
    interior === 'VET'
      ? {
          room: { text: 'Consulta 1 · En uso', tone: 'walk', icon: 'vet' },
          occupants: [
            {
              slot: 0,
              dogId: ids[1]!,
              label: 'Max · Revisión',
              tone: 'pending',
              icon: 'paw',
              status: 'special',
            },
            { slot: 1, dogId: ids[0]!, label: 'Luna · En espera', tone: 'info', status: 'active' },
          ],
        }
      : {
          occupants: [
            {
              slot: 0,
              dogId: ids[2]!,
              label: 'Rocky · Servida',
              tone: 'walk',
              status: 'ok',
              pose: 'stand',
              food: true,
            },
            {
              slot: 1,
              dogId: ids[0]!,
              label: 'Luna · Ración estándar',
              tone: 'walk',
              status: 'ok',
              pose: 'stand',
              food: true,
            },
            {
              slot: 2,
              dogId: ids[3]!,
              label: 'B07 · Comida pendiente',
              tone: 'alert',
              icon: 'alert',
              status: 'pending',
              food: true,
            },
            {
              slot: 4,
              dogId: ids[1]!,
              label: 'Max · Dieta especial',
              tone: 'pending',
              status: 'special',
              food: true,
            },
          ],
        },
  );
  s.on('select', (p) => (document.getElementById('info')!.textContent = p ? JSON.stringify(p) : '—'));
  (window as unknown as { interiorScene: KanimaInteriorScene }).interiorScene = s;
} else overview();

function overview(): void {
  const scene = new KanimaSaveScene(document.getElementById('scene')!, {
    initialMode: (params.get('mode') as SceneMode) ?? 'overview',
    quality: (params.get('q') as 'high' | 'low') ?? 'auto',
  });
  scene.setData(demoSceneData());
  const info = document.getElementById('info')!;
  scene.on('select', (p) => (info.textContent = p ? JSON.stringify(p) : '—'));
  document.querySelectorAll<HTMLButtonElement>('#bar button').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset['mode']) scene.setMode(b.dataset['mode'] as SceneMode);
      if (b.dataset['filter']) scene.setFilter(b.dataset['filter'] as SceneFilter);
    }),
  );
  (window as unknown as { kanimasaveScene: KanimaSaveScene }).kanimasaveScene = scene;
  setInterval(
    () => (document.title = `fps ${scene.getStats().fps} · calls ${scene.getStats().drawCalls}`),
    1000,
  );
}
