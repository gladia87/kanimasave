import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonButtons, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { Session } from '../core/session.service';
import { I18n, TPipe } from '../core/i18n/i18n.service';
import { SyncEngine } from '../core/sync.service';

/** Cabecera con estado de conexión/sincronización SIEMPRE visible y cierre de sesión. */
@Component({
  selector: 'cnp-status-header',
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>
          <div class="hdr">
            <img src="brand/kanimasave-mark-light.png" alt="" class="logo" />
            <span>{{ title() }}</span>
          </div>
        </ion-title>
        <ion-buttons slot="end">
          <a
            routerLink="/tabs/sync"
            class="sync-chip"
            [class]="'sync-' + sync.status()"
            [attr.aria-label]="'header.status' | t: { label: label() }"
            data-testid="sync-status"
          >
            <ion-icon [name]="icon()" aria-hidden="true" />{{ label() }}
            @if (sync.pendingCount()) {
              <b>{{ sync.pendingCount() }}</b>
            }
          </a>
          <ion-button
            (click)="toggleLocale()"
            fill="clear"
            class="lang-btn"
            [attr.aria-label]="'app.language' | t"
            data-testid="header-locale"
            >{{ i18n.locale().toUpperCase() }}</ion-button
          >
          <ion-button
            (click)="session.logout()"
            [attr.aria-label]="'header.logout' | t"
            class="user-btn"
          >
            <ion-icon slot="start" name="log-out-outline" />{{ firstName() }}
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
  `,
  styles: `
    .hdr {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 800;
      letter-spacing: 0.03em;
    }
    .logo {
      width: 26px;
      height: 26px;
    }
    .sync-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      border: 1.5px solid;
      min-height: 36px;
    }
    .sync-chip b {
      background: rgba(255, 255, 255, 0.15);
      border-radius: 999px;
      padding: 0 7px;
    }
    .sync-offline {
      color: #fbbf24;
      border-color: #f59e0b80;
      background: #f59e0b1a;
    }
    .sync-pending {
      color: #67e8f9;
      border-color: #22d3ee80;
      background: #22d3ee1a;
    }
    .sync-syncing {
      color: #a5f3fc;
      border-color: #22d3ee80;
    }
    .sync-synced {
      color: #4ade80;
      border-color: #22c55e80;
      background: #22c55e14;
    }
    .sync-attention {
      color: #fca5a5;
      border-color: #ef4444;
      background: #ef444426;
    }
    .user-btn,
    .lang-btn {
      font-weight: 600;
      text-transform: none;
    }
  `,
})
export class StatusHeaderComponent {
  readonly title = input('KanimaSave');
  readonly sync = inject(SyncEngine);
  readonly session = inject(Session);
  readonly i18n = inject(I18n);
  readonly label = computed(() => this.i18n.t(`sync.${this.sync.status()}`));
  readonly icon = computed(
    () =>
      ({
        offline: 'cloud-offline-outline',
        pending: 'cloud-upload-outline',
        syncing: 'sync-outline',
        synced: 'cloud-done-outline',
        attention: 'alert-circle-outline',
      })[this.sync.status()],
  );
  readonly firstName = computed(() => this.session.meta()?.displayName.split(' ')[0] ?? '');

  /** Alterna castellano/catalán (la tablet recuerda la elección). */
  toggleLocale(): void {
    this.i18n.setLocale(this.i18n.locale() === 'es' ? 'ca' : 'es');
  }
}
