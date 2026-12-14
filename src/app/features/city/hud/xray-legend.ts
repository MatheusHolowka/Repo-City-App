import { Component, computed, inject } from '@angular/core';
import { CityStore } from '../data/city.store';
import { collaborationLinks } from '../scene/collaboration';

/** What the Raio-X shows: the strongest links between buildings, by shared people. */
@Component({
  selector: 'app-xray-legend',
  template: `
    <section
      class="glass w-[min(24rem,calc(100vw-2rem))] rounded-3xl p-4"
      aria-labelledby="xray-title"
    >
      <h2 id="xray-title" class="text-sm font-bold">Raio-X de Colaboração</h2>
      @if (links().length) {
        <p class="mt-1 text-xs opacity-90">
          Arcos ligam imóveis que têm contribuidores em comum (entre os principais de cada
          repositório).
        </p>
        <ul class="mt-3 max-h-40 space-y-1.5 overflow-y-auto text-xs">
          @for (link of links().slice(0, 8); track link.a + '-' + link.b) {
            <li>
              <button
                type="button"
                class="w-full rounded-lg px-2 py-1 text-left hover:bg-black/5"
                (click)="store.select(link.a)"
              >
                <strong>{{ name(link.a) }}</strong> ↔ <strong>{{ name(link.b) }}</strong>
                <span class="block opacity-85"
                  >{{ link.people.length }} em comum: {{ link.people.join(', ') }}</span
                >
              </button>
            </li>
          }
        </ul>
      } @else {
        <p class="mt-1 text-xs opacity-90">
          Nenhum imóvel compartilha contribuidores ainda. Quando duas equipes se cruzarem, um arco
          de luz aparece aqui.
        </p>
      }
    </section>
  `,
})
export class XrayLegend {
  protected readonly store = inject(CityStore);
  protected readonly links = computed(() => collaborationLinks(this.store.plots()));

  protected name(id: number): string {
    return this.store.plot(id)?.fullName ?? '?';
  }
}
