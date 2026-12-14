import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

const ERRORS: Record<string, string> = {
  access_denied: 'Você cancelou a autorização no GitHub. Quando quiser, é só tentar de novo.',
  oauth_failed: 'Não conseguimos concluir o login com o GitHub. Tente novamente.',
  api_unreachable: 'A API da cidade está fora do ar. Confira se ela está rodando e tente de novo.',
};

@Component({
  selector: 'app-login-page',
  imports: [RouterLink],
  host: { class: 'relative block min-h-dvh overflow-hidden bg-[#e9eee8]' },
  styles: `
    .island {
      animation: float 9s ease-in-out infinite;
    }
    .window {
      animation: glow 5s ease-in-out infinite;
    }
    @keyframes float {
      0%,
      100% {
        transform: translateY(0);
      }
      50% {
        transform: translateY(-10px);
      }
    }
    @keyframes glow {
      0%,
      100% {
        opacity: 0.35;
      }
      50% {
        opacity: 1;
      }
    }
  `,
  template: `
    <div
      class="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_35%,#ffffff_0%,#e9eee8_45%,#d9e2dc_100%)]"
      aria-hidden="true"
    ></div>

    <main
      class="relative mx-auto grid min-h-dvh max-w-6xl items-center gap-12 px-6 py-16 md:grid-cols-[1fr_1.1fr] md:px-10"
    >
      <section class="max-w-md" aria-labelledby="login-title">
        <p class="mb-5 text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">
          Cidade compartilhada · dados reais do GitHub
        </p>
        <h1 id="login-title" class="font-display text-7xl leading-[0.95] text-ink md:text-8xl">
          Repo<span class="italic text-clay">City</span>
        </h1>
        <p class="mt-6 text-lg leading-relaxed text-ink-soft">
          Cada repositório vira um imóvel. Commits erguem andares, equipes viram torres, e a cidade
          inteira acompanha ao vivo.
        </p>

        @if (errorMessage(); as message) {
          <p
            role="alert"
            class="mt-8 rounded-xl border border-clay/30 bg-white/80 px-4 py-3 text-sm text-[#8a3b22]"
          >
            {{ message }}
          </p>
        }

        <button
          type="button"
          class="group mt-10 inline-flex items-center gap-3 rounded-full bg-ink px-7 py-4 text-base font-semibold text-white shadow-[0_18px_40px_-16px_rgb(23_32_43/0.7)] transition duration-300 ease-out-soft hover:-translate-y-0.5 hover:bg-[#0b121b] disabled:cursor-wait disabled:opacity-70"
          [disabled]="redirecting()"
          (click)="signIn()"
        >
          <svg viewBox="0 0 24 24" class="size-5 fill-current" aria-hidden="true">
            <path
              d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"
            />
          </svg>
          {{ redirecting() ? 'Abrindo o GitHub…' : 'Entrar com GitHub' }}
          <span aria-hidden="true" class="transition-transform group-hover:translate-x-1">→</span>
        </button>
        <p class="mt-4 text-sm text-ink-muted">
          Pedimos só leitura do seu perfil. Seu token fica criptografado no servidor.
        </p>
        <p class="mt-6 text-sm text-ink-soft">
          Só quer dar uma olhada?
          <a
            routerLink="/espiar"
            class="font-semibold text-ink underline decoration-clay decoration-2 underline-offset-4 hover:decoration-ink"
            >Espiar a cidade sem entrar</a
          >
        </p>
      </section>

      <figure class="relative hidden md:block" aria-hidden="true">
        <svg
          viewBox="0 0 560 520"
          class="island w-full drop-shadow-[0_40px_50px_rgb(40_60_50/0.25)]"
        >
          <!-- floating island: rock underside -->
          <path d="M60 300 L280 410 L500 300 L420 420 L300 500 L200 460 Z" fill="#8a7563" />
          <path d="M280 410 L500 300 L420 420 L300 500 Z" fill="#6e5c4d" />
          <!-- grass top -->
          <path d="M280 190 L500 300 L280 410 L60 300 Z" fill="#a9c68f" />
          <path d="M60 300 L280 410 L280 424 L60 314 Z" fill="#7f9f69" />
          <path d="M280 410 L500 300 L500 314 L280 424 Z" fill="#6d8b59" />
          <!-- roads -->
          <path d="M170 245 L390 355 L370 365 L150 255 Z" fill="#545c64" />
          <path d="M330 215 L170 295 L190 305 L350 225 Z" fill="#545c64" />
          <path d="M268 279 L282 286" stroke="#f4f1e8" stroke-width="2" />
          <!-- tower -->
          <path d="M300 170 L340 190 L340 330 L300 310 Z" fill="#dfe6ea" />
          <path d="M340 190 L380 170 L380 310 L340 330 Z" fill="#b9c5cc" />
          <path d="M300 170 L340 150 L380 170 L340 190 Z" fill="#f4f7f8" />
          <path d="M338 150 L340 110 L342 150 Z" fill="#c8684a" />
          @for (row of towerRows; track row) {
            <rect
              class="window"
              [attr.x]="346"
              [attr.y]="196 + row * 16"
              width="28"
              height="5"
              rx="1"
              fill="#ffd27a"
              [style.animation-delay.s]="row * 0.6"
            />
          }
          <!-- house -->
          <path d="M160 300 L200 320 L200 350 L160 330 Z" fill="#f2ece2" />
          <path d="M200 320 L230 305 L230 335 L200 350 Z" fill="#d9cfc0" />
          <path d="M155 298 L185 270 L233 304 L200 322 Z" fill="#c8684a" />
          <rect x="178" y="322" width="8" height="12" fill="#6b4f3a" transform="skewY(27)" />
          <!-- trees -->
          <circle cx="420" cy="290" r="16" fill="#5f7f4f" />
          <circle cx="440" cy="304" r="11" fill="#6f9160" />
          <circle cx="120" cy="300" r="13" fill="#5f7f4f" />
          <circle cx="250" cy="360" r="10" fill="#6f9160" />
          <!-- clouds -->
          <ellipse cx="90" cy="440" rx="60" ry="14" fill="#ffffff" opacity="0.8" />
          <ellipse cx="470" cy="470" rx="70" ry="16" fill="#ffffff" opacity="0.7" />
        </svg>
      </figure>
    </main>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);

  /** `?error=` from the OAuth callback (router input binding). */
  readonly error = input<string>();

  protected readonly redirecting = signal(false);
  protected readonly towerRows = [0, 1, 2, 3, 4, 5, 6];
  protected readonly errorMessage = computed(() => {
    const code = this.error();
    return code ? (ERRORS[code] ?? ERRORS['oauth_failed']) : null;
  });

  protected signIn(): void {
    this.redirecting.set(true);
    this.auth.signIn();
  }
}
