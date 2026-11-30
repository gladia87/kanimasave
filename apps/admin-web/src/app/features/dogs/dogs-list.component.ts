import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { DogListItemDto, LocationDto } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { TPipe } from '../../core/i18n/i18n.service';
import { Session } from '../../core/session.service';
import {
  AvatarComponent,
  EmptyStateComponent,
  PageHeaderComponent,
  StateBadgeComponent,
  WalkAgeComponent,
} from '../../shared/ui/ui';

@Component({
  selector: 'cnp-dogs-list',
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    AvatarComponent,
    StateBadgeComponent,
    WalkAgeComponent,
    EmptyStateComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'nav.dogs' | t"
      [subtitle]="'common.dogsCount' | t: { count: rows().length }"
      icon="ki-abstract-26"
    >
      <span class="flex flex-wrap items-center gap-2" data-tour="dogs-actions">
        @if (session.can('dog.import')) {
          <a routerLink="/perros/importar" class="kt-btn kt-btn-outline"
            ><i class="ki-filled ki-file-up"></i>{{ 'dogs.import' | t }}</a
          >
        }
        @if (session.can('dog.write')) {
          <a routerLink="/perros/nuevo" class="kt-btn kt-btn-primary"
            ><i class="ki-filled ki-plus"></i>{{ 'dogs.new' | t }}</a
          >
        }
      </span>
    </cnp-page-header>
    <div class="kt-card">
      <div class="kt-card-header flex-wrap gap-2">
        <div class="flex flex-wrap items-center gap-2" data-tour="dogs-filters">
          <div class="kt-input w-64">
            <i class="ki-filled ki-magnifier"></i
            ><input
              type="search"
              [placeholder]="'dogs.searchPlaceholder' | t"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              [attr.aria-label]="'dogs.search' | t"
            />
          </div>
          <select
            class="kt-select w-44"
            [ngModel]="box()"
            (ngModelChange)="box.set($event)"
            [attr.aria-label]="'dogs.filterBox' | t"
          >
            <option value="">{{ 'dogs.allBoxes' | t }}</option>
            @for (l of boxes(); track l.id) {
              <option [value]="l.id">{{ l.code }}</option>
            }
          </select>
          <select
            class="kt-select w-44"
            [ngModel]="status()"
            (ngModelChange)="status.set($event)"
            [attr.aria-label]="'common.status' | t"
          >
            <option value="">{{ 'dogs.presentAndUnavailable' | t }}</option>
            <option value="PRESENT">{{ 'dogs.statusPresent' | t }}</option>
            <option value="UNAVAILABLE">{{ 'dogs.statusUnavailable' | t }}</option>
            <option value="LEFT">{{ 'dogs.statusLeft' | t }}</option>
            <option value="ADOPTED">{{ 'dogs.statusAdopted' | t }}</option>
          </select>
        </div>
      </div>
      <div class="kt-card-table overflow-x-auto">
        <table class="kt-table">
          <thead>
            <tr>
              <th>{{ 'common.dog' | t }}</th>
              <th>{{ 'csv.box' | t }}</th>
              <th>{{ 'dogs.colCode' | t }}</th>
              <th>{{ 'board.colLastWalk' | t }}</th>
              <th>{{ 'board.colFlags' | t }}</th>
              <th>{{ 'common.status' | t }}</th>
            </tr>
          </thead>
          <tbody>
            @for (d of rows(); track d.id) {
              <tr>
                <td>
                  <a
                    [routerLink]="['/perros', d.id]"
                    class="flex items-center gap-2.5 font-semibold hover:text-primary"
                    ><cnp-avatar [src]="d.photoUrl" [alt]="d.name" [size]="36" />{{ d.name }}</a
                  >
                </td>
                <td>{{ d.boxCode ?? '—' }}</td>
                <td class="text-sm text-muted-foreground">
                  {{ d.externalCode ?? ('dogs.noCode' | t) }}
                </td>
                <td><cnp-walk-age [age]="d.walkAge" /></td>
                <td>
                  <div class="flex flex-wrap gap-1">
                    @if (d.needsEarlyWalk) {
                      <span class="kt-badge kt-badge-sm kt-badge-destructive kt-badge-outline">{{
                        'common.ap' | t
                      }}</span>
                    }
                    @if (d.isGpp) {
                      <span class="kt-badge kt-badge-sm kt-badge-warning kt-badge-outline">{{
                        'common.gpp' | t
                      }}</span>
                    }
                    @if (d.flags.hasRestrictions) {
                      <span class="kt-badge kt-badge-sm kt-badge-info kt-badge-outline">{{
                        'common.restriction' | t
                      }}</span>
                    }
                    @if (d.flags.needsCodeReview) {
                      <span class="kt-badge kt-badge-sm kt-badge-secondary kt-badge-outline">{{
                        'common.codeReview' | t
                      }}</span>
                    }
                  </div>
                </td>
                <td><cnp-state-badge [state]="d.sceneState" /></td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6"><cnp-empty [title]="'dogs.empty' | t" /></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class DogsListComponent {
  private readonly api = inject(Api);
  readonly session = inject(Session);
  private readonly store = inject(CenterStore);
  readonly dogs = signal<DogListItemDto[]>([]);
  readonly boxes = signal<LocationDto[]>([]);
  readonly search = signal('');
  readonly box = signal('');
  readonly status = signal('');
  readonly rows = computed(() => {
    const q = this.search().trim().toLocaleLowerCase('es');
    return this.dogs().filter(
      (d) =>
        (!q ||
          `${d.name} ${d.boxCode ?? ''} ${d.externalCode ?? ''}`
            .toLocaleLowerCase('es')
            .includes(q)) &&
        (!this.box() || d.locationId === this.box()),
    );
  });

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      const status = this.status();
      this.store.revision();
      if (!c) return;
      void this.api
        .get<DogListItemDto[]>(`/centers/${c}/dogs`, { status: status || undefined })
        .then((d) => this.dogs.set(d));
    });
    effect(() => {
      const c = this.session.centerId();
      if (c)
        void this.api
          .get<LocationDto[]>(`/centers/${c}/locations`)
          .then((l) => this.boxes.set(l.filter((x) => x.type === 'BOX')));
    });
  }
}
