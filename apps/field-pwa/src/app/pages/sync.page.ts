import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  IonBadge,
  IonButton,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
} from '@ionic/angular';
import type { PendingOp } from '../core/db';
import { FieldStore } from '../core/field-store.service';
import { Network } from '../core/network.service';
import { Session } from '../core/session.service';
import { I18n, TPipe } from '../core/i18n/i18n.service';
import { SyncEngine } from '../core/sync.service';
import { StatusHeaderComponent } from '../shared/status-header.component';

/** Sincronización y errores: cola visible, conflictos que requieren intervención y datos del dispositivo. */
@Component({
  selector: 'cnp-sync',
  imports: [
    StatusHeaderComponent,
    TPipe,
    IonContent,
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonNote,
    IonButton,
    IonBadge,
    IonIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-status-header [title]="'tabs.sync' | t" />
    <ion-content class="ion-padding">
      <div class="status" [class]="'s-' + sync.status()">
        <h2>{{ label() }}</h2>
        <p>
          {{ (network.online() ? 'sync.online' : 'sync.offlineHint') | t }}
        </p>
        @if (sync.lastSyncAt(); as t) {
          <p>{{ 'sync.last' | t: { date: dt(t) } }}</p>
        }
        @if (store.catalogAt(); as c) {
          <p>{{ 'sync.catalog' | t: { date: dt(c) } }}</p>
        }
        @if (session.meta(); as m) {
          <p>{{ 'sync.offlineUntil' | t: { date: dt(m.offlineUntil) } }}</p>
        }
        @if (sync.lastError(); as e) {
          <p class="err">{{ i18n.error(e) }}</p>
        }
      </div>
      <div class="actions">
        <ion-button
          size="large"
          (click)="sync.run()"
          [disabled]="!network.online() || sync.running()"
          data-testid="sync-now"
          ><ion-icon slot="start" name="sync-outline" />{{ 'sync.now' | t }}</ion-button
        >
        <ion-button
          size="large"
          fill="outline"
          (click)="download()"
          [disabled]="!network.online() || busy()"
          ><ion-icon slot="start" name="cloud-download-outline" />{{
            'sync.download' | t
          }}</ion-button
        >
      </div>

      <ion-list>
        <ion-list-header>{{ 'sync.mine' | t: { count: sync.mine().length } }}</ion-list-header>
        @for (op of sync.mine(); track op.id) {
          <ion-item>
            <ion-label>
              <h3>{{ opLabel(op) }}</h3>
              <p>{{ dt(op.clientCreatedAt) }} · {{ dogsOf(op) }}</p>
              @if (op.lastError) {
                <p class="err">{{ op.lastError.code }}: {{ i18n.error(op.lastError) }}</p>
              }
            </ion-label>
            @if (op.state === 'NEEDS_ATTENTION') {
              <ion-badge color="danger" slot="end">{{ 'sync.attention' | t }}</ion-badge>
              <ion-button slot="end" fill="clear" (click)="sync.dismiss(op)">{{
                'sync.dismiss' | t
              }}</ion-button>
            } @else {
              <ion-badge color="tertiary" slot="end">{{ 'sync.pendingShort' | t }}</ion-badge>
            }
          </ion-item>
        } @empty {
          <ion-item
            ><ion-label>{{ 'sync.empty' | t }}</ion-label></ion-item
          >
        }
      </ion-list>
      @if (sync.evidenceMine().length) {
        <ion-list>
          <ion-list-header>{{
            'sync.evidenceTitle' | t: { count: sync.evidenceMine().length }
          }}</ion-list-header>
          @for (e of sync.evidenceMine(); track e.id) {
            <ion-item>
              <ion-label>
                <h3>{{ 'sync.evidence' | t }}</h3>
                <p>
                  {{ dt(e.createdAt) }} ·
                  {{ (e.incidentId ? 'sync.evidenceReady' : 'sync.evidenceWaiting') | t }}
                </p>
                @if (e.lastError) {
                  <p class="err">{{ e.lastError.code }}: {{ i18n.error(e.lastError) }}</p>
                }
              </ion-label>
              @if (e.state === 'NEEDS_ATTENTION') {
                <ion-badge color="danger" slot="end">{{ 'sync.attention' | t }}</ion-badge>
                <ion-button slot="end" fill="clear" (click)="sync.dismissEvidence(e)">{{
                  'sync.dismiss' | t
                }}</ion-button>
              } @else {
                <ion-badge color="tertiary" slot="end">{{ 'sync.pendingShort' | t }}</ion-badge>
              }
            </ion-item>
          }
        </ion-list>
      }
      @if (sync.attention().length || sync.evidenceAttention().length) {
        <ion-note color="danger">{{ 'sync.conflictsHint' | t }}</ion-note>
      }
      @if (sync.others().length) {
        <ion-list>
          <ion-list-header>{{
            'sync.others' | t: { count: sync.others().length }
          }}</ion-list-header>
          <ion-item
            ><ion-label class="ion-text-wrap">{{ 'sync.othersHint' | t }}</ion-label></ion-item
          >
        </ion-list>
      }
      <ion-list>
        <ion-list-header>{{ 'sync.device' | t }}</ion-list-header>
        <ion-item
          ><ion-label>{{ 'sync.tablet' | t }}</ion-label
          ><ion-note slot="end">{{
            session.device()?.label ?? ('sync.notRegistered' | t)
          }}</ion-note></ion-item
        >
        <ion-item
          ><ion-label>{{ 'sync.storage' | t }}</ion-label
          ><ion-note slot="end">{{
            persisted() === null ? '—' : ((persisted() ? 'sync.granted' : 'sync.notGranted') | t)
          }}</ion-note></ion-item
        >
      </ion-list>
      <p class="hint">{{ 'sync.clearWarning' | t }}</p>
    </ion-content>
  `,
  styles: `
    .status {
      border-radius: 16px;
      padding: 16px;
      border: 1.5px solid #262a5e;
      margin-bottom: 12px;
    }
    .status h2 {
      margin: 0 0 6px;
    }
    .status p {
      margin: 2px 0;
      color: #a0a2cb;
    }
    .err {
      color: #fca5a5 !important;
    }
    .s-synced {
      border-color: #22c55e;
    }
    .s-offline {
      border-color: #f59e0b;
    }
    .s-attention {
      border-color: #ef4444;
      background: #ef444414;
    }
    .s-pending,
    .s-syncing {
      border-color: #22d3ee;
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }
    .hint {
      color: #a0a2cb;
      font-size: 13px;
    }
  `,
})
export class SyncPage {
  readonly sync = inject(SyncEngine);
  readonly network = inject(Network);
  readonly session = inject(Session);
  readonly store = inject(FieldStore);
  readonly i18n = inject(I18n);
  readonly busy = signal(false);
  readonly persisted = signal<boolean | null>(null);

  constructor() {
    void navigator.storage?.persisted?.().then((p) => this.persisted.set(p));
  }

  label(): string {
    return this.i18n.t(`sync.${this.sync.status()}`);
  }
  opLabel(op: PendingOp): string {
    return this.i18n.tOr(`op.${op.opType}`, op.opType);
  }
  dogsOf(op: PendingOp): string {
    const walkId = op.payload['walkId'] as string | undefined;
    const w = this.store.walks().find((x) => x.id === walkId);
    return w ? w.dogs.map((d) => d.name).join(', ') : '';
  }
  dt(iso: string): string {
    return this.i18n.dateTime(iso);
  }
  async download(): Promise<void> {
    this.busy.set(true);
    try {
      await this.store.downloadCatalog();
    } finally {
      this.busy.set(false);
    }
  }
}
