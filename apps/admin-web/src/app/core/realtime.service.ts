import { Injectable, NgZone, type OnDestroy, effect, inject, signal } from '@angular/core';
import type { RealtimeEvent } from '@kanimasave/shared';
import { Subject } from 'rxjs';
import { io, type Socket } from 'socket.io-client';
import { Session } from './session.service';

/**
 * Notificaciones en vivo por centro. NUNCA fuente de verdad: tras reconectar se emite `resync`
 * para que las vistas pidan el estado por HTTP (§4.2).
 */
@Injectable({ providedIn: 'root' })
export class Realtime implements OnDestroy {
  private readonly session = inject(Session);
  private readonly zone = inject(NgZone);
  private socket: Socket | null = null;
  readonly events$ = new Subject<RealtimeEvent | { type: 'resync' }>();
  readonly connected = signal(false);

  constructor() {
    effect(() => {
      const me = this.session.me();
      const centerId = this.session.centerId();
      if (!me) {
        this.disconnect();
        return;
      }
      this.ensure();
      if (centerId) this.subscribe(centerId);
    });
  }

  private ensure(): void {
    if (this.socket) return;
    this.socket = io('/realtime', {
      path: '/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
    this.socket.on('connect', () =>
      this.zone.run(() => {
        this.connected.set(true);
        const c = this.session.centerId();
        if (c) this.subscribe(c);
        this.events$.next({ type: 'resync' });
      }),
    );
    this.socket.on('disconnect', () => this.zone.run(() => this.connected.set(false)));
    this.socket.on('event', (e: RealtimeEvent) => this.zone.run(() => this.events$.next(e)));
  }

  private subscribe(centerId: string): void {
    this.socket?.emit('subscribe', { centerId });
  }

  private disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
    this.connected.set(false);
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
