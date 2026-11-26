import { signal } from '@angular/core';
import {
  compressImage,
  EVIDENCE_MIME,
  MAX_VIDEO_BYTES,
  MAX_VIDEOS,
  normalizeVideo,
  VIDEO_MIME,
} from '../core/image';

export type PickerWarning =
  | 'incident.evidenceLimit'
  | 'incident.evidenceInvalid'
  | 'incident.videoTooLarge'
  | 'incident.videoLimit';

/** Parámetros de los avisos del selector (cada clave usa los suyos). */
export function pickerParams(max: number): Record<string, number> {
  return { max, videos: MAX_VIDEOS, mb: Math.round(MAX_VIDEO_BYTES / 1048576) };
}

/** Longitud máxima del pie de foto (igual que la API). */
export const CAPTION_MAX = 300;

export interface PickedEvidence {
  blob: Blob;
  url: string;
  video: boolean;
  caption: string;
}

/**
 * Selección de evidencias: las fotos se reducen en la tablet (sin EXIF/GPS); los vídeos se
 * guardan tal cual (MP4, MOV o WebM, con tamaño máximo). Mantiene una previsualización local y
 * devuelve la clave i18n del aviso si algún archivo no se admite.
 */
export class EvidencePicker {
  readonly files = signal<PickedEvidence[]>([]);
  readonly busy = signal(false);

  /**
   * @param max máximo de evidencias seleccionables.
   * @param videosTaken vídeos que ya cuentan para el límite (subidos o pendientes).
   */
  constructor(
    private readonly max: number,
    private readonly videosTaken: () => number = () => 0,
  ) {}

  async add(ev: Event): Promise<PickerWarning | null> {
    const input = ev.target as HTMLInputElement;
    const picked = [...(input.files ?? [])];
    input.value = '';
    if (!picked.length) return null;
    this.busy.set(true);
    let warning: PickerWarning | null = null;
    try {
      for (const f of picked) {
        if (this.files().length >= this.max) {
          warning = 'incident.evidenceLimit';
          break;
        }
        if (f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(f.name)) {
          const blob = normalizeVideo(f);
          if (!(VIDEO_MIME as readonly string[]).includes(blob.type)) {
            warning = 'incident.evidenceInvalid';
            continue;
          }
          if (blob.size > MAX_VIDEO_BYTES) {
            warning = 'incident.videoTooLarge';
            continue;
          }
          if (this.videoCount() + this.videosTaken() >= MAX_VIDEOS) {
            warning = 'incident.videoLimit';
            continue;
          }
          this.files.update((l) => [
            ...l,
            { blob, url: URL.createObjectURL(blob), video: true, caption: '' },
          ]);
          continue;
        }
        const blob = await compressImage(f);
        if (!(EVIDENCE_MIME as readonly string[]).includes(blob.type)) {
          warning = 'incident.evidenceInvalid';
          continue;
        }
        this.files.update((l) => [
          ...l,
          { blob, url: URL.createObjectURL(blob), video: false, caption: '' },
        ]);
      }
    } finally {
      this.busy.set(false);
    }
    return warning;
  }

  videoCount(): number {
    return this.files().filter((f) => f.video).length;
  }

  remove(i: number): void {
    const f = this.files()[i];
    if (f) URL.revokeObjectURL(f.url);
    this.files.update((l) => l.filter((_, j) => j !== i));
  }

  setCaption(i: number, caption: string): void {
    this.files.update((l) =>
      l.map((f, j) => (j === i ? { ...f, caption: caption.slice(0, CAPTION_MAX) } : f)),
    );
  }

  /** Evidencias para guardar (archivo y pie de foto). */
  items(): { blob: Blob; caption: string }[] {
    return this.files().map((f) => ({ blob: f.blob, caption: f.caption.trim() }));
  }

  clear(): void {
    for (const f of this.files()) URL.revokeObjectURL(f.url);
    this.files.set([]);
  }
}
