import {
  type ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { provideIonicAngular } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  alertCircleOutline,
  arrowBackOutline,
  attachOutline,
  cameraOutline,
  closeOutline,
  documentTextOutline,
  imagesOutline,
  videocamOutline,
  warningOutline,
  checkmarkCircleOutline,
  cloudDoneOutline,
  cloudDownloadOutline,
  cloudOfflineOutline,
  cloudUploadOutline,
  informationCircleOutline,
  listOutline,
  lockClosedOutline,
  logOutOutline,
  mapOutline,
  pawOutline,
  peopleOutline,
  syncOutline,
  walkOutline,
  wifiOutline,
} from 'ionicons/icons';
import { routes } from './app.routes';
import { FieldStore } from './core/field-store.service';
import { Session } from './core/session.service';
import { I18n } from './core/i18n/i18n.service';
import { SyncEngine } from './core/sync.service';

addIcons({
  'list-outline': listOutline,
  'walk-outline': walkOutline,
  'map-outline': mapOutline,
  'cloud-upload-outline': cloudUploadOutline,
  'cloud-offline-outline': cloudOfflineOutline,
  'cloud-done-outline': cloudDoneOutline,
  'cloud-download-outline': cloudDownloadOutline,
  'sync-outline': syncOutline,
  'alert-circle-outline': alertCircleOutline,
  'log-out-outline': logOutOutline,
  'wifi-outline': wifiOutline,
  'people-outline': peopleOutline,
  'paw-outline': pawOutline,
  'lock-closed-outline': lockClosedOutline,
  'information-circle-outline': informationCircleOutline,
  'checkmark-circle-outline': checkmarkCircleOutline,
  'arrow-back-outline': arrowBackOutline,
  'add-outline': addOutline,
  'attach-outline': attachOutline,
  'camera-outline': cameraOutline,
  'close-outline': closeOutline,
  'document-text-outline': documentTextOutline,
  'images-outline': imagesOutline,
  'warning-outline': warningOutline,
  'videocam-outline': videocamOutline,
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    provideIonicAngular({ mode: 'md' }),
    // El service worker cachea la app y sus assets; los datos de negocio viven en IndexedDB (§6).
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    // Espera el catálogo del idioma guardado (el catalán se carga bajo demanda).
    provideAppInitializer(() => inject(I18n).ready),
    provideAppInitializer(async () => {
      const session = inject(Session);
      const store = inject(FieldStore);
      const sync = inject(SyncEngine);
      await session.init();
      if (session.active()) await store.loadLocal();
      void sync.run();
    }),
  ],
};
