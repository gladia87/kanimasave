import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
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
          @if (store.myActiveWalks().length) {
            <ion-badge color="success">{{ store.myActiveWalks().length }}</ion-badge>
          }
        </ion-tab-button>
        <ion-tab-button tab="mapa"
          ><ion-icon name="map-outline" /><ion-label>{{
            'tabs.map' | t
          }}</ion-label></ion-tab-button
        >
        <ion-tab-button tab="sync">
          <ion-icon name="cloud-upload-outline" /><ion-label>{{ 'tabs.sync' | t }}</ion-label>
          @if (sync.attention().length) {
            <ion-badge color="danger">!</ion-badge>
          } @else if (sync.mine().length) {
            <ion-badge color="tertiary">{{ sync.mine().length }}</ion-badge>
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
  `,
})
export class TabsPage {
  readonly store = inject(FieldStore);
  readonly sync = inject(SyncEngine);
}
