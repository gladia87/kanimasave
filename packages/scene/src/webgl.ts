let cached: boolean | null = null;

/** Comprueba soporte WebGL2/WebGL (para decidir fallback 2D). */
export function isWebGLAvailable(): boolean {
  if (cached !== null) return cached;
  try {
    if (typeof document === 'undefined') return (cached = false);
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    cached = !!gl;
    (gl as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cached = false;
  }
  return cached;
}
