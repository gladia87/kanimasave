import * as THREE from 'three';

export interface TextTextureOptions {
  width?: number;
  height?: number;
  background?: string | null;
  color?: string;
  font?: string;
  border?: string | null;
  radius?: number;
  /** Icono dibujado a la izquierda del texto. */
  icon?: 'cross' | 'fork' | 'paw' | null;
  iconColor?: string;
  align?: 'center' | 'left';
}

/** Textura de texto/rótulo generada en canvas (sin assets externos). */
export function textTexture(text: string, o: TextTextureOptions = {}): THREE.CanvasTexture {
  const w = o.width ?? 256;
  const h = o.height ?? 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const r = o.radius ?? 0;
  if (o.background) {
    ctx.fillStyle = o.background;
    roundRect(ctx, 0, 0, w, h, r);
    ctx.fill();
  }
  if (o.border) {
    ctx.strokeStyle = o.border;
    ctx.lineWidth = Math.max(2, h * 0.05);
    roundRect(ctx, ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth, r);
    ctx.stroke();
  }
  let textX = w / 2;
  if (o.icon) {
    const s = h * 0.62;
    const ix = h * 0.25;
    const iy = (h - s) / 2;
    drawIcon(ctx, o.icon, ix, iy, s, o.iconColor ?? '#ffffff');
    textX = ix + s + (w - (ix + s)) / 2;
  }
  ctx.fillStyle = o.color ?? '#ffffff';
  ctx.font = o.font ?? `700 ${Math.round(h * 0.55)}px Inter, "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = o.align === 'left' ? 'left' : 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, o.align === 'left' ? h * 0.3 : textX, h / 2 + h * 0.03, w * 0.92);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawIcon(
  ctx: CanvasRenderingContext2D,
  icon: 'cross' | 'fork' | 'paw',
  x: number,
  y: number,
  s: number,
  color: string,
) {
  ctx.save();
  ctx.fillStyle = color;
  if (icon === 'cross') {
    const t = s * 0.34;
    ctx.fillRect(x + (s - t) / 2, y, t, s);
    ctx.fillRect(x, y + (s - t) / 2, s, t);
  } else if (icon === 'fork') {
    const t = s * 0.1;
    // tenedor
    for (let i = 0; i < 3; i++) ctx.fillRect(x + s * 0.08 + i * t * 1.6, y, t, s * 0.35);
    ctx.fillRect(x + s * 0.08, y + s * 0.3, t * 4.2, t * 1.2);
    ctx.fillRect(x + s * 0.08 + t * 1.6, y + s * 0.3, t * 1.1, s * 0.7);
    // cuchillo
    ctx.beginPath();
    ctx.moveTo(x + s * 0.68, y);
    ctx.quadraticCurveTo(x + s * 0.95, y + s * 0.2, x + s * 0.82, y + s * 0.55);
    ctx.lineTo(x + s * 0.82, y + s);
    ctx.lineTo(x + s * 0.7, y + s);
    ctx.closePath();
    ctx.fill();
  } else {
    // huella
    const pad = (cx: number, cy: number, rx: number, ry: number) => {
      ctx.beginPath();
      ctx.ellipse(x + cx * s, y + cy * s, rx * s, ry * s, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    pad(0.5, 0.68, 0.24, 0.2);
    pad(0.2, 0.42, 0.1, 0.13);
    pad(0.4, 0.22, 0.1, 0.13);
    pad(0.62, 0.22, 0.1, 0.13);
    pad(0.82, 0.42, 0.1, 0.13);
  }
  ctx.restore();
}
