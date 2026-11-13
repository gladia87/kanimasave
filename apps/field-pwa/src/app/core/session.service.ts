import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { MeDto } from '@kanimasave/shared';
import { ApiError, api, setCsrf, setDeviceId } from './api';
import { db, requestPersistence, type DeviceMeta, type SessionMeta } from './db';
import { Network } from './network.service';

const INACTIVITY_MS = 15 * 60_000;

/**
 * Sesión personal por usuario/contraseña. El primer login exige conexión; después, una sesión
 * verificada permite operar sin conexión hasta `offlineUntil` (instantánea de permisos), sin
 * guardar la contraseña. Cierre automático por inactividad en la tablet compartida.
 */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly router = inject(Router);
  private readonly network = inject(Network);
  readonly meta = signal<SessionMeta | null>(null);
  readonly device = signal<DeviceMeta | null>(null);
  readonly me = signal<MeDto | null>(null);
  readonly ready = signal(false);
  private inactivityTimer: ReturnType<typeof setTimeout> | null = null;

  readonly active = computed(() => {
    const m = this.meta();
    return !!m && !m.loggedOut;
  });
  readonly offlineValid = computed(() => {
    const m = this.meta();
    return !!m && new Date(m.offlineUntil).getTime() > Date.now();
  });

  can(p: string): boolean {
    return this.meta()?.permissions.includes(p) ?? false;
  }

  async init(): Promise<void> {
    const device = (await db.meta.get('device')) as DeviceMeta | undefined;
    if (device) {
      this.device.set(device);
      setDeviceId(device.deviceId);
    }
    const meta = (await db.meta.get('session')) as SessionMeta | undefined;
    if (meta && !meta.loggedOut) {
      this.meta.set(meta);
      if (await this.network.check()) {
        try {
          await this.refreshMe(meta.centerId);
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) await this.markLoggedOut();
        }
      }
    }
    this.ready.set(true);
    this.armInactivity();
    for (const ev of ['pointerdown', 'keydown'])
      window.addEventListener(ev, () => this.armInactivity(), { passive: true });
    void requestPersistence();
  }

  async login(username: string, password: string): Promise<MeDto> {
    if (!(await this.network.check()))
      throw new ApiError(0, 'LOGIN_REQUIRES_NETWORK', 'El inicio de sesión requiere conexión.');
    await api('/auth/login', { method: 'POST', body: { username, password } });
    const me = await api<MeDto>('/auth/me');
    this.me.set(me);
    setCsrf(me.csrfToken);
    return me;
  }

  /** Fija el centro de trabajo y guarda la meta de sesión (sin contraseña). */
  async selectCenter(me: MeDto, centerId: string, offlineUntil: string): Promise<void> {
    const m = me.memberships.find((x) => x.centerId === centerId)!;
    const meta: SessionMeta = {
      key: 'session',
      userId: me.user.id,
      username: me.user.username,
      displayName: `${me.user.firstName} ${me.user.lastName}`,
      centerId,
      centerName: m.centerName,
      roles: m.roles,
      permissions: m.permissions,
      verifiedAt: new Date().toISOString(),
      offlineUntil,
      loggedOut: false,
    };
    await db.meta.put(meta);
    this.meta.set(meta);
    this.armInactivity();
  }

  async refreshMe(centerId: string): Promise<void> {
    const me = await api<MeDto>('/auth/me');
    setCsrf(me.csrfToken);
    this.me.set(me);
    const m = me.memberships.find((x) => x.centerId === centerId);
    const cur = this.meta();
    if (!m || !cur || cur.userId !== me.user.id) {
      await this.markLoggedOut();
      return;
    }
    const meta = {
      ...cur,
      roles: m.roles,
      permissions: m.permissions,
      verifiedAt: new Date().toISOString(),
    };
    await db.meta.put(meta);
    this.meta.set(meta);
  }

  async updateOfflineUntil(iso: string): Promise<void> {
    const cur = this.meta();
    if (!cur) return;
    const meta = { ...cur, offlineUntil: iso };
    await db.meta.put(meta);
    this.meta.set(meta);
  }

  async enrollDevice(centerId: string, label: string): Promise<void> {
    const d = await api<{ id: string; label: string }>(`/centers/${centerId}/devices`, {
      method: 'POST',
      body: { label, kiosk: true },
    });
    const meta: DeviceMeta = { key: 'device', deviceId: d.id, centerId, label: d.label };
    await db.meta.put(meta);
    this.device.set(meta);
    setDeviceId(d.id);
  }

  /** Cambio de turno: la cola de la persona saliente se conserva atribuida a ella. */
  async logout(): Promise<void> {
    if (this.network.online()) await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    await this.markLoggedOut();
  }

  private async markLoggedOut(): Promise<void> {
    const cur = this.meta();
    if (cur) {
      const pending = await db.pendingOps.where('actorId').equals(cur.userId).count();
      if (pending === 0) await db.snapshots.delete(`${cur.centerId}:${cur.userId}`);
      await db.meta.put({ ...cur, loggedOut: true });
    }
    setCsrf('');
    this.meta.set(null);
    this.me.set(null);
    await this.router.navigateByUrl('/login');
  }

  async revokeLocalDevice(): Promise<void> {
    await db.delete();
    location.reload();
  }

  private armInactivity(): void {
    if (this.inactivityTimer) clearTimeout(this.inactivityTimer);
    if (!this.active()) return;
    this.inactivityTimer = setTimeout(() => void this.logout(), INACTIVITY_MS);
  }
}
