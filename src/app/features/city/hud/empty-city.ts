import { Component, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { CityUiState } from '../data/city-ui.state';

/** The very first visit: an empty island waiting for its first occupant. */
@Component({
  selector: 'app-empty-city',
  template: `
    <section
      class="glass w-[min(28rem,calc(100vw-2rem))] rounded-3xl p-6"
      aria-labelledby="empty-title"
    >
      <p class="text-xs font-semibold tracking-[0.2em] uppercase opacity-80">Terreno disponível</p>
      <h2 id="empty-title" class="mt-2 font-display text-4xl leading-tight">
        A cidade está esperando o primeiro morador.
      </h2>
      <p class="mt-3 text-sm leading-relaxed opacity-90">
        Escolha um repositório seu: ele vira o primeiro imóvel da ilha, e as ruas nascem ao redor
        dele. Commits, colaboradores, estrelas e forks reais decidem o que será construído.
      </p>
      @if (auth.isSignedIn()) {
        <button
          type="button"
          class="mt-5 w-full rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0b121b] primary"
          (click)="ui.pickerOpen.set(true)"
        >
          Escolher um dos meus repositórios
        </button>
      } @else {
        <button
          type="button"
          class="mt-5 w-full rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0b121b] primary"
          (click)="auth.signIn()"
        >
          Entrar com GitHub para construir
        </button>
      }
    </section>
  `,
  styles: `
    :host-context([data-hud='dark']) .primary {
      background: #eef2fb;
      color: #0d1328;
    }
  `,
})
export class EmptyCity {
  protected readonly ui = inject(CityUiState);
  protected readonly auth = inject(AuthService);
}
