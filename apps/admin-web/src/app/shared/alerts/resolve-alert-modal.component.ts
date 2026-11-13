import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { AlertDto } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { ModalComponent, SeverityBadgeComponent } from '../ui/ui';

/**
 * «Alerta Resuelta»: pide una nota antes de cerrar la alerta. La API guarda quién la resolvió
 * y la nota, que después se muestran en el historial de alertas.
 */
@Component({
  selector: 'cnp-resolve-alert',
  imports: [FormsModule, ModalComponent, SeverityBadgeComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-modal
      [open]="!!alert()"
      [title]="'alerts.resolveTitle' | t"
      width="480px"
      (closed)="closed.emit()"
    >
      @if (alert(); as a) {
        <div class="mb-3 flex items-start gap-2 text-sm">
          <cnp-severity [severity]="a.severity" />
          <div class="min-w-0">
            <div class="font-medium">{{ a.title }}</div>
            <div class="text-xs text-muted-foreground">{{ 'alertKind.' + a.kind | t }}</div>
          </div>
        </div>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'alerts.resolveNote' | t
          }}<textarea
            class="kt-textarea"
            rows="4"
            maxlength="2000"
            [placeholder]="'alerts.resolveNotePlaceholder' | t"
            [(ngModel)]="note"
            name="alertResolutionNote"
          ></textarea>
        </label>
        <p class="mt-2 text-xs text-muted-foreground">
          <i class="ki-filled ki-user"></i>
          {{ 'alerts.resolveNoteHint' | t: { name: session.displayName() } }}
        </p>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="closed.emit()">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="busy() || !note.trim()"
          (click)="confirm()"
        >
          <i class="ki-filled ki-check"></i>{{ 'alerts.resolve' | t }}
        </button>
      </div>
    </cnp-modal>
  `,
})
export class ResolveAlertModalComponent {
  /** Alerta a resolver; `null` mantiene el modal cerrado. */
  readonly alert = input<AlertDto | null>(null);
  readonly closed = output<void>();
  readonly resolved = output<AlertDto>();
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly store = inject(CenterStore);
  private readonly i18n = inject(I18n);
  readonly busy = signal(false);
  note = '';

  constructor() {
    effect(() => {
      this.alert();
      this.note = '';
    });
  }

  async confirm(): Promise<void> {
    const a = this.alert();
    const note = this.note.trim();
    if (!a || !note) return;
    this.busy.set(true);
    try {
      const updated = await this.api.patch<AlertDto>(`/alerts/${a.id}`, {
        state: 'RESOLVED',
        note,
      });
      toast(this.i18n.t('alerts.resolved'), 'success');
      this.resolved.emit(updated);
      this.closed.emit();
      await this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.busy.set(false);
    }
  }
}
