import { Component, inject, input } from '@angular/core';
import type { CityEvent } from '../data/city.models';
import { CityStore } from '../data/city.store';
import { EVENT_META, avatar, relativeTime } from './format';

/** Diário de Obras: everything that happened in the city, newest first. Click to visit. */
@Component({
  selector: 'app-activity-feed',
  template: `
    <ol class="space-y-1" aria-label="Diário de Obras">
      @for (event of store.feed(); track event.id) {
        <li class="feed-item">
          <button
            type="button"
            class="flex w-full gap-2.5 rounded-xl px-2 py-2 text-left text-xs transition hover:bg-black/5 disabled:cursor-default disabled:hover:bg-transparent"
            [disabled]="!store.plot(event.plotId)"
            [attr.aria-label]="label(event)"
            (click)="store.select(event.plotId)"
          >
            @if (avatarOf(event); as src) {
              <img [src]="src" alt="" width="28" height="28" class="size-7 shrink-0 rounded-full" />
            } @else {
              <span
                class="grid size-7 shrink-0 place-items-center rounded-full text-sm text-white"
                [style.background]="meta(event).tone"
                aria-hidden="true"
              >
                {{ meta(event).icon }}
              </span>
            }
            <span class="min-w-0 flex-1">
              <span class="block font-semibold">{{ event.plot.fullName }}</span>
              <span class="block break-words opacity-90">{{ event.summary }}</span>
              <span class="mt-0.5 block opacity-75"
                >{{ meta(event).label }} · {{ when(event) }}</span
              >
            </span>
          </button>
        </li>
      } @empty {
        <li class="px-2 py-4 text-xs opacity-80">
          Nenhuma obra ainda. O primeiro repositório abre o diário.
        </li>
      }
    </ol>
    @if (store.feedCursor() !== null) {
      <button
        type="button"
        class="mt-2 w-full rounded-xl bg-black/5 py-2 text-xs font-semibold hover:bg-black/10 disabled:cursor-wait"
        [disabled]="store.feedLoading()"
        (click)="store.loadMoreFeed()"
      >
        {{ store.feedLoading() ? 'Carregando…' : 'Ver obras anteriores' }}
      </button>
    }
  `,
  styles: `
    .feed-item {
      animation: feed-in 0.5s var(--ease-out-soft) both;
    }
    @keyframes feed-in {
      from {
        opacity: 0;
        transform: translateY(-6px);
      }
    }
  `,
})
export class ActivityFeed {
  protected readonly store = inject(CityStore);
  readonly now = input.required<number>();

  protected meta(event: CityEvent) {
    return EVENT_META[event.type];
  }

  protected avatarOf(event: CityEvent): string | null {
    return avatar(event.actorAvatar, 56);
  }

  protected when(event: CityEvent): string {
    return relativeTime(event.createdAt, this.now() || Date.now());
  }

  protected label(event: CityEvent): string {
    return `${event.plot.fullName}: ${event.summary}, ${this.when(event)}. Ver na cidade.`;
  }
}
