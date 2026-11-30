import { inject } from '@angular/core';
import type { Routes } from '@angular/router';

/** `title` de cada ruta es una clave de traducción (ver I18nTitleStrategy). */
import { authGuard, permissionGuard } from './core/guards';
import { I18n } from './core/i18n/i18n.service';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  {
    path: 'auth',
    children: [
      {
        path: 'login',
        loadComponent: () =>
          import('./features/auth/login.component').then((m) => m.LoginComponent),
        title: 'login.title',
      },
      {
        path: 'registro',
        loadComponent: () =>
          import('./features/auth/register.component').then((m) => m.RegisterComponent),
        title: 'route.register',
      },
      {
        path: 'invitacion',
        loadComponent: () =>
          import('./features/auth/register.component').then((m) => m.RegisterComponent),
        data: { invitation: true },
        title: 'route.invitation',
      },
      { path: '', pathMatch: 'full', redirectTo: 'login' },
    ],
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
        title: 'nav.overview',
      },
      {
        path: 'paseos',
        loadComponent: () =>
          import('./features/walks/live-walks.component').then((m) => m.LiveWalksComponent),
        title: 'nav.liveWalks',
      },
      {
        path: 'lista-diaria',
        loadComponent: () =>
          import('./features/daily-board/daily-board.component').then((m) => m.DailyBoardComponent),
        title: 'nav.dailyBoard',
      },
      {
        path: 'perros',
        loadComponent: () =>
          import('./features/dogs/dogs-list.component').then((m) => m.DogsListComponent),
        title: 'nav.dogs',
      },
      {
        path: 'perros/nuevo',
        canActivate: [permissionGuard('dog.write')],
        loadComponent: () =>
          import('./features/dogs/dog-form.component').then((m) => m.DogFormComponent),
        title: 'route.newDog',
      },
      {
        path: 'perros/importar',
        canActivate: [permissionGuard('dog.import')],
        loadComponent: () =>
          import('./features/dogs/dog-import.component').then((m) => m.DogImportComponent),
        title: 'route.importDogs',
      },
      {
        path: 'perros/:id',
        loadComponent: () =>
          import('./features/dogs/dog-detail.component').then((m) => m.DogDetailComponent),
        title: 'route.dogDetail',
      },
      {
        path: 'perros/:id/editar',
        canActivate: [permissionGuard('dog.write')],
        loadComponent: () =>
          import('./features/dogs/dog-form.component').then((m) => m.DogFormComponent),
        title: 'route.editDog',
      },
      {
        path: 'boxes',
        loadComponent: () =>
          import('./features/boxes/boxes.component').then((m) => m.BoxesComponent),
        title: 'nav.boxes',
      },
      {
        path: 'limpieza',
        loadComponent: () =>
          import('./features/cleaning/cleaning.component').then((m) => m.CleaningComponent),
        title: 'nav.cleaning',
      },
      {
        path: 'veterinaria',
        loadComponent: () => import('./features/vet/vet.component').then((m) => m.VetComponent),
        title: 'nav.vet',
      },
      {
        path: 'comedor',
        loadComponent: () =>
          import('./features/dining/dining.component').then((m) => m.DiningComponent),
        title: 'nav.dining',
      },
      {
        path: 'alertas',
        loadComponent: () =>
          import('./features/alerts/alerts.component').then((m) => m.AlertsComponent),
        title: 'nav.alerts',
      },
      {
        path: 'seguimientos',
        loadComponent: () =>
          import('./features/tracking/tracking.component').then((m) => m.TrackingComponent),
        title: 'nav.tracking',
      },
      {
        path: 'personas',
        canActivate: [permissionGuard('walk.read.all', 'user.manage')],
        loadComponent: () =>
          import('./features/people/people-list.component').then((m) => m.PeopleListComponent),
        title: 'nav.team',
      },
      {
        path: 'personas/:id',
        loadComponent: () =>
          import('./features/people/person-detail.component').then((m) => m.PersonDetailComponent),
        title: 'route.personDetail',
      },
      {
        path: 'informes',
        canActivate: [permissionGuard('reports.read')],
        loadComponent: () =>
          import('./features/reports/reports.component').then((m) => m.ReportsComponent),
        title: 'nav.reports',
      },
      {
        path: 'configuracion',
        canActivate: [permissionGuard('center.settings', 'user.manage')],
        loadComponent: () =>
          import('./features/settings/settings.component').then((m) => m.SettingsComponent),
        title: 'nav.settings',
      },
      {
        path: 'ayuda',
        loadComponent: () => import('./features/help/help.component').then((m) => m.HelpComponent),
        // Textos de ayuda y FAQ: catálogo aparte, descargado al entrar.
        resolve: { help: () => inject(I18n).loadHelp() },
        title: 'nav.help',
      },
      {
        path: 'auditoria',
        canActivate: [permissionGuard('audit.read')],
        loadComponent: () =>
          import('./features/audit/audit.component').then((m) => m.AuditComponent),
        title: 'nav.audit',
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
