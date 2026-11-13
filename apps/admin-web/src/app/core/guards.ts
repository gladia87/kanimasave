import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import type { Permission } from '@kanimasave/shared';
import { Session } from './session.service';

export const authGuard: CanActivateFn = async () => {
  const session = inject(Session);
  const router = inject(Router);
  if (!session.loaded() || !session.me()) await session.load();
  return session.me() ? true : router.createUrlTree(['/auth/login']);
};

/** Oculta rutas sin permiso (la autorización real siempre la hace el servidor). */
export const permissionGuard =
  (...perms: Permission[]): CanActivateFn =>
  () => {
    const session = inject(Session);
    const router = inject(Router);
    return perms.some((p) => session.can(p)) ? true : router.createUrlTree(['/']);
  };
