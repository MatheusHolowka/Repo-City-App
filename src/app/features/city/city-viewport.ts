import {
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  effect,
  inject,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Subscription } from 'rxjs';
import { CityStore } from './data/city.store';
import { CityUiState } from './data/city-ui.state';
import type { CitySceneEngine } from './scene/city-scene.engine';

/**
 * Hosts the WebGL canvas. Three.js is loaded with a dynamic import, in the
 * browser only, after the first render: the server never touches it.
 */
@Component({
  selector: 'app-city-viewport',
  host: { class: 'absolute inset-0 block' },
  template: `
    @if (status() === 'unsupported') {
      <div class="grid size-full place-items-center p-6">
        <p class="glass max-w-sm rounded-2xl p-5 text-center text-sm" role="alert">
          Seu navegador não conseguiu iniciar o WebGL, então a cidade 3D não pode ser desenhada.
          Tente outro navegador ou ative a aceleração de hardware.
        </p>
      </div>
    }
  `,
})
export class CityViewport {
  private readonly store = inject(CityStore);
  private readonly ui = inject(CityUiState);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly engine = signal<CitySceneEngine | null>(null);

  readonly hovered = output<number | null>();
  protected readonly status = signal<'loading' | 'ready' | 'unsupported'>('loading');

  constructor() {
    const destroyRef = inject(DestroyRef);
    const browser = isPlatformBrowser(inject(PLATFORM_ID));
    let subscription: Subscription | null = null;
    let destroyed = false;

    afterNextRender(async () => {
      if (!browser) return;
      const { CitySceneEngine } = await import('./scene/city-scene.engine');
      if (destroyed) return;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let engine: CitySceneEngine;
      try {
        engine = new CitySceneEngine(this.host.nativeElement, {
          reducedMotion,
          theme: this.store.theme(),
          callbacks: {
            hover: (id) => this.hovered.emit(id),
            select: (id) => this.store.select(id),
          },
        });
      } catch {
        this.status.set('unsupported');
        return;
      }
      // The current city first, then every change as it streams in.
      if (this.store.loaded()) engine.setPlots(this.store.plots());
      subscription = this.store.updates.subscribe((update) =>
        update.kind === 'snapshot' ? engine.setPlots(update.plots) : engine.apply(update),
      );
      this.engine.set(engine);
      this.status.set('ready');
    });

    effect(() => {
      const theme = this.store.theme();
      this.engine()?.setTheme(theme);
    });
    effect(() => {
      const selected = this.store.selectedPlotId();
      this.engine()?.select(selected);
    });
    effect(() => {
      const on = this.ui.xray();
      this.engine()?.setXray(on);
    });
    effect(() => {
      const framing = this.ui.postcard();
      this.engine()?.setAutoRotate(framing);
    });

    destroyRef.onDestroy(() => {
      destroyed = true;
      subscription?.unsubscribe();
      this.engine()?.dispose();
    });
  }

  /** The current view as an image, for the postcard (null before the scene exists). */
  capture(): HTMLCanvasElement | null {
    return this.engine()?.capture(2) ?? null;
  }

  /** Back to the whole-island view. */
  home(): void {
    this.store.select(null);
    this.engine()?.home();
  }
}
