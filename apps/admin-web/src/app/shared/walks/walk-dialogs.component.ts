import {
  ChangeDetectionStrategy,
  Component,
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type {
  PolicyDecision,
  Relieved,
  Severity,
  StartWalkResponse,
  WalkGroupDto,
} from '@kanimasave/shared';
import { Api, type ApiError, uuid } from '../../core/api.service';
import { CenterStore } from '../../core/center-store.service';
import { I18n, TPipe, type TKey } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { fmtTime, minutesSince } from '../format';
import { AvatarComponent, ModalComponent } from '../ui/ui';

export interface DogRef {
  id: string;
  name: string;
  boxCode: string | null;
  photoUrl?: string | null;
  isGpp?: boolean;
}

interface PendingVet {
  id: string;
  dogId: string;
  dogName: string;
  requestedAt: string;
  note: string | null;
}

/** Orquesta los flujos de paseo desde cualquier pantalla (una sola instancia de diálogos en el shell). */
@Injectable({ providedIn: 'root' })
export class WalkDialogs {
  readonly start = signal<DogRef[] | null>(null);
  readonly complete = signal<WalkGroupDto | null>(null);
  readonly correct = signal<WalkGroupDto | null>(null);
  readonly incident = signal<{ walk?: WalkGroupDto; dog?: DogRef } | null>(null);
  readonly changed = signal(0);

  openStart(dogs: DogRef[]): void {
    this.start.set(dogs);
  }
  openComplete(w: WalkGroupDto): void {
    this.complete.set(w);
  }
  openCorrect(w: WalkGroupDto): void {
    this.correct.set(w);
  }
  openIncident(ctx: { walk?: WalkGroupDto; dog?: DogRef }): void {
    this.incident.set(ctx);
  }
}

@Component({
  selector: 'cnp-walk-dialogs',
  imports: [ModalComponent, AvatarComponent, FormsModule, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- INICIAR -->
    <cnp-modal [open]="!!dialogs.start()" [title]="'walk.start' | t" (closed)="closeStart()">
      @if (dialogs.start(); as dogs) {
        <div class="flex flex-col gap-3">
          @for (d of dogs; track d.id) {
            <div class="cnp-list-item">
              <cnp-avatar [src]="d.photoUrl" [alt]="d.name" [size]="44" />
              <div class="min-w-0">
                <div class="font-semibold">
                  {{ d.boxCode ?? ('common.noBox' | t) }} · {{ d.name }}
                </div>
                @if (d.isGpp) {
                  <span class="kt-badge kt-badge-sm kt-badge-warning"
                    ><i class="ki-filled ki-shield-cross"></i>{{ 'common.gpp' | t }}</span
                  >
                }
              </div>
              <div class="ms-auto text-end text-xs">
                @if (decision(d.id); as dec) {
                  @if (!dec.allowed) {
                    <span class="kt-badge kt-badge-sm kt-badge-destructive"
                      ><i class="ki-filled ki-lock"></i>{{ 'walk.blocked' | t }}</span
                    >
                  } @else if (dec.requiresConfirmation) {
                    <span class="kt-badge kt-badge-sm kt-badge-warning"
                      ><i class="ki-filled ki-information-2"></i>{{ 'walk.warning' | t }}</span
                    >
                  } @else {
                    <span class="kt-badge kt-badge-sm kt-badge-success"
                      ><i class="ki-filled ki-check"></i>{{ 'walk.authorized' | t }}</span
                    >
                  }
                }
              </div>
            </div>
          }
          @if (openWalkNames(); as names) {
            <div class="kt-alert kt-alert-warning" role="alert" data-testid="open-walk-warning">
              <i class="ki-filled ki-information-2"></i>{{ 'walk.openWalkWarning' | t: { names } }}
            </div>
          }
          @if (evaluating()) {
            <p class="text-sm text-muted-foreground">{{ 'walk.checking' | t }}</p>
          }
          @for (r of reasons(); track $index) {
            <div
              class="kt-alert"
              [class]="r.level === 'block' ? 'kt-alert-destructive' : 'kt-alert-warning'"
              role="alert"
            >
              <i
                class="ki-filled"
                [class]="r.level === 'block' ? 'ki-lock' : 'ki-information-2'"
              ></i
              >{{ i18n.policy(r) }}
            </div>
          }
          @if (needsConfirm() && !blocked()) {
            <label class="kt-label flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                class="kt-checkbox"
                [(ngModel)]="confirmWarnings"
                name="confirm"
              />
              {{ 'walk.confirmWarnings' | t }}
            </label>
          }
          @if (startError()) {
            <div class="kt-alert kt-alert-destructive" role="alert">{{ startError() }}</div>
          }
        </div>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="closeStart()">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          data-testid="confirm-start"
          [disabled]="busy() || evaluating() || blocked() || (needsConfirm() && !confirmWarnings)"
          (click)="doStart()"
        >
          <i class="ki-filled ki-route"></i>
          {{ (openWalkNames() ? 'walk.startAnyway' : 'walk.start') | t }}
        </button>
      </div>
    </cnp-modal>

    <!-- FINALIZAR -->
    <cnp-modal [open]="!!dialogs.complete()" [title]="'walk.finish' | t" (closed)="closeComplete()">
      @if (dialogs.complete(); as w) {
        <p class="mb-3 text-sm text-muted-foreground">
          {{
            'walk.startInfo'
              | t
                : {
                    time: time(w.startedAt),
                    mins: minutes(w.startedAt),
                    walker: w.walker.displayName,
                  }
          }}
        </p>
        @if (durationWarning(w); as warn) {
          <div class="kt-alert kt-alert-warning mb-3" role="status">
            <i class="ki-filled ki-time"></i>{{ warn.key | t: { mins: warn.mins } }}
          </div>
        }
        <div class="flex flex-col gap-3">
          @for (d of w.dogs; track d.dogId) {
            <fieldset class="rounded-lg border border-border p-3">
              <legend class="px-1 text-sm font-semibold">
                {{ d.boxCode ?? '—' }} · {{ d.name }}
              </legend>
              <div
                class="mb-2 flex flex-wrap gap-2"
                role="radiogroup"
                [attr.aria-label]="'walk.relievedQ' | t: { name: d.name }"
              >
                @for (opt of relievedOptions; track opt.value) {
                  <button
                    type="button"
                    class="cnp-pill"
                    [attr.aria-pressed]="results()[d.dogId]?.relieved === opt.value"
                    (click)="setRelieved(d.dogId, opt.value)"
                  >
                    <i class="ki-filled" [class]="opt.icon"></i>{{ 'relieved.' + opt.value | t }}
                  </button>
                }
              </div>
              <textarea
                class="kt-textarea"
                rows="2"
                maxlength="1000"
                [placeholder]="'walk.notePlaceholder' | t"
                [ngModel]="results()[d.dogId]?.notes ?? ''"
                (ngModelChange)="setNotes(d.dogId, $event)"
                [name]="'n' + d.dogId"
              ></textarea>
            </fieldset>
          }
        </div>
        @if (pendingVet().length) {
          <div class="kt-alert kt-alert-warning mt-3" role="alert">
            <i class="ki-filled ki-pulse"></i>
            <div>
              <strong>{{ 'walk.vetPending' | t }}</strong>
              @for (v of pendingVet(); track v.id) {
                <div>{{ 'walk.vetGo' | t: { name: v.dogName } }} {{ v.note ?? '' }}</div>
              }
              <div class="text-xs opacity-80">{{ 'walk.vetNotDone' | t }}</div>
            </div>
          </div>
        }
        @if (completeError()) {
          <div class="kt-alert kt-alert-destructive mt-3" role="alert">{{ completeError() }}</div>
        }
      }
      <div footer class="flex w-full justify-between gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="openIncidentFromComplete()">
          <i class="ki-filled ki-information-2"></i>{{ 'walk.incident' | t }}
        </button>
        <div class="flex gap-2">
          <button type="button" class="kt-btn kt-btn-outline" (click)="closeComplete()">
            {{ (completed() ? 'common.close' : 'common.cancel') | t }}
          </button>
          @if (!completed()) {
            <button
              type="button"
              class="kt-btn kt-btn-primary"
              [disabled]="busy()"
              (click)="doComplete()"
              data-testid="confirm-complete"
            >
              <i class="ki-filled ki-check"></i>{{ 'common.finish' | t }}
            </button>
          }
        </div>
      </div>
    </cnp-modal>

    <!-- CORREGIR -->
    <cnp-modal
      [open]="!!dialogs.correct()"
      [title]="'walk.correctTitle' | t"
      (closed)="dialogs.correct.set(null)"
    >
      @if (dialogs.correct(); as w) {
        <div class="grid grid-cols-2 gap-3">
          <p class="col-span-2 text-sm text-muted-foreground">
            {{ 'walk.correctIntro' | t }} {{ w.walker.displayName }} · {{ dogNames(w) }}
          </p>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'walk.startTime' | t }}
            <input type="datetime-local" class="kt-input" [(ngModel)]="corr.startedAt" name="cs"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'walk.endTime' | t }}
            <input type="datetime-local" class="kt-input" [(ngModel)]="corr.endedAt" name="ce"
          /></label>
          <label class="col-span-2 flex flex-col gap-1 text-sm"
            >{{ 'walk.result' | t }}
            <select class="kt-select" [(ngModel)]="corr.status" name="cst">
              <option value="COMPLETED">{{ 'walkStatus.COMPLETED' | t }}</option>
              <option value="CANCELLED">{{ 'walk.cancelledNoCount' | t }}</option>
            </select>
          </label>
          <label class="col-span-2 flex flex-col gap-1 text-sm"
            >{{ 'walk.reasonRequired' | t
            }}<textarea
              class="kt-textarea"
              rows="2"
              [(ngModel)]="corr.reason"
              name="cr"
              maxlength="500"
            ></textarea>
          </label>
          @if (correctError()) {
            <div class="col-span-2 kt-alert kt-alert-destructive">{{ correctError() }}</div>
          }
        </div>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="dialogs.correct.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="busy() || corr.reason.trim().length < 5"
          (click)="doCorrect()"
        >
          {{ 'walk.saveCorrection' | t }}
        </button>
      </div>
    </cnp-modal>

    <!-- INCIDENCIA -->
    <cnp-modal
      [open]="!!dialogs.incident()"
      [title]="'walk.incidentTitle' | t"
      (closed)="dialogs.incident.set(null)"
    >
      @if (dialogs.incident(); as ctx) {
        <div class="grid grid-cols-2 gap-3">
          @if (ctx.walk) {
            <label class="col-span-2 flex flex-col gap-1 text-sm"
              >{{ 'common.dog' | t }}
              <select class="kt-select" [(ngModel)]="inc.dogId" name="id">
                <option value="">{{ 'walk.generalOuting' | t }}</option>
                @for (d of ctx.walk.dogs; track d.dogId) {
                  <option [value]="d.dogId">{{ d.name }}</option>
                }
              </select>
            </label>
          } @else if (ctx.dog) {
            <p class="col-span-2 text-sm">{{ ctx.dog.boxCode }} · {{ ctx.dog.name }}</p>
          }
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'common.type' | t }}
            <select class="kt-select" [(ngModel)]="inc.type" name="it">
              @for (t of incidentTypes; track t) {
                <option [value]="t">{{ 'incidentType.' + t | t }}</option>
              }
            </select>
          </label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'common.severity' | t }}
            <select class="kt-select" [(ngModel)]="inc.severity" name="isv">
              <option value="LOW">{{ 'severity.LOW' | t }}</option>
              <option value="MEDIUM">{{ 'severity.MEDIUM' | t }}</option>
              <option value="HIGH">{{ 'severity.HIGH' | t }}</option>
              <option value="CRITICAL">{{ 'severity.CRITICAL' | t }}</option>
            </select>
          </label>
          <label class="col-span-2 flex flex-col gap-1 text-sm"
            >{{ 'walk.incidentDescription' | t
            }}<textarea
              class="kt-textarea"
              rows="3"
              maxlength="2000"
              [(ngModel)]="inc.description"
              name="idesc"
            ></textarea>
          </label>
        </div>
      }
      <div footer class="flex w-full justify-end gap-2">
        <button type="button" class="kt-btn kt-btn-outline" (click)="dialogs.incident.set(null)">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="button"
          class="kt-btn kt-btn-primary"
          [disabled]="busy() || inc.description.trim().length < 3"
          (click)="doIncident()"
        >
          {{ 'common.register' | t }}
        </button>
      </div>
    </cnp-modal>
  `,
})
export class WalkDialogsComponent {
  readonly dialogs = inject(WalkDialogs);
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly store = inject(CenterStore);
  readonly i18n = inject(I18n);

  readonly busy = signal(false);
  readonly evaluating = signal(false);
  readonly decisions = signal<PolicyDecision[]>([]);
  readonly startError = signal<string | null>(null);
  confirmWarnings = false;
  private startOpId = uuid();

  readonly results = signal<Record<string, { relieved: Relieved; notes: string }>>({});
  readonly pendingVet = signal<PendingVet[]>([]);
  readonly completed = signal(false);
  readonly completeError = signal<string | null>(null);
  private completeOpId = uuid();

  readonly correctError = signal<string | null>(null);
  corr = {
    startedAt: '',
    endedAt: '',
    status: 'COMPLETED' as 'COMPLETED' | 'CANCELLED',
    reason: '',
  };
  inc = { dogId: '', type: 'Conducta', severity: 'MEDIUM' as Severity, description: '' };
  readonly incidentTypes = [
    'Conducta',
    'Lesión o salud observada',
    'Fuga o escape',
    'Pelea',
    'Mordedura',
    'Material',
    'Instalaciones',
    'Otro',
  ];
  readonly relievedOptions: { value: Relieved; icon: string }[] = [
    { value: 'YES', icon: 'ki-check' },
    { value: 'NO', icon: 'ki-cross' },
    { value: 'UNKNOWN', icon: 'ki-question' },
  ];

  readonly reasons = computed(() => this.decisions().flatMap((d) => d.reasons));
  readonly blocked = computed(() => this.decisions().some((d) => !d.allowed));
  readonly needsConfirm = computed(() => this.decisions().some((d) => d.requiresConfirmation));
  /** Perros de los paseos que la persona con sesión tiene aún abiertos (aviso antes de iniciar otro). */
  readonly openWalkNames = computed(() => {
    const me = this.session.me()?.user.id;
    return this.store
      .activeWalks()
      .filter((w) => w.walker.id === me)
      .flatMap((w) => w.dogs.map((d) => d.name))
      .join(', ');
  });

  constructor() {
    // Evaluación previa de políticas al abrir el diálogo de inicio.
    effect(() => {
      const dogs = this.dialogs.start();
      if (!dogs) return;
      untracked(() => {
        this.startOpId = uuid(); // una clave de idempotencia por apertura (evita dobles inicios)
        void this.evaluate(dogs);
      });
    });
    effect(() => {
      const w = this.dialogs.complete();
      if (!w) return;
      untracked(() => {
        this.completeOpId = uuid();
        this.completed.set(false);
        this.pendingVet.set([]);
        this.results.set(
          Object.fromEntries(
            w.dogs.map((d) => [d.dogId, { relieved: 'UNKNOWN' as Relieved, notes: '' }]),
          ),
        );
      });
    });
    effect(() => {
      const c = this.dialogs.correct();
      if (!c) return;
      untracked(() => {
        this.corr = {
          startedAt: toLocalInput(c.startedAt),
          endedAt: toLocalInput(c.endedAt ?? new Date().toISOString()),
          status: 'COMPLETED',
          reason: '',
        };
      });
    });
  }

  decision(id: string): PolicyDecision | undefined {
    return this.decisions().find((d) => d.dogId === id);
  }

  private async evaluate(dogs: { id: string }[]): Promise<void> {
    const centerId = this.session.centerId();
    if (!centerId) return;
    this.evaluating.set(true);
    this.decisions.set([]);
    this.startError.set(null);
    this.confirmWarnings = false;
    try {
      this.decisions.set(
        await this.api.post<PolicyDecision[]>(`/centers/${centerId}/walks/evaluate`, {
          dogIds: dogs.map((d) => d.id),
        }),
      );
    } catch (e) {
      this.startError.set(this.i18n.error(e));
    } finally {
      this.evaluating.set(false);
    }
  }

  async doStart(): Promise<void> {
    const dogs = this.dialogs.start();
    const centerId = this.session.centerId();
    if (!dogs || !centerId) return;
    this.busy.set(true);
    this.startError.set(null);
    try {
      const res = await this.api.post<StartWalkResponse>(
        `/centers/${centerId}/walks`,
        {
          clientOperationId: this.startOpId,
          dogIds: dogs.map((d) => d.id),
          confirmWarnings: this.confirmWarnings,
          clientTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        { 'Idempotency-Key': this.startOpId },
      );
      toast(
        this.i18n.t('walk.started', { names: res.walk.dogs.map((d) => d.name).join(', ') }),
        'success',
      );
      this.dialogs.start.set(null);
      this.dialogs.changed.update((n) => n + 1);
      void this.store.refresh();
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'WALK_NOT_ALLOWED' || err.code === 'WALK_CONFIRMATION_REQUIRED') {
        this.decisions.set((err.details as { decisions: PolicyDecision[] }).decisions);
      }
      this.startError.set(this.i18n.error(err));
    } finally {
      this.busy.set(false);
    }
  }

  closeStart(): void {
    this.dialogs.start.set(null);
    this.decisions.set([]);
    this.startError.set(null);
  }

  setRelieved(dogId: string, v: Relieved): void {
    this.results.update((r) => ({ ...r, [dogId]: { ...r[dogId]!, relieved: v } }));
  }
  setNotes(dogId: string, notes: string): void {
    this.results.update((r) => ({ ...r, [dogId]: { ...r[dogId]!, notes } }));
  }

  durationWarning(w: WalkGroupDto): { key: TKey; mins: number } | null {
    const m = minutesSince(w.startedAt);
    if (m < 10) return { key: 'walk.durationShort', mins: m };
    if (m > 60) return { key: 'walk.durationLong', mins: m };
    return null;
  }

  async doComplete(): Promise<void> {
    const w = this.dialogs.complete();
    if (!w) return;
    this.busy.set(true);
    this.completeError.set(null);
    try {
      const res = await this.api.post<{ walk: WalkGroupDto; pendingVetNotices: PendingVet[] }>(
        `/walks/${w.id}/complete`,
        {
          clientOperationId: this.completeOpId,
          dogResults: w.dogs.map((d) => ({
            dogId: d.dogId,
            relieved: this.results()[d.dogId]?.relieved ?? 'UNKNOWN',
            notes: this.results()[d.dogId]?.notes || undefined,
          })),
        },
        { 'Idempotency-Key': this.completeOpId },
      );
      toast(this.i18n.t('walk.finished', { mins: res.walk.durationMinutes }), 'success');
      this.dialogs.changed.update((n) => n + 1);
      void this.store.refresh();
      if (res.pendingVetNotices.length) {
        this.pendingVet.set(res.pendingVetNotices);
        this.completed.set(true);
      } else this.closeComplete();
    } catch (e) {
      this.completeError.set(this.i18n.error(e));
    } finally {
      this.busy.set(false);
    }
  }

  closeComplete(): void {
    this.dialogs.complete.set(null);
    this.results.set({});
    this.completeError.set(null);
  }

  openIncidentFromComplete(): void {
    const w = this.dialogs.complete();
    if (w) this.dialogs.openIncident({ walk: w });
  }

  async doCorrect(): Promise<void> {
    const w = this.dialogs.correct();
    if (!w) return;
    this.busy.set(true);
    this.correctError.set(null);
    try {
      await this.api.post(`/walks/${w.id}/correct`, {
        reason: this.corr.reason.trim(),
        startedAt: new Date(this.corr.startedAt).toISOString(),
        endedAt: new Date(this.corr.endedAt).toISOString(),
        status: this.corr.status,
      });
      toast(this.i18n.t('walk.correctionSaved'), 'success');
      this.dialogs.correct.set(null);
      this.corr = { startedAt: '', endedAt: '', status: 'COMPLETED', reason: '' };
      this.dialogs.changed.update((n) => n + 1);
      void this.store.refresh();
    } catch (e) {
      this.correctError.set(this.i18n.error(e));
    } finally {
      this.busy.set(false);
    }
  }

  async doIncident(): Promise<void> {
    const ctx = this.dialogs.incident();
    const centerId = this.session.centerId();
    if (!ctx || !centerId) return;
    this.busy.set(true);
    try {
      const body = {
        type: this.inc.type,
        severity: this.inc.severity,
        description: this.inc.description.trim(),
        dogId: (ctx.dog?.id ?? this.inc.dogId) || undefined,
      };
      if (ctx.walk) await this.api.post(`/walks/${ctx.walk.id}/incidents`, body);
      else await this.api.post(`/centers/${centerId}/incidents`, body);
      toast(this.i18n.t('walk.incidentSaved'), 'success');
      this.dialogs.incident.set(null);
      this.inc = { dogId: '', type: 'Conducta', severity: 'MEDIUM', description: '' };
      void this.store.refresh();
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    } finally {
      this.busy.set(false);
    }
  }

  time = fmtTime;
  minutes = minutesSince;
  dogNames(w: WalkGroupDto): string {
    return w.dogs.map((d) => d.name).join(', ');
  }
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
