import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, type ApiError } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { PageHeaderComponent } from '../../shared/ui/ui';

interface Row {
  rowNumber: number;
  source: Record<string, string>;
  name: string;
  boxCode: string | null;
  externalCode: string | null;
  breed: string | null;
  sex: 'M' | 'F' | null;
  isGpp: boolean;
  needsEarlyWalk: boolean;
  notes: string | null;
  needsCodeReview: boolean;
  skip?: boolean;
  errors: string[];
  warnings: string[];
}

/** Importación validada de CSV/XLSX con previsualización, corrección en línea y sin perder la fuente. */
@Component({
  selector: 'cnp-dog-import',
  imports: [FormsModule, RouterLink, PageHeaderComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'import.title' | t"
      [subtitle]="'import.subtitle' | t"
      icon="ki-file-up"
    >
      <a routerLink="/perros" class="kt-btn kt-btn-ghost">{{ 'common.back' | t }}</a>
    </cnp-page-header>
    <div class="kt-card mb-3">
      <div class="kt-card-content flex flex-wrap items-center gap-3">
        <label class="kt-btn kt-btn-primary cursor-pointer"
          ><i class="ki-filled ki-file-up"></i>{{ 'import.pick' | t }}
          <input type="file" accept=".csv,.xlsx,.txt" class="hidden" (change)="pick($event)"
        /></label>
        <span class="text-sm text-muted-foreground">{{ filename() || ('import.noFile' | t) }}</span>
        @if (rows().length) {
          <span class="kt-badge kt-badge-success">{{
            'import.valid' | t: { count: validCount() }
          }}</span>
          <span class="kt-badge kt-badge-destructive">{{
            'import.withErrors' | t: { count: errorCount() }
          }}</span>
          <button
            type="button"
            class="kt-btn kt-btn-primary ms-auto"
            (click)="commit()"
            [disabled]="busy() || errorCount() > 0 || validCount() === 0"
          >
            <i class="ki-filled ki-check"></i>{{ 'import.commit' | t: { count: validCount() } }}
          </button>
        }
      </div>
      <p class="px-5 pb-4 text-xs text-muted-foreground">
        {{ 'import.hint' | t }}
      </p>
    </div>
    @if (rows().length) {
      <div class="kt-card">
        <div class="kt-card-table overflow-x-auto">
          <table class="kt-table text-sm">
            <thead>
              <tr>
                <th>{{ 'import.row' | t }}</th>
                <th>{{ 'import.skip' | t }}</th>
                <th>{{ 'register.firstName' | t }}</th>
                <th>{{ 'csv.box' | t }}</th>
                <th>{{ 'csv.code' | t }}</th>
                <th>{{ 'common.gpp' | t }}</th>
                <th>{{ 'common.ap' | t }}</th>
                <th>{{ 'import.review' | t }}</th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.rowNumber) {
                <tr [class.opacity-50]="r.skip">
                  <td>{{ r.rowNumber }}</td>
                  <td>
                    <input
                      type="checkbox"
                      class="kt-checkbox kt-checkbox-sm"
                      [(ngModel)]="r.skip"
                      (ngModelChange)="touch()"
                      [name]="'s' + r.rowNumber"
                      [attr.aria-label]="'import.skipRow' | t"
                    />
                  </td>
                  <td>
                    <input
                      class="kt-input kt-input-sm w-36"
                      [(ngModel)]="r.name"
                      (ngModelChange)="touch()"
                      [name]="'n' + r.rowNumber"
                    />
                  </td>
                  <td>
                    <input
                      class="kt-input kt-input-sm w-20"
                      [(ngModel)]="r.boxCode"
                      (ngModelChange)="touch()"
                      [name]="'b' + r.rowNumber"
                    />
                  </td>
                  <td>
                    <input
                      class="kt-input kt-input-sm w-32"
                      [(ngModel)]="r.externalCode"
                      (ngModelChange)="touch()"
                      [name]="'c' + r.rowNumber"
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      class="kt-checkbox kt-checkbox-sm"
                      [(ngModel)]="r.isGpp"
                      [name]="'g' + r.rowNumber"
                      [attr.aria-label]="'common.gpp' | t"
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      class="kt-checkbox kt-checkbox-sm"
                      [(ngModel)]="r.needsEarlyWalk"
                      [name]="'a' + r.rowNumber"
                      [attr.aria-label]="'common.ap' | t"
                    />
                  </td>
                  <td class="max-w-md">
                    @for (e of r.errors; track e) {
                      <div class="text-xs text-red-400">
                        <i class="ki-filled ki-cross-circle"></i> {{ e }}
                      </div>
                    }
                    @for (w of r.warnings; track w) {
                      <div class="text-xs text-amber-300">
                        <i class="ki-filled ki-information-2"></i> {{ w }}
                      </div>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }
  `,
})
export class DogImportComponent {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  readonly rows = signal<Row[]>([]);
  readonly filename = signal('');
  readonly busy = signal(false);
  private readonly tick = signal(0);
  readonly validCount = computed(
    () => (this.tick(), this.rows().filter((r) => !r.skip && r.errors.length === 0).length),
  );
  readonly errorCount = computed(
    () => (this.tick(), this.rows().filter((r) => !r.skip && r.errors.length > 0).length),
  );

  touch(): void {
    // Errores de la previsualización: se re-validan en servidor al confirmar; aquí se limpian al editar.
    for (const r of this.rows())
      if (r.errors.length && r.name)
        r.errors = r.errors.filter((e) => !e.startsWith('Falta el nombre'));
    this.tick.update((n) => n + 1);
  }

  async pick(ev: Event): Promise<void> {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.filename.set(file.name);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await this.api.upload<{ rows: Row[] }>(
        `/centers/${this.session.centerId()}/dogs/import/preview`,
        fd,
      );
      this.rows.set(res.rows);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  async commit(): Promise<void> {
    this.busy.set(true);
    try {
      const res = await this.api.post<{ created: number; skipped: number }>(
        `/centers/${this.session.centerId()}/dogs/import/commit`,
        {
          filename: this.filename(),
          rows: this.rows().map(({ errors: _e, warnings: _w, ...r }) => r),
        },
      );
      toast(this.i18n.t('import.done', { created: res.created, skipped: res.skipped }), 'success');
      this.rows.set([]);
    } catch (e) {
      const err = e as ApiError;
      const details =
        (err.details as { rows?: { rowNumber: number; errors: string[] }[] } | undefined)?.rows ??
        [];
      for (const d of details) {
        const r = this.rows().find((x) => x.rowNumber === d.rowNumber);
        if (r) r.errors = d.errors;
      }
      this.tick.update((n) => n + 1);
      toast(this.i18n.error(err), 'error');
    } finally {
      this.busy.set(false);
    }
  }
}
