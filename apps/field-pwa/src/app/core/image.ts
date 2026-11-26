/** Formatos que acepta la API para fotos (se valida además el contenido real en el servidor). */
export const EVIDENCE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Vídeos de evidencia admitidos (se suben tal cual a MinIO, sin transcodificar). */
export const VIDEO_MIME = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
/** Igual que `MEDIA_MAX_VIDEO_BYTES` en la API (por defecto 200 MB). */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
/** Vídeos por incidencia (igual que la API). */
export const MAX_VIDEOS = 3;

export const isVideo = (mime: string | undefined | null): boolean => !!mime?.startsWith('video/');

/**
 * Algunos navegadores no informan del tipo de un vídeo elegido de la galería: se deduce de la
 * extensión (.mp4/.m4v, .mov, .webm). El Blob resultante comparte los datos (no se copia).
 */
export function normalizeVideo(file: File): Blob {
  if ((VIDEO_MIME as readonly string[]).includes(file.type)) return file;
  const ext = file.name.toLowerCase().split('.').pop();
  const type =
    ext === 'mov'
      ? 'video/quicktime'
      : ext === 'webm'
        ? 'video/webm'
        : ext === 'mp4' || ext === 'm4v'
          ? 'video/mp4'
          : file.type;
  return type === file.type ? file : new Blob([file], { type });
}

/**
 * Reduce la foto en la tablet antes de guardarla/subirla: lado máximo `max` px y JPEG.
 * Al re-codificar en un canvas se descartan los metadatos (EXIF/GPS). Si el navegador no puede
 * decodificarla, devuelve el archivo original (la API rechazará formatos no admitidos).
 */
export async function compressImage(file: Blob, max = 1600, quality = 0.85): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
    return out ?? file;
  } catch {
    return file;
  }
}
