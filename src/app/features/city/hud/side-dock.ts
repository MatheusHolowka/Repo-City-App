import { Component, inject, input } from '@angular/core';
import { CityUiState, type SidePanel } from '../data/city-ui.state';
import { ActivityFeed } from './activity-feed';
import { CensusPanel } from './census-panel';

const TABS: readonly { id: SidePanel; label: string }[] = [
  { id: 'feed', label: 'Diário de Obras' },
  { id: 'census', label: 'Censo' },
];

/** Left dock with the city's log and its census, as tabs. */
@Component({
  selector: 'app-side-dock',
  imports: [ActivityFeed, CensusPanel],
  template: `
    <section
      class="glass flex max-h-full w-[min(21rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl"
    >
      <div class="flex items-center gap-1 p-1.5">
        <div class="flex flex-1 gap-1" role="tablist" aria-label="Painéis da cidade">
          @for (tab of tabs; track tab.id; let i = $index) {
            <button
              type="button"
              role="tab"
              class="flex-1 rounded-2xl px-3 py-2 text-xs font-bold transition"
              [class]="ui.panel() === tab.id ? 'tab-on bg-ink text-white' : 'hover:bg-black/5'"
              [id]="'tab-' + tab.id"
              [attr.aria-selected]="ui.panel() === tab.id"
              [attr.aria-controls]="'panel-' + tab.id"
              [attr.tabindex]="ui.panel() === tab.id ? 0 : -1"
              (click)="ui.panel.set(tab.id)"
              (keydown)="onKey($event, i)"
            >
              {{ tab.label }}
            </button>
          }
        </div>
        <button
          type="button"
          class="rounded-full p-2 hover:bg-black/5"
          aria-label="Recolher painel"
          (click)="ui.panel.set(null)"
        >
          <svg
            viewBox="0 0 24 24"
            class="size-4 stroke-current stroke-2"
            fill="none"
            aria-hidden="true"
          >
            <path d="m15 6-6 6 6 6" />
          </svg>
        </button>
      </div>
      <div
        class="min-h-0 flex-1 overflow-y-auto px-3 pb-3"
        role="tabpanel"
        [id]="'panel-' + ui.panel()"
        [attr.aria-labelledby]="'tab-' + ui.panel()"
        tabindex="0"
      >
        @if (ui.panel() === 'census') {
          <app-census-panel />
        } @else {
          <app-activity-feed [now]="now()" />
        }
      </div>
    </section>
  `,
  styles: `
    :host-context([data-hud='dark']) .tab-on {
      background: #eef2fb;
      color: #0d1328;
    }
  `,
})
export class SideDock {
  protected readonly ui = inject(CityUiState);
  protected readonly tabs = TABS;
  readonly now = input.required<number>();

  protected onKey(event: KeyboardEvent, index: number): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length];
    this.ui.panel.set(next.id);
    const list = (event.currentTarget as HTMLElement).parentElement;
    list?.querySelector<HTMLElement>(`#tab-${next.id}`)?.focus();
  }
}
