import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { FieldStore } from '../core/field-store.service';
import { TPipe } from '../core/i18n/i18n.service';
import { SyncEngine } from '../core/sync.service';

@Component({
  selector: 'cnp-tabs',
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonBadge, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="lista"
          ><ion-icon name="list-outline" /><ion-label>{{
            'tabs.list' | t
          }}</ion-label></ion-tab-button
        >
        <ion-tab-button tab="activos">
          <ion-icon name="walk-outline" /><ion-label>{{ 'tabs.active' | t }}</ion-label>
          @if (store.visibleActiveWalks().length; as n) {
            <ion-badge
              color="success"
              class="live"
              data-testid="active-walks-badge"
              [attr.aria-label]="'tabs.activeBadge' | t: { n }"
              >{{ n }}</ion-badge
            >
          }
        </ion-tab-button>
        <ion-tab-button tab="mapa"
          ><ion-icon name="map-outline" /><ion-label>{{
            'tabs.map' | t
          }}</ion-label></ion-tab-button
        >
        <ion-tab-button tab="incidencias">
          <ion-icon name="warning-outline" /><ion-label>{{ 'tabs.incidents' | t }}</ion-label>
          @if (incidentAttention()) {
            <ion-badge color="danger">!</ion-badge>
          } @else if (pendingIncidents()) {
            <ion-badge color="tertiary">{{ pendingIncidents() }}</ion-badge>
          }
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
  styles: `
    ion-tab-bar {
      --min-height: 64px;
      height: 64px;
    }
    ion-tab-button {
      font-size: 13px;
    }
    /* Indicador de paseo en marcha: pulso suave para que se vea desde cualquier pestaña. */
    ion-badge.live {
      animation: live-pulse 1.8s ease-out infinite;
    }
    @keyframes live-pulse {
      0% {
        box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.7);
      }
      70% {
        box-shadow: 0 0 0 8px rgba(34, 197, 94, 0);
      }
      100% {
        box-shadow: 0 0 0 0 rgba(34, 197, 94, 0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      ion-badge.live {
        animation: none;
      }
    }
  `,
})
export class TabsPage {
  readonly store = inject(FieldStore);
  readonly sync = inject(SyncEngine);
  /** Altas de incidencia y fotos pendientes de enviar de la persona con sesión. */
  readonly pendingIncidents = computed(
    () =>
      this.sync.mine().filter((o) => o.opType === 'INCIDENT_CREATE').length +
      this.sync.evidenceMine().length,
  );
  readonly incidentAttention = computed(
    () =>
      this.sync.attention().some((o) => o.opType === 'INCIDENT_CREATE') ||
      this.sync.evidenceAttention().length > 0,
  );
}
