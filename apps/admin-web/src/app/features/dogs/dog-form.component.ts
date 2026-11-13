import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import type { DogDetailDto, LocationDto } from '@kanimasave/shared';
import { Api, ApiError } from '../../core/api.service';
import { I18n, TPipe } from '../../core/i18n/i18n.service';
import { toast } from '../../core/ktui';
import { Session } from '../../core/session.service';
import { AvatarComponent, PageHeaderComponent } from '../../shared/ui/ui';

/** Alta/edición de perro con control de versión y subida de foto (MinIO privado vía URL temporal). */
@Component({
  selector: 'cnp-dog-form',
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent, AvatarComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-page-header [title]="(id() ? 'detail.edit' : 'dogs.new') | t" icon="ki-abstract-26">
      <a [routerLink]="id() ? ['/perros', id()] : ['/perros']" class="kt-btn kt-btn-ghost">{{
        'common.cancel' | t
      }}</a>
      <button
        type="button"
        class="kt-btn kt-btn-primary"
        (click)="save()"
        [disabled]="busy() || form.invalid"
      >
        <i class="ki-filled ki-check"></i>{{ 'common.save' | t }}
      </button>
    </cnp-page-header>
    @if (error()) {
      <div class="kt-alert kt-alert-destructive mb-3" role="alert">{{ error() }}</div>
    }
    <form [formGroup]="form" class="grid grid-cols-1 gap-3 lg:grid-cols-3" (ngSubmit)="save()">
      <div class="kt-card lg:col-span-2">
        <div class="kt-card-header">
          <h2 class="kt-card-title">{{ 'form.identification' | t }}</h2>
        </div>
        <div class="kt-card-content grid grid-cols-1 gap-4 md:grid-cols-2">
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'form.nameRequired' | t }}<input class="kt-input" formControlName="name"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'csv.box' | t }}
            <select class="kt-select" formControlName="locationId">
              <option value="">{{ 'common.noBox' | t }}</option>
              @for (l of boxes(); track l.id) {
                <option [value]="l.id">{{ l.code }} · {{ l.name }}</option>
              }
            </select></label
          >
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'form.externalCode' | t }}<input class="kt-input" formControlName="externalCode"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'form.suri' | t }}<input class="kt-input" formControlName="suriId"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'detail.breed' | t }}<input class="kt-input" formControlName="breed"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'detail.sex' | t
            }}<select class="kt-select" formControlName="sex">
              <option value="">—</option>
              <option value="M">{{ 'sex.M' | t }}</option>
              <option value="F">{{ 'sex.F' | t }}</option>
            </select></label
          >
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'form.birthDate' | t
            }}<input type="date" class="kt-input" formControlName="birthDate"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'form.weight' | t
            }}<input type="number" step="0.1" min="0" class="kt-input" formControlName="weightKg"
          /></label>
          <label class="flex flex-col gap-1 text-sm"
            >{{ 'common.status' | t }}
            <select class="kt-select" formControlName="status">
              <option value="PRESENT">{{ 'dogStatus.PRESENT' | t }}</option>
              <option value="UNAVAILABLE">{{ 'dogStatus.UNAVAILABLE' | t }}</option>
              <option value="LEFT">{{ 'dogStatus.LEFT' | t }}</option>
              <option value="ADOPTED">{{ 'dogStatus.ADOPTED' | t }}</option>
            </select></label
          >
          <div class="flex flex-col gap-2 pt-5 text-sm">
            <label class="flex items-center gap-2"
              ><input type="checkbox" class="kt-switch" formControlName="isGpp" />
              {{ 'form.isGpp' | t }}</label
            >
            <label class="flex items-center gap-2"
              ><input type="checkbox" class="kt-switch" formControlName="needsEarlyWalk" />
              {{ 'form.earlyWalk' | t }}</label
            >
            <label class="flex items-center gap-2"
              ><input type="checkbox" class="kt-switch" formControlName="needsCodeReview" />
              {{ 'form.codeReview' | t }}</label
            >
          </div>
        </div>
      </div>
      <div class="flex flex-col gap-3">
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'form.photo' | t }}</h2>
          </div>
          <div class="kt-card-content flex flex-col items-center gap-3">
            <cnp-avatar [src]="photo()" [alt]="'form.photo' | t" [size]="140" />
            @if (id()) {
              <label class="kt-btn kt-btn-outline cursor-pointer"
                ><i class="ki-filled ki-picture"></i>{{ 'form.uploadPhoto' | t }}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  class="hidden"
                  (change)="upload($event)"
              /></label>
              <p class="text-center text-xs text-muted-foreground">{{ 'form.photoHint' | t }}</p>
            } @else {
              <p class="text-xs text-muted-foreground">{{ 'form.saveFirst' | t }}</p>
            }
          </div>
        </div>
        <div class="kt-card">
          <div class="kt-card-header">
            <h2 class="kt-card-title">{{ 'form.handling' | t }}</h2>
          </div>
          <div class="kt-card-content flex flex-col gap-3">
            <label class="flex flex-col gap-1 text-sm"
              >{{ 'detail.muzzle' | t }}<input class="kt-input" formControlName="muzzleSize"
            /></label>
            <label class="flex flex-col gap-1 text-sm"
              >{{ 'detail.equipment' | t }}<input class="kt-input" formControlName="equipment"
            /></label>
            <label class="flex flex-col gap-1 text-sm"
              >{{ 'detail.handlingNote' | t
              }}<textarea class="kt-textarea" rows="3" formControlName="handlingNote"></textarea>
            </label>
            @if (session.can('dog.read.health')) {
              <label class="flex flex-col gap-1 text-sm"
                >{{ 'form.healthNote' | t
                }}<textarea class="kt-textarea" rows="3" formControlName="healthNote"></textarea>
              </label>
            }
            <label class="flex flex-col gap-1 text-sm"
              >{{ 'form.dietNote' | t
              }}<input class="kt-input" formControlName="dietNote" maxlength="300" />
              <span class="text-xs text-muted-foreground">{{ 'form.dietNoteHint' | t }}</span>
            </label>
          </div>
        </div>
      </div>
    </form>
  `,
})
export class DogFormComponent {
  readonly id = input<string | undefined>();
  private readonly api = inject(Api);
  readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly i18n = inject(I18n);
  readonly boxes = signal<LocationDto[]>([]);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly photo = signal<string | null>(null);
  private version: number | undefined;

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    locationId: [''],
    externalCode: [''],
    suriId: [''],
    breed: [''],
    sex: [''],
    birthDate: [''],
    weightKg: [null as number | null],
    status: ['PRESENT'],
    isGpp: [false],
    needsEarlyWalk: [false],
    needsCodeReview: [false],
    muzzleSize: [''],
    equipment: [''],
    handlingNote: [''],
    healthNote: [''],
    dietNote: [''],
  });

  constructor() {
    effect(() => {
      const c = this.session.centerId();
      if (c)
        void this.api
          .get<LocationDto[]>(`/centers/${c}/locations`)
          .then((l) => this.boxes.set(l.filter((x) => x.type === 'BOX')));
    });
    effect(() => {
      const id = this.id();
      if (id) void this.load(id);
    });
  }

  private async load(id: string): Promise<void> {
    const d = await this.api.get<DogDetailDto>(`/dogs/${id}`);
    this.version = d.version;
    this.photo.set(d.photoUrl);
    this.form.patchValue({
      name: d.name,
      locationId: d.locationId ?? '',
      externalCode: d.externalCode ?? '',
      suriId: d.suriId ?? '',
      breed: d.breed ?? '',
      sex: d.sex ?? '',
      birthDate: d.birthDate ?? '',
      weightKg: d.weightKg,
      status: d.status,
      isGpp: d.isGpp,
      needsEarlyWalk: d.needsEarlyWalk,
      needsCodeReview: d.flags.needsCodeReview,
      muzzleSize: d.handling?.muzzleSize ?? '',
      equipment: d.handling?.equipment ?? '',
      handlingNote: d.handling?.handlingNote ?? '',
      dietNote: d.dietNote ?? '',
    });
  }

  async save(): Promise<void> {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    const v = this.form.getRawValue();
    const nul = (s: string | null) => (s ? s : null);
    const body = {
      name: v.name,
      externalCode: nul(v.externalCode),
      suriId: nul(v.suriId),
      breed: nul(v.breed),
      sex: nul(v.sex),
      birthDate: nul(v.birthDate),
      weightKg: v.weightKg ?? null,
      status: v.status,
      isGpp: v.isGpp,
      needsEarlyWalk: v.needsEarlyWalk,
      needsCodeReview: v.needsCodeReview,
      muzzleSize: nul(v.muzzleSize),
      equipment: nul(v.equipment),
      handlingNote: nul(v.handlingNote),
      dietNote: nul(v.dietNote),
      ...(this.session.can('dog.read.health') && v.healthNote ? { healthNote: v.healthNote } : {}),
      ...(v.locationId ? { locationId: v.locationId } : {}),
    };
    try {
      const d = this.id()
        ? await this.api.patch<DogDetailDto>(`/dogs/${this.id()}`, {
            ...body,
            version: this.version,
          })
        : await this.api.post<DogDetailDto>(`/centers/${this.session.centerId()}/dogs`, body);
      toast(this.i18n.t('form.saved'), 'success');
      await this.router.navigate(['/perros', d.id]);
    } catch (e) {
      this.error.set(e instanceof ApiError ? this.i18n.error(e) : this.i18n.t('common.saveFailed'));
    } finally {
      this.busy.set(false);
    }
  }

  async upload(ev: Event): Promise<void> {
    const file = (ev.target as HTMLInputElement).files?.[0];
    const id = this.id();
    if (!file || !id) return;
    try {
      const prep = await this.api.post<{
        assetId: string;
        uploadUrl: string;
        headers: Record<string, string>;
      }>('/media/uploads/prepare', {
        ownerType: 'DOG',
        ownerId: id,
        mimeType: file.type,
        size: file.size,
      });
      const res = await fetch(prep.uploadUrl, { method: 'PUT', body: file, headers: prep.headers });
      if (!res.ok) throw new Error(`Error al subir (${res.status})`);
      await this.api.post('/media/uploads/complete', { assetId: prep.assetId });
      toast(this.i18n.t('form.photoUpdated'), 'success');
      await this.load(id);
    } catch (e) {
      toast(this.i18n.error(e), 'error');
    }
  }
}
