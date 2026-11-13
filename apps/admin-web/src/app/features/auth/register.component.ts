import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { LocaleSwitchComponent } from '../../core/i18n/locale-switch.component';

/** Autorregistro (queda PENDIENTE) o aceptación de invitación de un solo uso. */
@Component({
  selector: 'cnp-register',
  imports: [ReactiveFormsModule, RouterLink, TPipe, LocaleSwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex grow items-center justify-center p-6' },
  template: `
    <div class="kt-card w-full max-w-lg">
      <div class="kt-card-header">
        <h1 class="kt-card-title">
          {{ (invitation() ? 'register.titleInvitation' : 'register.titleRequest') | t }}
        </h1>
        <cnp-locale-switch />
      </div>
      <div class="kt-card-content">
        @if (done()) {
          <div class="kt-alert kt-alert-success" role="status">
            <i class="ki-filled ki-check-circle"></i>
            {{ (invitation() ? 'register.doneInvitation' : 'register.doneRequest') | t }}
          </div>
          <a routerLink="/auth/login" class="kt-btn kt-btn-primary mt-4">{{
            'register.goLogin' | t
          }}</a>
        } @else {
          <form [formGroup]="form" (ngSubmit)="submit()" class="grid grid-cols-2 gap-4" novalidate>
            @if (invitation()) {
              <div class="col-span-2 flex flex-col gap-1.5">
                <label class="kt-label" for="token">{{ 'register.token' | t }}</label
                ><input id="token" class="kt-input" formControlName="token" />
              </div>
            } @else {
              <div class="col-span-2 flex flex-col gap-1.5">
                <label class="kt-label" for="center">{{ 'register.center' | t }}</label>
                <select id="center" class="kt-select" formControlName="centerSlug">
                  @for (c of centers(); track c.slug) {
                    <option [value]="c.slug">{{ c.name }}</option>
                  }
                </select>
              </div>
            }
            <div class="flex flex-col gap-1.5">
              <label class="kt-label" for="fn">{{ 'register.firstName' | t }}</label
              ><input id="fn" class="kt-input" formControlName="firstName" />
            </div>
            <div class="flex flex-col gap-1.5">
              <label class="kt-label" for="ln">{{ 'register.lastName' | t }}</label
              ><input id="ln" class="kt-input" formControlName="lastName" />
            </div>
            <div class="col-span-2 flex flex-col gap-1.5">
              <label class="kt-label" for="em">{{ 'register.email' | t }}</label
              ><input id="em" type="email" class="kt-input" formControlName="email" />
            </div>
            <div class="flex flex-col gap-1.5">
              <label class="kt-label" for="un">{{ 'register.username' | t }}</label
              ><input id="un" class="kt-input" formControlName="username" autocapitalize="none" />
            </div>
            <div class="flex flex-col gap-1.5">
              <label class="kt-label" for="pw">{{ 'register.password' | t }}</label
              ><input
                id="pw"
                type="password"
                class="kt-input"
                formControlName="password"
                autocomplete="new-password"
              />
            </div>
            <p class="col-span-2 text-xs text-muted-foreground">
              {{ 'register.passwordHint' | t }}
            </p>
            @if (error()) {
              <div class="col-span-2 kt-alert kt-alert-destructive" role="alert">{{ error() }}</div>
            }
            <div class="col-span-2 flex justify-between">
              <a routerLink="/auth/login" class="kt-btn kt-btn-ghost">{{ 'common.back' | t }}</a>
              <button
                class="kt-btn kt-btn-primary"
                type="submit"
                [disabled]="busy() || form.invalid"
              >
                {{ 'common.send' | t }}
              </button>
            </div>
          </form>
        }
      </div>
    </div>
  `,
})
export class RegisterComponent implements OnInit {
  readonly invitation = input(false);
  private readonly api = inject(Api);
  private readonly fb = inject(FormBuilder);
  private readonly i18n = inject(I18n);
  readonly centers = signal<{ name: string; slug: string }[]>([]);
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.nonNullable.group({
    token: [''],
    centerSlug: [''],
    firstName: ['', [Validators.required, Validators.maxLength(80)]],
    lastName: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.email]],
    username: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9._-]{3,40}$/)]],
    password: ['', [Validators.required, Validators.minLength(10)]],
  });

  ngOnInit(): void {
    void this.init();
  }

  private async init(): Promise<void> {
    const t = new URLSearchParams(location.search).get('token');
    if (t) this.form.patchValue({ token: t });
    if (!this.invitation()) {
      const list = await this.api
        .get<{ name: string; slug: string }[]>('/public/centers')
        .catch(() => []);
      this.centers.set(list);
      if (list[0]) this.form.patchValue({ centerSlug: list[0].slug });
    }
  }

  async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    const v = this.form.getRawValue();
    try {
      const base = {
        username: v.username,
        password: v.password,
        firstName: v.firstName,
        lastName: v.lastName,
        ...(v.email ? { email: v.email } : {}),
      };
      if (this.invitation())
        await this.api.post('/auth/invitations/accept', { ...base, token: v.token });
      else await this.api.post('/auth/register/request', { ...base, centerSlug: v.centerSlug });
      this.done.set(true);
    } catch (e) {
      this.error.set(e instanceof ApiError ? this.i18n.error(e) : this.i18n.t('common.sendFailed'));
    } finally {
      this.busy.set(false);
    }
  }
}
