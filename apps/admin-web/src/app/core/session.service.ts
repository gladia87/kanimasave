import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { MeDto, MembershipDto, Permission } from '@kanimasave/shared';
import { Api, ApiError, setCsrfToken } from './api.service';

const CENTER_KEY = 'kanimasave.centerId';

function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writePref(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* preferencia opcional */
  }
}

/** Identidad y centro activo. Los permisos efectivos vienen SIEMPRE del servidor (/auth/me). */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  readonly me = signal<MeDto | null>(null);
  readonly loaded = signal(false);
  private readonly selectedCenterId = signal<string | null>(readPref(CENTER_KEY));

  readonly memberships = computed<MembershipDto[]>(() => this.me()?.memberships ?? []);
  readonly center = computed<MembershipDto | null>(() => {
    const ms = this.memberships();
    return ms.find((m) => m.centerId === this.selectedCenterId()) ?? ms[0] ?? null;
  });
  readonly centerId = computed(() => this.center()?.centerId ?? null);
  readonly permissions = computed(() => new Set<Permission>(this.center()?.permissions ?? []));
  readonly displayName = computed(() => {
    const u = this.me()?.user;
    return u ? `${u.firstName} ${u.lastName}` : '';
  });

  can(p: Permission): boolean {
    return this.permissions().has(p);
  }

  async load(): Promise<boolean> {
    try {
      const me = await this.api.get<MeDto>('/auth/me');
      this.me.set(me);
      setCsrfToken(me.csrfToken);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) this.me.set(null);
      return false;
    } finally {
      this.loaded.set(true);
    }
  }

  async login(username: string, password: string): Promise<void> {
    await this.api.post('/auth/login', { username, password });
    await this.load();
  }

  async logout(): Promise<void> {
    try {
      await this.api.post('/auth/logout');
    } finally {
      this.me.set(null);
      setCsrfToken('');
      await this.router.navigate(['/auth/login']);
    }
  }

  selectCenter(id: string): void {
    this.selectedCenterId.set(id);
    writePref(CENTER_KEY, id);
  }
}
