import { Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TIER_LABELS, TIER_ORDER } from '../data/city.models';
import { CityStore } from '../data/city.store';
import { avatar, compactNumber } from './format';

/** Censo: the whole city in numbers, the skyline by tier and its top occupants. */
@Component({
  selector: 'app-census-panel',
  imports: [DecimalPipe],
  template: `
    @if (store.census(); as c) {
      <dl class="grid grid-cols-2 gap-2 text-xs">
        @for (stat of stats(); track stat.label) {
          <div class="rounded-xl bg-black/5 px-3 py-2">
            <dt class="opacity-80">{{ stat.label }}</dt>
            <dd class="text-base font-bold">{{ stat.value }}</dd>
          </div>
        }
      </dl>

      <h3 class="mt-4 text-xs font-bold tracking-wide uppercase opacity-80" id="skyline-title">
        Imóveis por tier
      </h3>
      <ul class="mt-2 space-y-1.5" aria-labelledby="skyline-title">
        @for (row of tiers(); track row.tier) {
          <li class="grid grid-cols-[8.5rem_1fr_1.5rem] items-center gap-2 text-xs">
            <span class="truncate">{{ row.label }}</span>
            <span class="h-2 overflow-hidden rounded-full bg-black/10" aria-hidden="true">
              <span class="block h-full rounded-full bg-clay" [style.width.%]="row.share"></span>
            </span>
            <span class="text-right font-bold">{{ row.count }}</span>
          </li>
        }
      </ul>

      @if (c.topOccupants.length) {
        <h3 class="mt-4 text-xs font-bold tracking-wide uppercase opacity-80" id="top-title">
          Maiores moradores
        </h3>
        <ol class="mt-2 space-y-1.5" aria-labelledby="top-title">
          @for (o of c.topOccupants; track o.id; let i = $index) {
            <li class="flex items-center gap-2 text-xs">
              <span class="w-4 text-right font-bold opacity-80">{{ i + 1 }}</span>
              @if (avatarOf(o.avatarUrl); as src) {
                <img [src]="src" alt="" width="24" height="24" class="size-6 rounded-full" />
              }
              <span class="min-w-0 flex-1 truncate font-semibold">{{ o.username }}</span>
              <span class="opacity-85"
                >{{ o.plots }} imóve{{ o.plots === 1 ? 'l' : 'is' }} ·
                {{ o.totalScore | number: '1.0-0' }} pts</span
              >
            </li>
          }
        </ol>
      }
    } @else {
      <div class="h-48 animate-pulse rounded-xl bg-black/5" aria-label="Carregando o censo"></div>
    }
  `,
})
export class CensusPanel {
  protected readonly store = inject(CityStore);

  protected readonly stats = computed(() => {
    const c = this.store.census();
    if (!c) return [];
    return [
      { label: 'Imóveis', value: compactNumber(c.plots) },
      { label: 'Moradores', value: compactNumber(c.occupants) },
      { label: 'Commits', value: compactNumber(c.totalCommits) },
      { label: 'Linhas (estimadas)', value: compactNumber(c.totalLines) },
      { label: 'Estrelas', value: compactNumber(c.totalStars) },
      { label: 'Forks', value: compactNumber(c.totalForks) },
      { label: 'Contribuidores', value: compactNumber(c.totalContributors) },
      { label: 'PRs abertos', value: compactNumber(c.openPrs) },
    ];
  });

  protected readonly tiers = computed(() => {
    const c = this.store.census();
    const max = Math.max(1, ...TIER_ORDER.map((t) => c?.byTier[t] ?? 0));
    return [...TIER_ORDER].reverse().map((tier) => {
      const count = c?.byTier[tier] ?? 0;
      return { tier, label: TIER_LABELS[tier], count, share: (count / max) * 100 };
    });
  });

  protected avatarOf(url: string | null): string | null {
    return avatar(url, 48);
  }
}
