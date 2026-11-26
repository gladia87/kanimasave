import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { Session } from './core/session.service';

/** Sesión activa (verificada online, u offline dentro de la validez de la instantánea) y tablet registrada. */
const sessionGuard: CanActivateFn = () => {
  const s = inject(Session);
  return s.active() && s.device() ? true : inject(Router).createUrlTree(['/login']);
};

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login.page').then((m) => m.LoginPage) },
  {
    path: 'tabs',
    canActivate: [sessionGuard],
    loadComponent: () => import('./pages/tabs.page').then((m) => m.TabsPage),
    children: [
      { path: 'lista', loadComponent: () => import('./pages/list.page').then((m) => m.ListPage) },
      {
        path: 'activos',
        loadComponent: () => import('./pages/active.page').then((m) => m.ActivePage),
      },
      { path: 'mapa', loadComponent: () => import('./pages/map.page').then((m) => m.MapPage) },
      {
        path: 'incidencias',
        loadComponent: () => import('./pages/incidents.page').then((m) => m.IncidentsPage),
      },
      // Sin pestaña propia: se abre desde el indicador de sincronización de la cabecera.
      { path: 'sync', loadComponent: () => import('./pages/sync.page').then((m) => m.SyncPage) },
      { path: '', pathMatch: 'full', redirectTo: 'lista' },
    ],
  },
  { path: '', pathMatch: 'full', redirectTo: 'tabs/lista' },
  { path: '**', redirectTo: 'tabs/lista' },
];
