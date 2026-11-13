import { Injectable, signal } from '@angular/core';
import { api } from './api';

/** Conectividad real: `navigator.onLine` + comprobación periódica de `/health/live`. */
@Injectable({ providedIn: 'root' })
export class Network {
  readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  private readonly listeners = new Set<() => void>();

  constructor() {
    window.addEventListener('online', () => void this.check());
    window.addEventListener('offline', () => this.online.set(false));
    setInterval(() => void this.check(), 30_000);
    void this.check();
  }

  /** Se invoca al recuperar la red (dispara la sincronización). */
  onReconnect(fn: () => void): void {
    this.listeners.add(fn);
  }

  async check(): Promise<boolean> {
    const was = this.online();
    let ok = false;
    if (navigator.onLine) {
      try {
        await api('/health/live', { timeoutMs: 5000 });
        ok = true;
      } catch {
        ok = false;
      }
    }
    this.online.set(ok);
    if (ok && !was) for (const fn of this.listeners) fn();
    return ok;
  }
}
