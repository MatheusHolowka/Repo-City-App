import {
  Component,
  DestroyRef,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { CityAudioService } from './city-audio.service';
import { CityViewport } from './city-viewport';
import { CityStore } from './data/city.store';
import { CityUiState } from './data/city-ui.state';
import { EmptyCity } from './hud/empty-city';
import { Inspector } from './hud/inspector';
import { PostcardBar, type PostcardInfo } from './hud/postcard';
import { RepoPicker } from './hud/repo-picker';
import { SideDock } from './hud/side-dock';
import { TopBar } from './hud/top-bar';
import { XrayLegend } from './hud/xray-legend';

/**
 * `/city` and `/espiar`: the shared 3D city and its HUD. A visitor who is
 * only peeking sees everything, and is offered to sign in where building
 * would be. Rendered in the browser only.
 */
@Component({
  selector: 'app-city-page',
  imports: [
    CityViewport,
    TopBar,
    EmptyCity,
    Inspector,
    RepoPicker,
    SideDock,
    XrayLegend,
    PostcardBar,
  ],
  host: {
    class: 'relative block h-dvh overflow-hidden',
    '[attr.data-hud]': 'hudTone()',
    '[class]': 'background()',
  },
  template: `
    <main class="contents" aria-label="Cidade RepoCity">
      <app-city-viewport />

      <!-- Screen readers hear what happens in the city. -->
      <p class="sr-only" aria-live="polite">{{ announcement() }}</p>

      @if (ui.postcard()) {
        <div class="absolute inset-x-0 bottom-0 z-10 flex justify-center p-4">
          <app-postcard-bar
            [shoot]="shoot"
            [info]="postcardInfo()"
            (closed)="ui.postcard.set(false)"
          />
        </div>
      } @else {
        <app-top-bar />

        @if (store.loadError(); as error) {
          <div class="absolute inset-x-0 top-24 z-10 flex justify-center px-4">
            <p class="glass rounded-2xl px-4 py-3 text-sm" role="alert">{{ error }}</p>
          </div>
        }

        @if (store.isEmpty()) {
          <div class="absolute inset-x-0 bottom-0 z-10 flex justify-center p-4 sm:bottom-6">
            <app-empty-city />
          </div>
        } @else if (store.loaded()) {
          <!-- Left: Diário de Obras / Censo -->
          <div
            class="pointer-events-none absolute top-24 bottom-24 left-4 z-10 flex flex-col items-start"
            [class.max-sm:hidden]="store.selectedPlot()"
          >
            @if (ui.panel()) {
              <app-side-dock class="pointer-events-auto flex max-h-full min-h-0" [now]="now()" />
            } @else {
              <div class="pointer-events-auto flex flex-col gap-2">
                <button
                  type="button"
                  class="glass rounded-full px-4 py-2 text-xs font-bold"
                  (click)="ui.panel.set('feed')"
                >
                  Diário de Obras
                </button>
                <button
                  type="button"
                  class="glass rounded-full px-4 py-2 text-xs font-bold"
                  (click)="ui.panel.set('census')"
                >
                  Censo
                </button>
              </div>
            }
          </div>

          <!-- Right: inspector -->
          @if (store.selectedPlot(); as plot) {
            <div
              class="absolute top-24 right-4 bottom-24 left-4 z-20 flex justify-end sm:left-auto"
            >
              <app-inspector class="flex max-h-full min-h-0 w-full" [plot]="plot" [now]="now()" />
            </div>
          }

          <!-- Bottom: Raio-X legend and the tools -->
          <div
            class="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-end justify-end gap-3 p-4"
          >
            @if (ui.xray()) {
              <app-xray-legend class="pointer-events-auto mr-auto" />
            }
            <div
              class="pointer-events-auto flex flex-wrap justify-end gap-2"
              role="toolbar"
              aria-label="Ferramentas da cidade"
            >
              <button
                type="button"
                class="glass rounded-full px-4 py-2.5 text-sm font-semibold"
                [class.xray-on]="ui.xray()"
                [attr.aria-pressed]="ui.xray()"
                (click)="ui.xray.set(!ui.xray())"
              >
                Raio-X
              </button>
              <button
                type="button"
                class="glass rounded-full px-4 py-2.5 text-sm font-semibold"
                (click)="startPostcard()"
              >
                Cartão-postal
              </button>
              <button
                type="button"
                class="glass rounded-full px-4 py-2.5 text-sm font-semibold"
                (click)="viewport().home()"
              >
                Ver a ilha inteira
              </button>
              @if (auth.isSignedIn()) {
                <button
                  type="button"
                  class="rounded-full bg-clay px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-95 build"
                  (click)="ui.pickerOpen.set(true)"
                >
                  + Construir repositório
                </button>
              } @else {
                <button
                  type="button"
                  class="rounded-full bg-clay px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-95 build"
                  (click)="auth.signIn()"
                >
                  Entrar para construir
                </button>
              }
            </div>
          </div>
        }
      }

      @if (auth.isSignedIn()) {
        <app-repo-picker />
      }
    </main>
  `,
  styles: `
    .xray-on {
      background: #0d3b57;
      color: #e8f7ff;
      border-color: #7fe3ff;
    }
    /* White on clay needs a darker clay to reach 4.5:1. */
    .build {
      background: #a8492d;
    }
  `,
})
export class CityPage {
  protected readonly store = inject(CityStore);
  protected readonly ui = inject(CityUiState);
  protected readonly auth = inject(AuthService);
  private readonly audio = inject(CityAudioService);
  protected readonly viewport = viewChild.required(CityViewport);
  protected readonly now = signal(0);

  protected readonly hudTone = computed(() => (this.store.theme() === 'night' ? 'dark' : 'light'));
  protected readonly background = computed(() =>
    this.store.theme() === 'night'
      ? 'bg-[#0d1430]'
      : this.store.theme() === 'sunset'
        ? 'bg-[#f3b48d]'
        : 'bg-[#dfe8ec]',
  );
  protected readonly announcement = computed(() => this.store.feed()[0]?.summary ?? '');
  protected readonly postcardInfo = computed<PostcardInfo>(() => ({
    census: this.store.census(),
    theme: this.store.theme(),
    date: new Date(this.now() || 0),
  }));
  protected readonly shoot = () => this.viewport().capture();

  constructor() {
    const browser = isPlatformBrowser(inject(PLATFORM_ID));
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      if (!browser) return;
      this.now.set(Date.now());
      const clock = window.setInterval(() => this.now.set(Date.now()), 30_000);
      // Small screens start with the dock closed: the city comes first.
      if (window.matchMedia('(max-width: 639px)').matches) this.ui.panel.set(null);
      void this.store.connect();
      const sounds = this.store.updates.subscribe((update) => this.audio.onUpdate(update));
      destroyRef.onDestroy(() => {
        window.clearInterval(clock);
        sounds.unsubscribe();
      });
    });

    effect(() => this.audio.setTheme(this.store.theme()));

    destroyRef.onDestroy(() => {
      this.store.disconnect();
      this.audio.dispose();
      this.ui.xray.set(false);
      this.ui.postcard.set(false);
      this.ui.pickerOpen.set(false);
    });
  }

  protected startPostcard(): void {
    this.store.select(null);
    this.ui.postcard.set(true);
    this.now.set(Date.now());
  }
}
