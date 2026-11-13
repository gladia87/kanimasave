import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  type OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { KanimaSaveScene, isWebGLAvailable, type SceneDataInput } from '@kanimasave/scene';
import { IonButton, IonContent } from '@ionic/angular';
import { db } from '../core/db';
import { FieldStore } from '../core/field-store.service';
import { I18n, TPipe } from '../core/i18n/i18n.service';
import { Session } from '../core/session.service';
import { StatusHeaderComponent } from '../shared/status-header.component';

/**
 * Mapa del recinto. Por defecto plano 2D (dispositivos modestos, §2); el visor 3D es OPCIONAL y
 * degradable. Funciona con los datos locales, también sin conexión.
 */
@Component({
  selector: 'cnp-map',
  imports: [StatusHeaderComponent, IonContent, IonButton, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cnp-status-header [title]="'tabs.map' | t" />
    <ion-content>
      <div class="toolbar">
        <ion-button [fill]="mode() === '2d' ? 'solid' : 'outline'" (click)="set2d()">{{
          'map.plan' | t
        }}</ion-button>
        <ion-button
          [fill]="mode() === '3d' ? 'solid' : 'outline'"
          (click)="set3d()"
          [disabled]="!webgl"
          >{{ 'map.view3d' | t }}</ion-button
        >
        @if (!webgl) {
          <span class="note">{{ 'map.noWebgl' | t }}</span>
        }
      </div>
      @if (mode() === '3d') {
        <div #host class="scene"></div>
      } @else {
        <div class="grid" role="region" [attr.aria-label]="'map.region' | t">
          @for (b of boxes(); track b.code) {
            <section class="box">
              <h3>{{ b.code }}</h3>
              @for (d of b.dogs; track d.id) {
                <div class="dog" [class.walk]="onWalk(d.id)">
                  {{ d.name }}
                  <small>{{
                    (onWalk(d.id) ? 'sceneState.ON_WALK' : 'sceneState.IN_BOX') | t
                  }}</small>
                </div>
              } @empty {
                <div class="free">{{ 'map.free' | t }}</div>
              }
            </section>
          }
        </div>
      }
    </ion-content>
  `,
  styles: `
    .toolbar {
      display: flex;
      gap: 8px;
      align-items: center;
      padding: 8px 12px;
    }
    .note {
      color: #fbbf24;
      font-size: 13px;
    }
    .scene {
      position: relative;
      height: calc(100% - 60px);
      min-height: 420px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 8px;
      padding: 0 12px 16px;
    }
    .box {
      border: 1px solid #262a5e;
      border-radius: 12px;
      padding: 8px;
      background: #0e1034;
    }
    .box h3 {
      margin: 0 0 6px;
      font-size: 16px;
    }
    .dog {
      font-size: 14px;
      padding: 4px 6px;
      border-radius: 6px;
      background: #164e6340;
      margin-bottom: 4px;
    }
    .dog.walk {
      background: #16653466;
    }
    .dog small {
      color: #a0a2cb;
      float: right;
    }
    .free {
      color: #4ade80;
      font-size: 13px;
    }
  `,
})
export class MapPage implements OnDestroy {
  private readonly store = inject(FieldStore);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  private readonly host = viewChild<ElementRef<HTMLDivElement>>('host');
  readonly webgl = isWebGLAvailable();
  readonly mode = signal<'2d' | '3d'>('2d');
  private scene: KanimaSaveScene | null = null;

  constructor() {
    // Los rótulos 3D se fijan al crear la escena: al cambiar de idioma se recrea.
    effect(() => {
      this.i18n.locale();
      if (this.scene) void this.set3d();
    });
  }

  readonly boxes = computed(() => {
    const byBox = new Map<string, { code: string; dogs: { id: string; name: string }[] }>();
    for (const d of this.store.dogs()) {
      const code = d.boxCode ?? this.i18n.t('map.yard');
      const b = byBox.get(code) ?? { code, dogs: [] };
      b.dogs.push({ id: d.id, name: d.name });
      byBox.set(code, b);
    }
    return [...byBox.values()].sort((a, b) =>
      a.code.localeCompare(b.code, this.i18n.intl(), { numeric: true }),
    );
  });

  onWalk(id: string): boolean {
    return this.store.dogsOnWalk().has(id);
  }

  set2d(): void {
    this.scene?.dispose();
    this.scene = null;
    this.mode.set('2d');
  }

  async set3d(): Promise<void> {
    this.mode.set('3d');
    await new Promise((r) => setTimeout(r, 50));
    const el = this.host()?.nativeElement;
    if (!el) return;
    this.scene?.dispose();
    this.scene = null;
    try {
      this.scene = new KanimaSaveScene(el, {
        strings: this.i18n.sceneStrings(),
        quality: 'low',
        maxPixelRatio: 1.25,
        touchMapControls: true,
      });
      this.scene.setData(await this.data());
    } catch {
      this.set2d();
    }
  }

  private async data(): Promise<SceneDataInput> {
    const meta = this.session.meta();
    const locations = meta
      ? await db.locations.where('centerId').equals(meta.centerId).toArray()
      : [];
    const onWalk = this.store.dogsOnWalk();
    return {
      locations: locations.map((l) => ({
        id: l.id,
        code: l.code,
        name: l.name,
        type: l.type,
        sceneKey: l.sceneKey,
      })),
      dogs: this.store.dogs().map((d) => ({
        id: d.id,
        name: d.name,
        boxCode: d.boxCode,
        locationId: d.locationId,
        locationSceneKey: locations.find((l) => l.id === d.locationId)?.sceneKey ?? null,
        sceneState: onWalk.has(d.id)
          ? 'ON_WALK'
          : d.sceneState === 'ON_WALK'
            ? 'IN_BOX'
            : d.sceneState,
      })),
      walks: this.store.activeWalks().map((w) => ({
        id: w.id,
        walker: { id: w.walkerId, displayName: w.walkerName },
        dogIds: w.dogs.map((d) => d.dogId),
        startedAt: w.startedAt,
      })),
      alerts: [],
    };
  }

  ngOnDestroy(): void {
    this.scene?.dispose();
  }
}
