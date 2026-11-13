import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { LocaleSwitchComponent } from '../../core/i18n/locale-switch.component';
import { Session } from '../../core/session.service';
import { LoginShowcaseComponent } from './login-showcase.component';

@Component({
  selector: 'cnp-login',
  imports: [ReactiveFormsModule, RouterLink, TPipe, LocaleSwitchComponent, LoginShowcaseComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex grow min-h-full' },
  template: `
    <div class="flex flex-1 flex-col justify-center px-6 py-10 lg:px-16">
      <div class="mx-auto w-full max-w-[380px]">
        <div class="mb-8 flex items-start gap-2">
          <img
            src="brand/kanimasave-logo-dark.png"
            alt="KanimaSave"
            class="h-28 w-auto dark:hidden"
          />
          <img
            src="brand/kanimasave-logo-light.png"
            alt="KanimaSave"
            class="hidden h-28 w-auto dark:block"
          />
          <cnp-locale-switch class="ms-auto" />
        </div>
        <h1 class="text-2xl font-semibold mb-1">{{ 'login.title' | t }}</h1>
        <p class="text-sm text-muted-foreground mb-6">
          {{ 'login.intro' | t }}
        </p>
        <form
          [formGroup]="form"
          (ngSubmit)="submit()"
          class="flex flex-col gap-4"
          autocomplete="off"
          novalidate
        >
          <div class="flex flex-col gap-1.5">
            <label class="kt-label" for="username">{{ 'login.username' | t }}</label>
            <input
              id="username"
              class="kt-input"
              formControlName="username"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <label class="kt-label" for="password">{{ 'login.password' | t }}</label>
            <input
              id="password"
              type="password"
              class="kt-input"
              formControlName="password"
              autocomplete="current-password"
            />
          </div>
          @if (error()) {
            <div class="kt-alert kt-alert-destructive" role="alert">
              <i class="ki-filled ki-information-2"></i>{{ error() }}
            </div>
          }
          <button
            type="submit"
            class="kt-btn kt-btn-primary justify-center"
            [disabled]="busy() || form.invalid"
          >
            @if (busy()) {
              <span
                class="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
              ></span>
            }
            {{ 'login.submit' | t }}
          </button>
        </form>
        <div class="mt-6 flex flex-col gap-1 text-sm">
          <a routerLink="/auth/registro" class="kt-link">{{ 'login.requestSignup' | t }}</a>
          <a routerLink="/auth/invitacion" class="kt-link">{{ 'login.haveInvitation' | t }}</a>
        </div>
      </div>
    </div>
    <cnp-login-showcase />
  `,
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.nonNullable.group({
    username: ['', [Validators.required, Validators.maxLength(120)]],
    password: ['', [Validators.required, Validators.maxLength(200)]],
  });

  async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const { username, password } = this.form.getRawValue();
      await this.session.login(username, password);
      this.form.reset();
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(e instanceof ApiError ? this.i18n.error(e) : this.i18n.t('login.failed'));
      this.form.controls.password.reset();
    } finally {
      this.busy.set(false);
    }
  }
}
