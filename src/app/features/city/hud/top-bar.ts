import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { CityStore } from '../data/city.store';
import { CityAudioService } from '../city-audio.service';
import { ThemeSwitcher } from './theme-switcher';

const CONNECTION_LABEL = {
  idle: 'Desconectado',
  connecting: 'Conectando…',
  live: 'Ao vivo',
  reconnecting: 'Reconectando…',
  offline: 'Sem conexão',
} as const;

@Component({
  selector: 'app-top-bar',
  imports: [ThemeSwitcher, DecimalPipe],
  host: {
    class:
      'pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-3 p-4',
  },
  template: `
    <div class="glass pointer-events-auto flex items-center gap-4 rounded-2xl py-2 pr-4 pl-3">
      <h1 class="font-display text-2xl leading-none">
        Repo<span class="italic text-clay brand-accent">City</span>
      </h1>
      @if (store.census(); as census) {
        <dl class="hidden items-center gap-4 text-xs sm:flex">
          <div>
            <dt class="sr-only">Imóveis</dt>
            <dd>
              <strong class="text-sm">{{ census.plots | number }}</strong> imóveis
            </dd>
          </div>
          <div>
            <dt class="sr-only">Moradores</dt>
            <dd>
              <strong class="text-sm">{{ census.occupants | number }}</strong> moradores
            </dd>
          </div>
          <div>
            <dt class="sr-only">Commits</dt>
            <dd>
              <strong class="text-sm">{{ census.totalCommits | number }}</strong> commits
            </dd>
          </div>
        </dl>
      }
      <span class="flex items-center gap-1.5 text-xs font-semibold" role="status">
        <span class="size-2 rounded-full" [class]="dotClass()" aria-hidden="true"></span>
        {{ connectionLabel() }}
      </span>
    </div>

    <div class="pointer-events-auto flex items-center gap-2">
      <app-theme-switcher />
      <button
        type="button"
        class="glass grid size-10 place-items-center rounded-full"
        [class.christmas-on]="store.christmas()"
        [attr.aria-pressed]="store.christmas()"
        [attr.aria-label]="
          store.christmas() ? 'Tirar a decoração de Natal' : 'Colocar a decoração de Natal'
        "
        [title]="
          store.christmas() ? 'Natal: neve, luzinhas e bonecos de neve' : 'Decoração de Natal'
        "
        (click)="store.setChristmas(!store.christmas())"
      >
        <svg
          viewBox="0 0 24 24"
          class="size-5 fill-none stroke-current stroke-2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2.5 13 4.6l2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3L8.7 4.9l2.3-.3Z" />
          <path d="M12 8.5 7.5 14h2.5L6 19h12l-4-5h2.5Z" />
          <path d="M12 19v2.5" />
        </svg>
      </button>
      <button
        type="button"
        class="glass grid size-10 place-items-center rounded-full"
        [attr.aria-pressed]="!audio.muted()"
        [attr.aria-label]="audio.muted() ? 'Ligar o som da cidade' : 'Desligar o som da cidade'"
        [title]="audio.muted() ? 'Som desligado' : 'Som ligado'"
        (click)="audio.toggle()"
      >
        <svg
          viewBox="0 0 24 24"
          class="size-5 fill-none stroke-current stroke-2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          @if (audio.muted()) {
            <path d="m22 9-6 6m0-6 6 6" />
          } @else {
            <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
          }
        </svg>
      </button>
      @if (auth.user(); as user) {
        <div class="relative">
          <button
            type="button"
            class="glass flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm font-semibold"
            aria-haspopup="menu"
            [attr.aria-expanded]="menuOpen()"
            aria-controls="user-menu"
            (click)="menuOpen.set(!menuOpen())"
          >
            @if (user.avatarUrl) {
              <img
                [src]="user.avatarUrl + '&s=64'"
                alt=""
                width="28"
                height="28"
                class="size-7 rounded-full"
              />
            }
            <span class="max-w-32 truncate">{{ user.username }}</span>
          </button>
          @if (menuOpen()) {
            <div
              id="user-menu"
              role="menu"
              tabindex="-1"
              class="glass absolute top-full right-0 mt-2 w-48 rounded-2xl p-1.5"
              (keydown.escape)="menuOpen.set(false)"
            >
              <a
                role="menuitem"
                class="block rounded-xl px-3 py-2 text-sm hover:bg-black/5"
                [href]="'https://github.com/' + user.username"
                target="_blank"
                rel="noopener"
              >
                Meu perfil no GitHub
              </a>
              <button
                role="menuitem"
                type="button"
                class="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-black/5"
                (click)="signOut()"
              >
                Sair
              </button>
            </div>
          }
        </div>
      } @else {
        <button
          type="button"
          class="glass rounded-full px-4 py-2.5 text-sm font-semibold"
          (click)="auth.signIn()"
        >
          Entrar com GitHub
        </button>
      }
    </div>
  `,
  styles: `
    .christmas-on {
      background: #1f6b3a;
      color: #ffffff;
      border-color: #ffd86b;
    }
    :host-context([data-hud='dark']) .brand-accent {
      color: #ff9b7a;
    }
  `,
})
export class TopBar {
  protected readonly store = inject(CityStore);
  protected readonly auth = inject(AuthService);
  protected readonly audio = inject(CityAudioService);
  private readonly router = inject(Router);

  protected readonly menuOpen = signal(false);
  protected readonly connectionLabel = computed(() => CONNECTION_LABEL[this.store.connection()]);
  protected readonly dotClass = computed(() => {
    switch (this.store.connection()) {
      case 'live':
        return 'bg-emerald-500 shadow-[0_0_0_3px_rgb(16_185_129/0.25)]';
      case 'offline':
        return 'bg-red-500';
      default:
        return 'bg-amber-400 animate-pulse';
    }
  });

  protected async signOut(): Promise<void> {
    this.menuOpen.set(false);
    this.store.disconnect();
    await this.auth.signOut();
    await this.router.navigateByUrl('/login');
  }
}
