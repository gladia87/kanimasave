import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { InventoryArea, InventoryItemDto, InventoryMovementDto } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtDate, fmtDateTime } from '../format';
import { EmptyStateComponent, ModalComponent } from '../ui/ui';

type MoveReason = 'IN' | 'USE' | 'ADJUST' | 'EXPIRED';

interface ItemForm {
  name: string;
  category: string;
  unit: string;
  quantity: number | null;
  minQuantity: number | null;
  expiresAt: string;
  place: string;
  notes: string;
}

const EMPTY: ItemForm = {
  name: '',
  category: '',
  unit: '',
  quantity: null,
  minQuantity: null,
  expiresAt: '',
  place: '',
  notes: '',
};

/** Inventario de una zona: botiquín/material (VET) o comida (DINING). Stock con movimientos auditados. */
@Component({
  selector: 'cnp-inventory-panel',
  imports: [FormsModule, EmptyStateComponent, ModalComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="kt-card" [attr.data-testid]="'inventory-' + area()">
      <div class="kt-card-header flex-wrap gap-2">
        <h2 class="kt-card-title flex items-center gap-2">
          <i class="ki-filled" [class]="area() === 'DINING' ? 'ki-basket' : 'ki-capsule'"></i>
          {{ 'invArea.' + area() | t }}
        </h2>
        <div class="flex flex-wrap items-center gap-2">
          <span class="kt-badge kt-badge-outline">{{
            'inv.items' | t: { count: items().length }
          }}</span>
          @if (lowCount()) {
            <span class="kt-badge kt-badge-destructive"
              ><i class="ki-filled ki-arrow-down"></i
              >{{ 'inv.lowCount' | t: { count: lowCount() } }}</span
            >
          }
          @if (expiringCount()) {
            <span class="kt-badge kt-badge-warning"
              ><i class="ki-filled ki-time"></i
              >{{ 'inv.expiringCount' | t: { count: expiringCount() } }}</span
            >
          }
          <input
            class="kt-input kt-input-sm w-48"
            type="search"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            name="q"
            [placeholder]="'common.search' | t"
            [attr.aria-label]="'common.search' | t"
          />
          @if (canManage()) {
            <button type="button" class="kt-btn kt-btn-primary kt-btn-sm" (click)="openNew()">
              <i class="ki-filled ki-plus"></i>{{ 'inv.new' | t }}
            </button>
          }
        </div>
      </div>
      <div class="kt-card-table overflow-x-auto">
        <table class="kt-table">
          <thead>
            <tr>
              <th>{{ 'inv.item' | t }}</th>
              <th class="text-end">{{ 'inv.stock' | t }}</th>
              <th class="text-end">{{ 'inv.min' | t }}</th>
              @if (area() === 'DINING') {
                <th class="text-end">{{ 'inv.dailyUse' | t }}</th>
                <th class="text-end">{{ 'inv.daysLeft' | t }}</th>
              }
              <th>{{ 'inv.expires' | t }}</th>
              <th class="text-end">{{ 'common.action' | t }}</th>
            </tr>
          </thead>
          <tbody>
            @for (i of filtered(); track i.id) {
              <tr>
                <td>
                  <div class="font-semibold">{{ i.name }}</div>
                  <div class="text-xs text-muted-foreground">
                    {{ i.category ?? '' }}{{ i.category && i.place ? ' · ' : ''
                    }}{{ i.place ?? '' }}
                    @if (area() === 'DINING' && i.dogsUsing) {
                      · {{ 'inv.dogsUsing' | t: { count: i.dogsUsing } }}
                    }
                  </div>
                </td>
                <td class="text-end">
                  <span class="font-bold" [class.text-red-400]="i.low">{{ qty(i.quantity) }}</span>
                  <span class="text-xs text-muted-foreground"> {{ i.unit }}</span>
                  @if (i.low) {
                    <div>
                      <span class="kt-badge kt-badge-sm kt-badge-destructive">{{
                        'inv.low' | t
                      }}</span>
                    </div>
                  }
                </td>
                <td class="text-end text-sm text-muted-foreground">
                  {{ i.minQuantity === null ? '—' : qty(i.minQuantity) }}
                </td>
                @if (area() === 'DINING') {
                  <td class="text-end text-sm">
                    {{ i.dailyUse === null ? '—' : qty(i.dailyUse) + ' ' + i.unit }}
                  </td>
                  <td class="text-end">
                    @if (i.daysLeft === null) {
                      <span class="text-muted-foreground">—</span>
                    } @else {
                      <span
                        class="kt-badge kt-badge-sm"
                        [class]="
                          i.daysLeft < 3
                            ? 'kt-badge-destructive'
                            : i.daysLeft < 7
                              ? 'kt-badge-warning'
                              : 'kt-badge-success'
                        "
                        >{{ 'inv.days' | t: { count: i.daysLeft } }}</span
                      >
                    }
                  </td>
                }
                <td>
                  @if (i.expiresAt) {
                    <span
                      class="kt-badge kt-badge-sm"
                      [class]="
                        i.expired
                          ? 'kt-badge-destructive'
                          : i.expiringSoon
                            ? 'kt-badge-warning'
                            : 'kt-badge-outline'
                      "
                      >{{ i.expired ? ('inv.expired' | t) + ' · ' : ''
                      }}{{ date(i.expiresAt) }}</span
                    >
                  } @else {
                    <span class="text-muted-foreground">—</span>
                  }
                </td>
                <td class="whitespace-nowrap text-end">
                  @if (canManage()) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-sm kt-btn-outline"
                      (click)="openMove(i, 'IN')"
                      [title]="'invReason.IN' | t"
                    >
                      <i class="ki-filled ki-plus"></i>
                    </button>
                    <button
                      type="button"
                      class="kt-btn kt-btn-sm kt-btn-outline"
                      (click)="openMove(i, 'USE')"
                      [title]="'invReason.USE' | t"
                    >
                      <i class="ki-filled ki-minus"></i>
                    </button>
                  }
                  <button
                    type="button"
                    class="kt-btn kt-btn-sm kt-btn-ghost"
                    (click)="openHistory(i)"
                    [title]="'inv.movements' | t"
                    [attr.aria-label]="'inv.movements' | t"
                  >
                    <i class="ki-filled ki-time"></i>
                  </button>
                  @if (canManage()) {
                    <button
                      type="button"
                      class="kt-btn kt-btn-sm kt-btn-ghost"
                      (click)="openEdit(i)"
                      [title]="'common.edit' | t"
                      [attr.aria-label]="'common.edit' | t"
                    >
                      <i class="ki-filled ki-pencil"></i>
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td [attr.colspan]="area() === 'DINING' ? 7 : 5">
                  <cnp-empty [title]="'inv.empty' | t" icon="ki-package" />
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>

    <cnp-modal
      [open]="!!editing()"
      [title]="(editing() === 'new' ? 'inv.new' : 'inv.edit') | t"
      (closed)="editing.set(null)"
    >
      <div class="grid grid-cols-2 gap-3">
        <label class="col-span-2 flex flex-col gap-1 text-sm"
          >{{ 'common.name' | t
          }}<input class="kt-input" [(ngModel)]="form.name" name="n" maxlength="120"
        /></label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'inv.category' | t }}
          <input
            class="kt-input"
            [(ngModel)]="form.category"
            name="c"
            list="inv-cats"
            maxlength="60"
          />
          <datalist id="inv-cats">
            @for (c of categories(); track c) {
              <option [value]="c"></option>
            }
          </datalist>
        </label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'inv.unit' | t }}
          <input
            class="kt-input"
            [(ngModel)]="form.unit"
            name="u"
            list="inv-units"
            maxlength="12"
          />
          <datalist id="inv-units">
            @for (u of units(); track u) {
              <option [value]="u"></option>
            }
          </datalist>
        </label>
        @if (editing() === 'new') {
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'inv.initial' | t
            }}<input
              class="kt-input"
              type="number"
              min="0"
              step="any"
              [(ngModel)]="form.quantity"
              name="q0"
          /></label>
        }
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'inv.min' | t
          }}<input
            class="kt-input"
            type="number"
            min="0"
            step="any"
            [(ngModel)]="form.minQuantity"
            name="m"
        /></label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'inv.expires' | t
          }}<input class="kt-input" type="date" [(ngModel)]="form.expiresAt" name="e"
        /></label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'inv.place' | t
          }}<input class="kt-input" [(ngModel)]="form.place" name="p" maxlength="80"
        /></label>
        <label class="col-span-2 flex flex-col gap-1 text-sm"
          >{{ 'inv.notes' | t
          }}<textarea
            class="kt-textarea"
            rows="2"
            [(ngModel)]="form.notes"
            name="no"
            maxlength="500"
          ></textarea>
        </label>
        @if (area() === 'DINING') {
          <p class="col-span-2 text-xs text-muted-foreground">{{ 'inv.foodHint' | t }}</p>
        }
      </div>
      <div footer class="flex w-full items-center gap-2">
        @if (editing() !== 'new') {
          <button type="button" class="kt-btn kt-btn-ghost text-red-400" (click)="remove()">
            <i class="ki-filled ki-trash"></i>{{ 'inv.remove' | t }}
          </button>
        }
        <span class="grow"></span>
        <button type="button" class="kt-btn kt-btn-outline" (click)="editing.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="!form.name.trim() || !form.unit.trim()"
          (click)="save()"
        >
          {{ 'common.save' | t }}
        </button>
      </div>
    </cnp-modal>

    <cnp-modal [open]="!!moving()" [title]="moving()?.name ?? ''" (closed)="moving.set(null)">
      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap gap-1.5" role="group">
          @for (r of reasons; track r) {
            <button
              type="button"
              class="cnp-pill"
              [attr.aria-pressed]="moveReason() === r"
              (click)="moveReason.set(r)"
            >
              {{ 'invReason.' + r | t }}
            </button>
          }
        </div>
        <label class="flex flex-col gap-1 text-sm"
          >{{ (moveReason() === 'ADJUST' ? 'inv.adjustBy' : 'inv.quantity') | t }} ({{
            moving()?.unit
          }})
          <input class="kt-input" type="number" step="any" [(ngModel)]="moveQty" name="mq" />
        </label>
        <label class="flex flex-col gap-1 text-sm"
          >{{ 'inv.notes' | t
          }}<input class="kt-input" [(ngModel)]="moveNote" name="mn" maxlength="300"
        /></label>
        <p class="text-xs text-muted-foreground">
          {{ 'inv.current' | t: { qty: qty(moving()?.quantity ?? 0), unit: moving()?.unit ?? '' } }}
        </p>
      </div>
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="moving.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button type="button" class="kt-btn kt-btn-primary" [disabled]="!moveQty" (click)="move()">
          {{ 'common.register' | t }}
        </button>
      </div>
    </cnp-modal>

    <cnp-modal
      [open]="!!historyOf()"
      [title]="historyOf()?.name ?? ''"
      (closed)="historyOf.set(null)"
    >
      <ul class="flex max-h-[60vh] flex-col gap-1.5 overflow-y-auto">
        @for (m of movements(); track m.id) {
          <li class="cnp-list-item">
            <span
              class="w-20 shrink-0 text-end font-mono font-bold"
              [class]="m.delta < 0 ? 'text-red-400' : 'text-emerald-400'"
              >{{ m.delta > 0 ? '+' : '' }}{{ qty(m.delta) }}</span
            >
            <div class="min-w-0 grow text-sm">
              <div class="font-medium">
                {{ reasonLabel(m.reason) }}{{ m.note ? ' · ' + m.note : '' }}
              </div>
              <div class="text-xs text-muted-foreground">
                {{ dateTime(m.createdAt) }} · {{ m.createdBy.displayName }}
              </div>
            </div>
          </li>
        } @empty {
          <li><cnp-empty [title]="'inv.noMovements' | t" icon="ki-time" /></li>
        }
      </ul>
    </cnp-modal>
  `,
})
export class InventoryPanelComponent {
  readonly area = input.required<InventoryArea>();
  private readonly api = inject(Api);
  private readonly store = inject(CenterStore);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  readonly items = signal<InventoryItemDto[]>([]);
  readonly search = signal('');
  readonly editing = signal<'new' | InventoryItemDto | null>(null);
  readonly moving = signal<InventoryItemDto | null>(null);
  readonly moveReason = signal<MoveReason>('IN');
  readonly historyOf = signal<InventoryItemDto | null>(null);
  readonly movements = signal<InventoryMovementDto[]>([]);
  readonly reasons: MoveReason[] = ['IN', 'USE', 'ADJUST', 'EXPIRED'];
  form: ItemForm = { ...EMPTY };
  moveQty: number | null = null;
  moveNote = '';

  readonly canManage = computed(() => this.session.can('inventory.manage'));
  readonly lowCount = computed(() => this.items().filter((i) => i.low).length);
  readonly expiringCount = computed(
    () => this.items().filter((i) => i.expired || i.expiringSoon).length,
  );
  readonly categories = computed(() => {
    const base: string[] =
      this.area() === 'DINING'
        ? ['Pienso seco', 'Comida húmeda', 'Dieta veterinaria', 'Premios', 'Suplementos']
        : [
            'Medicamento',
            'Antiparasitario',
            'Vacuna',
            'Material de curas',
            'Higiene',
            'Instrumental',
          ];
    return [
      ...new Set([
        ...base,
        ...this.items()
          .map((i) => i.category)
          .filter((c): c is string => !!c),
      ]),
    ];
  });
  readonly units = computed(() =>
    this.area() === 'DINING' ? ['kg', 'g', 'lata', 'ud'] : ['ud', 'comp', 'ml', 'caja', 'vial'],
  );
  readonly filtered = computed(() => {
    const q = this.search().trim().toLocaleLowerCase('es');
    const list = [...this.items()].sort((a, b) => Number(b.low) - Number(a.low));
    return q
      ? list.filter((i) =>
          `${i.name} ${i.category ?? ''} ${i.place ?? ''}`.toLocaleLowerCase('es').includes(q),
        )
      : list;
  });

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      const area = this.area();
      this.store.revision();
      if (c) void this.load(c, area);
    });
  }

  private async load(centerId: string, area: InventoryArea): Promise<void> {
    try {
      this.items.set(
        await this.api.get<InventoryItemDto[]>(`/centers/${centerId}/inventory`, { area }),
      );
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  private reload(): Promise<void> {
    return this.load(this.session.centerId()!, this.area());
  }

  openNew(): void {
    this.form = { ...EMPTY, unit: this.area() === 'DINING' ? 'kg' : 'ud' };
    this.editing.set('new');
  }

  openEdit(i: InventoryItemDto): void {
    this.form = {
      name: i.name,
      category: i.category ?? '',
      unit: i.unit,
      quantity: null,
      minQuantity: i.minQuantity,
      expiresAt: i.expiresAt ?? '',
      place: i.place ?? '',
      notes: i.notes ?? '',
    };
    this.editing.set(i);
  }

  async save(): Promise<void> {
    const e = this.editing();
    const f = this.form;
    const body = {
      name: f.name.trim(),
      category: f.category.trim() || null,
      unit: f.unit.trim(),
      minQuantity: f.minQuantity ?? null,
      expiresAt: f.expiresAt || null,
      place: f.place.trim() || null,
      notes: f.notes.trim() || null,
    };
    try {
      if (e === 'new')
        await this.api.post(`/centers/${this.session.centerId()}/inventory`, {
          ...body,
          area: this.area(),
          quantity: f.quantity ?? 0,
        });
      else if (e) await this.api.patch(`/inventory/${e.id}`, body);
      toast(this.i18n.t('inv.saved'), 'success');
      this.editing.set(null);
      await this.reload();
    } catch (err) {
      toast(this.i18n.error(err), 'error');
    }
  }

  async remove(): Promise<void> {
    const e = this.editing();
    if (!e || e === 'new') return;
    try {
      await this.api.delete(`/inventory/${e.id}`);
      this.editing.set(null);
      await this.reload();
    } catch (err) {
      toast(this.i18n.error(err), 'error');
    }
  }

  openMove(i: InventoryItemDto, reason: MoveReason): void {
    this.moveReason.set(reason);
    this.moveQty = null;
    this.moveNote = '';
    this.moving.set(i);
  }

  async move(): Promise<void> {
    const i = this.moving();
    if (!i || !this.moveQty) return;
    try {
      await this.api.post(`/inventory/${i.id}/movements`, {
        delta: Number(this.moveQty),
        reason: this.moveReason(),
        ...(this.moveNote.trim() ? { note: this.moveNote.trim() } : {}),
      });
      toast(this.i18n.t('inv.saved'), 'success');
      this.moving.set(null);
      await this.reload();
    } catch (err) {
      toast(this.i18n.error(err), 'error');
    }
  }

  async openHistory(i: InventoryItemDto): Promise<void> {
    this.movements.set([]);
    this.historyOf.set(i);
    try {
      this.movements.set(
        await this.api.get<InventoryMovementDto[]>(`/inventory/${i.id}/movements`),
      );
    } catch (err) {
      toast(this.i18n.error(err), 'error');
    }
  }

  reasonLabel(r: string): string {
    return this.i18n.tOr(`invReason.${r}`, r);
  }

  qty(n: number): string {
    return new Intl.NumberFormat(this.i18n.intl(), { maximumFractionDigits: 3 }).format(n);
  }

  date = fmtDate;
  dateTime = fmtDateTime;
}
