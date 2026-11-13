import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
} from '@angular/core';
import { TPipe } from '../../core/i18n/i18n.service';
import { DogDetailComponent } from './dog-detail.component';

/**
 * Ficha del perro en un panel lateral derecho, para abrirla desde el plano de zonas sin perder
 * de vista el plano. Se cierra con la X, pulsando fuera o con Escape.
 */
@Component({
  selector: 'cnp-dog-drawer',
  imports: [DogDetailComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (dogId(); as id) {
      <div
        class="cnp-drawer-fade fixed inset-0 z-40 bg-black/50"
        (click)="closed.emit()"
        aria-hidden="true"
      ></div>
      <aside
        class="cnp-drawer-in fixed inset-y-0 end-0 z-50 flex w-[min(860px,100vw)] flex-col border-s border-border bg-background shadow-2xl"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'drawer.dogTitle' | t"
        data-cnp-drawer
        data-testid="dog-drawer"
      >
        <div class="grow overflow-y-auto p-4">
          <cnp-dog-detail [id]="id" [drawer]="true" (closed)="closed.emit()" />
        </div>
      </aside>
    }
  `,
})
export class DogDrawerComponent {
  /** Perro a mostrar; `null` mantiene el drawer cerrado. */
  readonly dogId = input<string | null>(null);
  readonly closed = output<void>();

  constructor() {
    // Fase de captura: se comprueba antes de que KTUI cierre el modal con el mismo Escape.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !this.dogId()) return;
      if (document.querySelector('.kt-modal.open')) return; // Escape cierra antes el modal
      this.closed.emit();
    };
    document.addEventListener('keydown', onKey, true);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('keydown', onKey, true));
  }
}
