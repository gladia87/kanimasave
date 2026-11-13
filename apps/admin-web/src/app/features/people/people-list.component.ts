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
import type { Role, UserListItemDto } from '@kanimasave/shared';
import { Api } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import {
  AvatarComponent,
  EmptyStateComponent,
  ModalComponent,
  PageHeaderComponent,
} from '../../shared/ui/ui';

@Component({
  selector: 'cnp-people-list',
  imports: [
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    AvatarComponent,
    EmptyStateComponent,
    ModalComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header
      [title]="'nav.team' | t"
      [subtitle]="'people.count' | t: { count: people().length }"
      icon="ki-people"
    >
      @if (session.can('user.manage')) {
        <button type="button" class="kt-btn kt-btn-primary" (click)="inviteOpen.set(true)">
          <i class="ki-filled ki-sms"></i>{{ 'people.invite' | t }}
        </button>
      }
    </cnp-page-header>
    <div class="kt-card">
      <div class="kt-card-header">
        <div class="kt-input w-64">
          <i class="ki-filled ki-magnifier"></i
          ><input
            type="search"
            [placeholder]="'people.search' | t"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            [attr.aria-label]="'common.search' | t"
          />
        </div>
      </div>
      <div class="kt-card-table overflow-x-auto">
        <table class="kt-table">
          <thead>
            <tr>
              <th>{{ 'common.person' | t }}</th>
              <th>{{ 'people.roles' | t }}</th>
              <th>{{ 'people.gppLicense' | t }}</th>
              <th>{{ 'people.walks30' | t }}</th>
              <th>{{ 'common.status' | t }}</th>
            </tr>
          </thead>
          <tbody>
            @for (p of rows(); track p.id) {
              <tr>
                <td>
                  <a
                    [routerLink]="['/personas', p.id]"
                    class="flex items-center gap-2.5 hover:text-primary"
                    ><cnp-avatar
                      [src]="p.photoUrl"
                      [alt]="p.displayName"
                      [size]="36"
                      kind="person"
                    /><span
                      ><b>{{ p.displayName }}</b
                      ><span class="block text-xs text-muted-foreground"
                        >&#64;{{ p.username }}</span
                      ></span
                    ></a
                  >
                </td>
                <td>
                  <div class="flex flex-wrap gap-1">
                    @for (r of p.roles; track r) {
                      <span class="kt-badge kt-badge-sm kt-badge-outline">{{ role(r) }}</span>
                    }
                  </div>
                </td>
                <td>
                  @if (p.hasValidGppLicense) {
                    <span class="kt-badge kt-badge-sm kt-badge-success"
                      ><i class="ki-filled ki-check"></i>{{ 'common.valid' | t }}</span
                    >
                  } @else {
                    <span class="text-xs text-muted-foreground">—</span>
                  }
                </td>
                <td>{{ p.walksLast30d }}</td>
                <td>
                  @if (p.onWalk) {
                    <span class="kt-badge kt-badge-sm kt-badge-success"
                      ><i class="ki-filled ki-route"></i>{{ 'sceneState.ON_WALK' | t }}</span
                    >
                  } @else if (p.status !== 'ACTIVE') {
                    <span class="kt-badge kt-badge-sm kt-badge-secondary">{{
                      'people.disabled' | t
                    }}</span>
                  } @else {
                    <span class="text-xs text-muted-foreground">{{ 'people.available' | t }}</span>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5"><cnp-empty [title]="'people.empty' | t" /></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
    <cnp-modal [open]="inviteOpen()" [title]="'people.inviteTitle' | t" (closed)="closeInvite()">
      @if (inviteToken()) {
        <div class="kt-alert kt-alert-success mb-3">
          <i class="ki-filled ki-check-circle"></i>{{ 'people.inviteCreated' | t }}
        </div>
        <input
          class="kt-input font-mono text-xs"
          readonly
          [value]="inviteLink()"
          (focus)="selectAll($event)"
          [attr.aria-label]="'people.inviteLink' | t"
        />
        <p class="mt-2 text-xs text-muted-foreground">{{ 'people.noEmail' | t }}</p>
      } @else {
        <div class="flex flex-col gap-3">
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'common.role' | t }}
            <select class="kt-select" [(ngModel)]="invite.role" name="r">
              @for (r of roles; track r) {
                <option [value]="r">{{ role(r) }}</option>
              }
            </select></label
          >
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'people.emailOptional' | t
            }}<input type="email" class="kt-input" [(ngModel)]="invite.email" name="e"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'people.proposedUsername' | t
            }}<input class="kt-input" [(ngModel)]="invite.proposedUsername" name="u"
          /></label>
        </div>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="closeInvite()">
          {{ 'common.close' | t }}
        </button>
        @if (!inviteToken()) {
          <button type="button" class="kt-btn kt-btn-primary" (click)="sendInvite()">
            {{ 'people.createInvite' | t }}
          </button>
        }
      </div>
    </cnp-modal>
  `,
})
export class PeopleListComponent {
  private readonly api = inject(Api);
  private readonly i18n = inject(I18n);
  readonly session = inject(Session);
  readonly people = signal<UserListItemDto[]>([]);
  readonly search = signal('');
  readonly inviteOpen = signal(false);
  readonly inviteToken = signal<string | null>(null);
  readonly roles: Role[] = ['VOLUNTEER', 'WALKER_CMS', 'ETHOLOGY', 'VET', 'COORDINATOR'];
  invite = { role: 'VOLUNTEER' as Role, email: '', proposedUsername: '' };
  readonly rows = computed(() => {
    const q = this.search().trim().toLocaleLowerCase('es');
    return this.people().filter(
      (p) => !q || `${p.displayName} ${p.username}`.toLocaleLowerCase('es').includes(q),
    );
  });
  readonly inviteLink = computed(
    () => `${location.origin}/auth/invitacion?token=${this.inviteToken()}`,
  );

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      if (c)
        void this.api.get<UserListItemDto[]>(`/centers/${c}/users`).then((p) => this.people.set(p));
    });
  }

  role(r: string): string {
    return this.i18n.tOr(`role.${r}`, r);
  }

  async sendInvite(): Promise<void> {
    try {
      const res = await this.api.post<{ token: string }>('/users/invitations', {
        centerId: this.session.centerId(),
        role: this.invite.role,
        ...(this.invite.email ? { email: this.invite.email } : {}),
        ...(this.invite.proposedUsername ? { proposedUsername: this.invite.proposedUsername } : {}),
      });
      this.inviteToken.set(res.token);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }

  selectAll(ev: FocusEvent): void {
    (ev.target as HTMLInputElement).select();
  }

  closeInvite(): void {
    this.inviteOpen.set(false);
    this.inviteToken.set(null);
    this.invite = { role: 'VOLUNTEER', email: '', proposedUsername: '' };
  }
}
