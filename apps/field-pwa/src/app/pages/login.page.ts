import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { LoginRosterDto, LoginRosterUserDto, MeDto } from '@kanimasave/shared';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonNote,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonText,
} from '@ionic/angular';
import { ApiError, api } from '../core/api';
import { FieldStore } from '../core/field-store.service';
import { Network } from '../core/network.service';
import { I18n, TPipe } from '../core/i18n/i18n.service';
import { LocaleSwitchComponent } from '../core/i18n/locale-switch.component';
import { Session } from '../core/session.service';

/**
 * Inicio de quiosco: usuario y contraseña de CADA persona; centro autorizado; estado de conexión.
 * Si el centro lo activa (`loginUserPicker`), la tablet registrada muestra los avatares del personal
 * y solo se escribe la contraseña.
 */
@Component({
  selector: 'cnp-login',
  imports: [
    FormsModule,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    IonButton,
    IonIcon,
    IonNote,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    IonText,
    LocaleSwitchComponent,
    TPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-content class="ion-padding login">
      <div class="box" [class.wide]="wide()">
        <div class="top">
          <div class="brand">
            <img src="brand/kanimasave-logo-light.png" alt="KanimaSave" class="logo" />
          </div>
          <div class="status">
            <cnp-locale-switch />
            <p class="net" [class.off]="!network.online()">
              <ion-icon [name]="network.online() ? 'wifi-outline' : 'cloud-offline-outline'" />
              {{ (network.online() ? 'login.online' : 'login.offline') | t }}
            </p>
            @if (deviceUnknown()) {
              <ion-note color="warning">{{ 'login.deviceUnknown' | t }}</ion-note>
            } @else if (session.device(); as d) {
              <ion-note>{{ 'login.deviceRegistered' | t: { label: d.label } }}</ion-note>
            } @else {
              <ion-note color="warning">{{ 'login.deviceNotRegistered' | t }}</ion-note>
            }
          </div>
        </div>

        @if (step() === 'credentials' && usePicker() && !picked()) {
          <h2 class="who">{{ 'login.pickUser' | t }}</h2>
          <div class="roster" role="list">
            @for (u of roster(); track u.username) {
              <button
                type="button"
                class="person"
                role="listitem"
                (click)="pick(u)"
                [attr.aria-label]="'login.pickUserAs' | t: { name: u.displayName }"
              >
                <span class="avatar">
                  @if (u.photoUrl) {
                    <img [src]="u.photoUrl" alt="" (error)="u.photoUrl = null" />
                  } @else {
                    {{ initials(u.displayName) }}
                  }
                </span>
                <span class="name">{{ u.displayName }}</span>
              </button>
            }
          </div>
          <ion-button fill="clear" (click)="manual.set(true)">{{
            'login.otherUser' | t
          }}</ion-button>
          <p class="hint">{{ 'login.hint' | t }}</p>
        } @else if (step() === 'credentials') {
          @if (picked(); as p) {
            <div class="picked">
              <ion-button class="back" fill="outline" (click)="unpick()">
                <ion-icon slot="start" name="arrow-back-outline" />{{ 'login.back' | t }}
              </ion-button>
              <span class="avatar big">
                @if (p.photoUrl) {
                  <img [src]="p.photoUrl" alt="" (error)="p.photoUrl = null" />
                } @else {
                  {{ initials(p.displayName) }}
                }
              </span>
              <span class="name">{{ p.displayName }}</span>
            </div>
          }
          <form (ngSubmit)="login()" autocomplete="off">
            <ion-list lines="full" class="form">
              @if (!picked()) {
                <ion-item
                  ><ion-input
                    [label]="'login.username' | t"
                    labelPlacement="stacked"
                    name="u"
                    [(ngModel)]="username"
                    autocomplete="off"
                    autocapitalize="off"
                    [spellcheck]="false"
                    required
                /></ion-item>
              }
              <ion-item
                ><ion-input
                  #pw
                  [label]="'login.password' | t"
                  labelPlacement="stacked"
                  type="password"
                  name="p"
                  [(ngModel)]="password"
                  autocomplete="off"
                  required
              /></ion-item>
            </ion-list>
            @if (error()) {
              <ion-text color="danger"
                ><p role="alert">{{ error() }}</p></ion-text
              >
            }
            <ion-button
              expand="block"
              size="large"
              type="submit"
              [disabled]="busy() || !username || !password"
            >
              @if (busy()) {
                <ion-spinner name="dots" />
              } @else {
                {{ 'login.submit' | t }}
              }
            </ion-button>
          </form>
          @if (roster().length && !picked()) {
            <ion-button fill="clear" (click)="manual.set(false)">{{
              'login.showUsers' | t
            }}</ion-button>
          }
          <p class="hint">{{ 'login.hint' | t }}</p>
        }
        @if (step() === 'center') {
          <ion-list lines="full" class="form">
            <ion-item>
              <ion-select
                [label]="'login.center' | t"
                labelPlacement="stacked"
                interface="action-sheet"
                [(ngModel)]="centerId"
                name="c"
              >
                @for (m of me()?.memberships ?? []; track m.centerId) {
                  <ion-select-option [value]="m.centerId">{{ m.centerName }}</ion-select-option>
                }
              </ion-select>
            </ion-item>
          </ion-list>
          <ion-button
            expand="block"
            size="large"
            (click)="pickCenter()"
            [disabled]="!centerId || busy()"
            >{{ 'login.continue' | t }}</ion-button
          >
        }
        @if (step() === 'enroll') {
          <h2>{{ 'login.enrollTitle' | t }}</h2>
          <p class="hint">{{ 'login.enrollHint' | t }}</p>
          <ion-list lines="full" class="form"
            ><ion-item
              ><ion-input
                [label]="'login.deviceName' | t"
                labelPlacement="stacked"
                [(ngModel)]="deviceLabel"
                name="dl" /></ion-item
          ></ion-list>
          @if (error()) {
            <ion-text color="danger"
              ><p role="alert">{{ error() }}</p></ion-text
            >
          }
          <ion-button
            expand="block"
            size="large"
            (click)="enroll()"
            [disabled]="busy() || deviceLabel.length < 2"
            >{{ 'login.enroll' | t }}</ion-button
          >
        }
        @if (step() === 'blocked') {
          <ion-text color="warning"
            ><p role="alert">{{ 'login.blocked' | t }}</p></ion-text
          >
          <ion-button expand="block" fill="outline" (click)="session.logout()">{{
            'login.back' | t
          }}</ion-button>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .login {
      --background: radial-gradient(ellipse at 50% 0%, #1d1c5c, #070822 70%);
    }
    .box {
      max-width: 440px;
      margin: 6vh auto 0;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .top,
    .status {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    /* Modo tablet con selector de avatares: la rejilla ocupa todo el ancho de la pantalla. */
    .box.wide {
      max-width: none;
      margin: 4vh 0 0;
    }
    /* Cabecera, paso de contraseña y textos sueltos siguen centrados con un ancho cómodo. */
    .box.wide > .top,
    .box.wide > form,
    .box.wide > .picked,
    .box.wide > ion-button,
    .box.wide > .hint {
      width: 100%;
      max-width: 440px;
      align-self: center;
    }
    .box.wide > .hint {
      text-align: center;
    }
    .brand {
      display: flex;
      justify-content: center;
    }
    .brand .logo {
      display: block;
      width: min(240px, 70%);
      height: auto;
      margin: 0 auto 6px;
    }
    .net {
      display: flex;
      align-items: center;
      gap: 6px;
      color: #4ade80;
      margin: 0;
    }
    .net.off {
      color: #fbbf24;
    }
    .form {
      border-radius: 14px;
      overflow: hidden;
      margin-bottom: 12px;
    }
    .hint {
      color: #a0a2cb;
      font-size: 14px;
    }
    .who {
      color: #fff;
      margin: 8px 0 0;
      font-size: 26px;
      text-align: center;
    }
    /* Fichas de ancho fijo centradas: con pocas personas no quedan pegadas a la izquierda. */
    .roster {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 14px;
      padding: 2px;
    }
    .person {
      width: min(170px, calc(50% - 7px));
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 18px 8px;
      min-height: 160px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.06);
      color: #fff;
      font: inherit;
      cursor: pointer;
    }
    .person:active,
    .person:focus-visible {
      background: rgba(255, 255, 255, 0.14);
      outline: 2px solid #f97316;
      outline-offset: 1px;
    }
    .avatar {
      display: grid;
      place-items: center;
      width: 96px;
      height: 96px;
      border-radius: 50%;
      overflow: hidden;
      flex: none;
      background: #2b2a7a;
      color: #fff;
      font-weight: 700;
      font-size: 32px;
    }
    .avatar.big {
      width: 120px;
      height: 120px;
      font-size: 40px;
    }
    .avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .name {
      font-size: 16px;
      font-weight: 500;
      line-height: 1.2;
      text-align: center;
      overflow-wrap: anywhere;
    }
    .picked {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      color: #fff;
    }
    .picked .back {
      align-self: flex-start;
      --color: #fff;
      --border-color: rgba(255, 255, 255, 0.4);
    }
    .picked .name {
      font-size: 18px;
      font-weight: 600;
    }
  `,
})
export class LoginPage {
  readonly session = inject(Session);
  readonly network = inject(Network);
  private readonly store = inject(FieldStore);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  readonly step = signal<'credentials' | 'center' | 'enroll' | 'blocked'>('credentials');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly me = signal<MeDto | null>(null);
  /** Personal del centro para el selector de avatares (vacío si el centro no lo tiene activado). */
  readonly roster = signal<LoginRosterUserDto[]>([]);
  /** La persona ha preferido escribir su usuario («Otro usuario»). */
  readonly manual = signal(false);
  readonly picked = signal<LoginRosterUserDto | null>(null);
  readonly usePicker = computed(() => this.roster().length > 0 && !this.manual());
  /** Con el selector activo, la pantalla ocupa todo el ancho de la tablet. */
  readonly wide = computed(() => this.usePicker() && this.step() === 'credentials');
  /** El registro local de la tablet ya no existe en el servidor: hay que volver a registrarla. */
  readonly deviceUnknown = signal(false);
  private readonly pwInput = viewChild<IonInput>('pw');
  username = '';
  password = '';
  centerId = '';
  deviceLabel = this.i18n.t('login.defaultDevice');

  constructor() {
    // Al recuperar la conexión (o registrar la tablet) se vuelve a pedir la lista.
    effect(() => {
      if (this.network.online() && this.session.device()) void this.loadRoster();
    });
  }

  /** Ionic reutiliza la página al volver tras cerrar sesión: lista y fotos firmadas frescas. */
  ionViewWillEnter(): void {
    this.manual.set(false);
    this.unpick();
    void this.loadRoster();
  }

  private async loadRoster(): Promise<void> {
    const device = this.session.device();
    if (!device || !this.network.online()) return;
    try {
      const r = await api<LoginRosterDto>(`/public/devices/${device.deviceId}/login-roster`);
      this.roster.set(r.enabled ? r.users : []);
      this.deviceUnknown.set(false);
    } catch (e) {
      this.roster.set([]); // sin lista: se escribe el usuario como siempre
      // 404: el servidor no conoce (o ha revocado) esta tablet, p. ej. tras reiniciar los datos.
      if (e instanceof ApiError && e.status === 404) this.deviceUnknown.set(true);
    }
    const p = this.picked();
    if (p && !this.roster().some((u) => u.username === p.username)) this.unpick();
  }

  pick(u: LoginRosterUserDto): void {
    this.picked.set(u);
    this.username = u.username;
    this.password = '';
    this.error.set(null);
    setTimeout(() => void this.pwInput()?.setFocus(), 150);
  }

  unpick(): void {
    this.picked.set(null);
    this.username = '';
    this.password = '';
    this.error.set(null);
  }

  initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('');
  }

  async login(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const me = await this.session.login(this.username.trim(), this.password);
      this.password = '';
      this.me.set(me);
      const device = this.session.device();
      if (device && me.memberships.some((m) => m.centerId === device.centerId)) {
        this.centerId = device.centerId;
        await this.pickCenter();
      } else if (me.memberships.length === 1) {
        this.centerId = me.memberships[0]!.centerId;
        await this.pickCenter();
      } else this.step.set('center');
    } catch (e) {
      this.password = '';
      this.error.set(
        (e as { code?: string }).code ? this.i18n.error(e) : this.i18n.t('login.failed'),
      );
    } finally {
      this.busy.set(false);
    }
  }

  async pickCenter(): Promise<void> {
    const me = this.me();
    if (!me) return;
    const device = this.session.device();
    const membership = me.memberships.find((m) => m.centerId === this.centerId)!;
    if (!device || device.centerId !== this.centerId || this.deviceUnknown()) {
      if (membership.permissions.includes('center.settings')) {
        await this.session.selectCenter(me, this.centerId, new Date().toISOString());
        this.step.set('enroll');
      } else this.step.set('blocked');
      return;
    }
    await this.finish(me);
  }

  async enroll(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.session.enrollDevice(this.centerId, this.deviceLabel.trim());
      await this.finish(this.me()!);
    } catch (e) {
      this.error.set(this.i18n.error(e));
    } finally {
      this.busy.set(false);
    }
  }

  private async finish(me: MeDto): Promise<void> {
    this.busy.set(true);
    try {
      await this.session.selectCenter(me, this.centerId, new Date().toISOString());
      await this.store.downloadCatalog(); // fija también la validez offline (instantánea)
      this.step.set('credentials');
      this.unpick();
      await this.router.navigateByUrl('/tabs/lista');
    } catch (e) {
      this.error.set(this.i18n.error(e));
    } finally {
      this.busy.set(false);
    }
  }
}
