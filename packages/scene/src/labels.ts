import * as THREE from 'three';

export type LabelKind = 'walk' | 'alert' | 'pending' | 'info' | 'selected' | 'box' | 'cleaning';
export type LabelIcon = 'paw' | 'alert' | 'vet' | 'walker' | 'box' | 'clock' | 'fork' | 'broom' | null;

export interface LabelSpec {
  id: string;
  kind: LabelKind;
  icon: LabelIcon;
  text: string;
  /** Mayor prioridad = se coloca primero y nunca se desplaza (emergencia > pendiente > paseo > box). */
  priority: number;
  /** Ancla en coordenadas de mundo (se evalúa en cada frame para objetos en movimiento). */
  anchor: () => THREE.Vector3;
  target: { kind: string; id: string };
  ariaLabel?: string;
}

const ICONS: Record<Exclude<LabelIcon, null>, string> = {
  paw: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16" rx="5" ry="4.2"/><ellipse cx="5.5" cy="10" rx="2.2" ry="2.8"/><ellipse cx="9.5" cy="5.6" rx="2.2" ry="2.8"/><ellipse cx="14.5" cy="5.6" rx="2.2" ry="2.8"/><ellipse cx="18.5" cy="10" rx="2.2" ry="2.8"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 1.5 21h21L12 2.5Z"/><rect x="11" y="9" width="2" height="6" fill="#fff"/><rect x="11" y="16.5" width="2" height="2" fill="#fff"/></svg>',
  vet: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>',
  walker:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="4" r="2.4"/><path d="M11 8h4l2 5-2 1-1.4-3-1.2 4 2.6 3v5h-2v-4l-3-3-1 4-1.5 3H5.4l2-4 1.6-6.4L7 11v3H5V9.6z"/></svg>',
  box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 10v11h20V10L12 3Zm-4 16v-6h8v6H8Z"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 10.4 3.6 2.1-1 1.7L11 13V6h2v6.4Z"/></svg>',
  broom:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 2.2 21 3.8l-6.3 6.3 1.3 1.3-1.6 1.6-6.4-6.4L9.6 5l1.3 1.3 6.3-6.3 2.2 2.2ZM7.2 8.1l7.9 7.9-.9 1.2c-1.3 1.8-3.3 3.6-5.6 4.8l-.8.4-1-1 2-3.1-3.6 2.4-1.4-1.4 2.4-3.6-3.1 2-1-1 .4-.8c1.2-2.3 3-4.3 4.8-5.6l1.2-.9Z"/></svg>',
  fork: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2h1.5v6H8V2h1.5v6H11V2h1.5v7a3 3 0 0 1-2.5 3v10h-2V12A3 3 0 0 1 5 9V2Zm11 0c2 0 3.5 2.5 3.5 6v5H17v9h-2V2h1Z"/></svg>',
};

interface LabelEntry {
  spec: LabelSpec;
  el: HTMLButtonElement;
  textEl: HTMLSpanElement;
  w: number;
  h: number;
  lastText: string;
}

const tmp = new THREE.Vector3();

/** Marcadores HTML flotantes asociados a objetos 3D, con anti-solapamiento greedy por prioridad. */
export class LabelLayer {
  readonly root: HTMLDivElement;
  private entries = new Map<string, LabelEntry>();

  constructor(
    container: HTMLElement,
    private readonly onClick: (target: { kind: string; id: string }) => void,
    ariaLabel = 'Marcadores del recinto',
  ) {
    this.root = document.createElement('div');
    this.root.className = 'cnp-labels';
    this.root.setAttribute('role', 'list');
    this.root.setAttribute('aria-label', ariaLabel);
    container.appendChild(this.root);
  }

  set(specs: LabelSpec[]): void {
    const keep = new Set(specs.map((s) => s.id));
    for (const [id, e] of this.entries) {
      if (!keep.has(id)) {
        e.el.remove();
        this.entries.delete(id);
      }
    }
    for (const spec of specs) {
      let e = this.entries.get(spec.id);
      if (!e) {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('role', 'listitem');
        const textEl = document.createElement('span');
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const cur = this.entries.get(spec.id);
          if (cur) this.onClick(cur.spec.target);
        });
        el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        e = { spec, el, textEl, w: 0, h: 0, lastText: '' };
        this.entries.set(spec.id, e);
        this.root.appendChild(el);
      }
      e.spec = spec;
      const signature = `${spec.kind}|${spec.icon}|${spec.text}`;
      if (signature !== e.lastText) {
        e.el.className = `cnp-label cnp-label--${spec.kind}`;
        e.el.innerHTML = spec.icon ? `<i class="cnp-label__icon">${ICONS[spec.icon]}</i>` : '';
        e.textEl.textContent = spec.text;
        e.el.appendChild(e.textEl);
        e.el.setAttribute('aria-label', spec.ariaLabel ?? spec.text);
        e.lastText = signature;
        e.w = 0;
      }
    }
  }

  update(camera: THREE.Camera, width: number, height: number): void {
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const sorted = [...this.entries.values()].sort((a, b) => b.spec.priority - a.spec.priority);
    for (const e of sorted) {
      if (e.w === 0) {
        e.w = e.el.offsetWidth || 120;
        e.h = e.el.offsetHeight || 26;
      }
      tmp.copy(e.spec.anchor()).project(camera);
      const x = (tmp.x * 0.5 + 0.5) * width;
      const y = (-tmp.y * 0.5 + 0.5) * height;
      if (x < -60 || x > width + 60 || y < -20 || y > height + 120 || tmp.z > 1) {
        e.el.style.visibility = 'hidden';
        continue;
      }
      let stem = 22;
      let rect = { x: x - e.w / 2, y: y - stem - e.h, w: e.w, h: e.h };
      for (let tries = 0; tries < 7; tries++) {
        const hit = placed.find(
          (p) =>
            rect.x < p.x + p.w + 4 &&
            rect.x + rect.w + 4 > p.x &&
            rect.y < p.y + p.h + 3 &&
            rect.y + rect.h + 3 > p.y,
        );
        if (!hit) break;
        stem += rect.y + rect.h + 3 - hit.y;
        rect = { ...rect, y: y - stem - e.h };
      }
      placed.push(rect);
      e.el.style.visibility = 'visible';
      e.el.style.transform = `translate3d(${Math.round(rect.x)}px, ${Math.round(rect.y)}px, 0)`;
      e.el.style.setProperty('--stem', `${Math.round(stem)}px`);
      e.el.style.zIndex = String(10 + Math.round(e.spec.priority));
    }
  }

  dispose(): void {
    this.root.remove();
    this.entries.clear();
  }
}

export const SCENE_CSS = `
.cnp-scene{position:relative;overflow:hidden;width:100%;height:100%;background:radial-gradient(ellipse at 50% 40%,#1d1c5c 0%,#0a0b2b 70%);touch-action:none;user-select:none;-webkit-user-select:none}
.cnp-scene canvas{display:block;width:100%;height:100%;outline:none}
.cnp-scene canvas:focus-visible{box-shadow:inset 0 0 0 3px #f2803a}
.cnp-labels{position:absolute;inset:0;pointer-events:none;overflow:hidden;font-family:Inter,"Segoe UI",system-ui,sans-serif}
.cnp-label{position:absolute;left:0;top:0;display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 8px;border-radius:8px;border:1.5px solid;font-size:12.5px;font-weight:600;line-height:1.2;white-space:nowrap;color:#fff;cursor:pointer;pointer-events:auto;box-shadow:0 4px 14px rgba(0,0,0,.35);will-change:transform;transition:filter .15s}
.cnp-label:hover,.cnp-label:focus-visible{filter:brightness(1.18);outline:none}
.cnp-label:focus-visible{box-shadow:0 0 0 3px rgba(242,128,58,.7)}
.cnp-label::after{content:"";position:absolute;left:50%;top:100%;width:2px;height:var(--stem,22px);transform:translateX(-50%);background:currentColor;opacity:.9;pointer-events:none;border-left:0}
.cnp-label::before{content:"";position:absolute;left:50%;top:calc(100% + var(--stem,22px) - 4px);width:8px;height:8px;border-radius:50%;transform:translateX(-50%);background:#fff;border:2px solid currentColor;pointer-events:none}
.cnp-label__icon{display:inline-flex;width:15px;height:15px;font-style:normal}
.cnp-label__icon svg{width:100%;height:100%;fill:currentColor}
.cnp-label span{color:#fff}
.cnp-label--walk{background:rgba(8,58,34,.92);border-color:#22c55e;color:#4ade80}
.cnp-label--alert{background:rgba(92,16,20,.94);border-color:#ef4444;color:#f87171}
.cnp-label--pending{background:rgba(74,52,6,.94);border-color:#f59e0b;color:#fbbf24}
.cnp-label--info{background:rgba(9,34,46,.94);border-color:#22d3ee;color:#67e8f9}
.cnp-label--selected{background:rgba(30,27,75,.95);border-color:#818cf8;color:#c7d2fe}
.cnp-label--cleaning{background:rgba(6,47,56,.94);border-color:#2dd4bf;color:#5eead4;padding:4px;gap:0}
.cnp-label--cleaning span:empty{display:none}
.cnp-label--box{background:rgba(15,23,42,.9);border-color:#64748b;color:#cbd5e1}
.cnp-scene__note{position:absolute;left:10px;bottom:10px;max-width:calc(100% - 20px);padding:4px 10px;border-radius:6px;background:rgba(7,8,34,.8);color:#b3b5d9;font:500 11px Inter,"Segoe UI",system-ui,sans-serif;pointer-events:none;border:1px solid rgba(129,140,248,.25)}
@media (prefers-reduced-motion: reduce){.cnp-label{transition:none}}
`;

export function injectSceneStyles(): void {
  if (typeof document === 'undefined' || document.getElementById('cnp-scene-styles')) return;
  const style = document.createElement('style');
  style.id = 'cnp-scene-styles';
  style.textContent = SCENE_CSS;
  document.head.appendChild(style);
}
