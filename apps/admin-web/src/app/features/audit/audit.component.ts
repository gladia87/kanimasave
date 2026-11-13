import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { API_BASE } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { Session } from '../../core/session.service';
import { fmtDateTime } from '../../shared/format';
import { PageHeaderComponent } from '../../shared/ui/ui';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

interface AuditRow {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  actorName: string | null;
  result: string;
  reason: string | null;
  deviceId: string | null;
  timestamp: string;
}

/** Auditoría inmutable: quién, qué, cuándo, desde qué dispositivo y resultado. */
@Component({
  selector: 'cnp-audit',
  imports: [FormsModule, PageHeaderComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'nav.audit' | t"
      [subtitle]="'audit.subtitle' | t"
      icon="ki-shield-tick"
    >
      <select
        class="kt-select w-48"
        [(ngModel)]="entity"
        (ngModelChange)="reload()"
        name="e"
        [attr.aria-label]="'audit.entity' | t"
      >
        <option value="">{{ 'audit.allEntities' | t }}</option>
        @for (e of entities; track e) {
          <option [value]="e">{{ 'entity.' + e | t }}</option>
        }
      </select>
    </cnp-page-header>
    <div class="kt-card">
      <div class="kt-card-table overflow-x-auto">
        <table class="kt-table text-sm">
          <thead>
            <tr>
              <th>{{ 'common.date' | t }}</th>
              <th>{{ 'audit.actor' | t }}</th>
              <th>{{ 'audit.action' | t }}</th>
              <th>{{ 'audit.entity' | t }}</th>
              <th>{{ 'audit.result' | t }}</th>
              <th>{{ 'audit.reason' | t }}</th>
            </tr>
          </thead>
          <tbody>
            @for (r of rows(); track r.id) {
              <tr>
                <td class="whitespace-nowrap">{{ dt(r.timestamp) }}</td>
                <td>{{ r.actorName ?? '—' }}</td>
                <td class="font-mono text-xs">{{ r.action }}</td>
                <td class="text-xs">
                  {{ entityLabel(r.entity) }}
                  <span class="text-muted-foreground">{{ r.entityId?.slice(0, 8) }}</span>
                </td>
                <td>
                  <span
                    class="kt-badge kt-badge-sm"
                    [class]="r.result === 'OK' ? 'kt-badge-success' : 'kt-badge-destructive'"
                    >{{ r.result }}</span
                  >
                </td>
                <td class="text-xs">{{ r.reason }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (cursor()) {
        <div class="kt-card-footer justify-center">
          <button type="button" class="kt-btn kt-btn-outline" (click)="more()">
            {{ 'common.loadMore' | t }}
          </button>
        </div>
      }
    </div>
  `,
})
export class AuditComponent {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  readonly entities = [
    'TrackingTask',
    'WalkGroup',
    'Dog',
    'DogAuthorization',
    'User',
    'Alert',
    'Incident',
    'VetNotice',
  ] as const;
  readonly rows = signal<AuditRow[]>([]);
  readonly cursor = signal<string | null>(null);
  entity = '';

  constructor() {
    effect(() => {
      if (this.session.centerId()) void this.reload();
    });
  }

  private async fetch(cursor?: string): Promise<void> {
    const params: Record<string, string> = {};
    if (this.entity) params['entity'] = this.entity;
    if (cursor) params['cursor'] = cursor;
    const res = await firstValueFrom(
      this.http.get<{ data: AuditRow[]; meta: { nextCursor: string | null } }>(
        `${API_BASE}/centers/${this.session.centerId()}/audit`,
        { params },
      ),
    );
    this.rows.update((r) => (cursor ? [...r, ...res.data] : res.data));
    this.cursor.set(res.meta.nextCursor);
  }

  reload(): Promise<void> {
    return this.fetch();
  }
  more(): Promise<void> {
    return this.fetch(this.cursor() ?? undefined);
  }
  dt = fmtDateTime;
  entityLabel(e: string): string {
    return this.i18n.tOr(`entity.${e}`, e);
  }
}
