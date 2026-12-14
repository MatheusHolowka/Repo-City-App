import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { siGithub } from 'simple-icons';
import { readApiError } from '../../../core/api/api-error';
import { CityApiService } from '../data/city-api.service';
import { TIER_LABELS, TIER_ORDER, type Plot } from '../data/city.models';
import { CityStore } from '../data/city.store';
import { vitalityOf } from '../scene/vitality';
import { interiorPlan } from '../scene/interior-plan';
import { CityUiState } from '../data/city-ui.state';
import { EVENT_META, avatar, compactNumber, relativeTime } from './format';
import { LanguageBadge, languageIcon, luminance } from './language-badge';

const VITALITY = {
  hot: { label: 'Ativo', hint: 'commits nos últimos 7 dias', dot: 'bg-emerald-500' },
  warm: { label: 'Morno', hint: 'último commit entre 8 e 60 dias', dot: 'bg-amber-400' },
  dormant: { label: 'Adormecido', hint: 'sem commits há mais de 60 dias', dot: 'bg-slate-400' },
} as const;

/**
 * The building inspector: tier and score with the weight of each metric,
 * real metrics, people, the lot's own log, and the owner's actions.
 */
@Component({
  selector: 'app-inspector',
  imports: [DecimalPipe, LanguageBadge],
  host: { '(keydown.escape)': 'close()' },
  template: `
    @let p = plot();
    <aside
      class="glass flex max-h-full w-full flex-col overflow-hidden rounded-3xl sm:w-[24rem]"
      aria-labelledby="inspector-title"
    >
      <header class="flex items-start gap-3 px-5 pt-5">
        @if (ownerAvatar(); as src) {
          <img
            [src]="src"
            alt=""
            width="40"
            height="40"
            class="size-10 rounded-full ring-2 ring-white/70"
          />
        }
        <div class="min-w-0 flex-1">
          <p class="text-xs font-semibold tracking-wide uppercase opacity-80">
            {{ tierLabel() }} · nível {{ tierIndex() + 1 }} de 6
          </p>
          <h2 id="inspector-title" class="mt-0.5 truncate text-lg font-bold">
            <a
              [href]="p.htmlUrl"
              target="_blank"
              rel="noopener"
              class="underline-offset-2 hover:underline"
              >{{ p.fullName }}</a
            >
          </h2>
          <p class="mt-1 flex flex-wrap items-center gap-x-2 text-xs opacity-85">
            <span class="inline-flex items-center gap-1" [title]="vitality().hint">
              <span class="size-2 rounded-full" [class]="vitality().dot" aria-hidden="true"></span>
              {{ vitality().label }}
            </span>
            <span>de {{ p.owner.username }}{{ p.isMine ? ' (você)' : '' }}</span>
          </p>
        </div>
        <button
          type="button"
          class="-mt-1 -mr-1 rounded-full p-2 hover:bg-black/5"
          aria-label="Fechar inspetor"
          (click)="close()"
        >
          <svg viewBox="0 0 24 24" class="size-4 stroke-current stroke-2" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      <div class="mt-4 flex-1 space-y-5 overflow-y-auto px-5 pb-5">
        <!-- The main technology: its badge, and its logo behind the card -->
        <div class="tech-card relative isolate overflow-hidden rounded-2xl p-4">
          @if (languageLogo(); as logo) {
            <svg
              viewBox="0 0 24 24"
              class="pointer-events-none absolute -top-5 -right-6 -z-10 size-40 rotate-[-12deg] opacity-[0.13]"
              [style.fill]="watermarkColor()"
              aria-hidden="true"
            >
              <path [attr.d]="logo.path" />
            </svg>
          }
          @if (p.primaryLanguage) {
            <p class="mb-3">
              <span class="sr-only">Linguagem principal: </span>
              <app-language-badge [language]="p.primaryLanguage" [color]="p.primaryLanguageColor" />
            </p>
          }
          @if (p.description) {
            <p class="text-sm leading-relaxed opacity-90">{{ p.description }}</p>
          }

          <!-- On GitHub: the repository, and the person who built it here -->
          <nav class="mt-4 grid grid-cols-2 gap-2" aria-label="Abrir no GitHub">
            <a
              [href]="p.htmlUrl"
              target="_blank"
              rel="noopener"
              class="inside-button flex min-w-0 items-center justify-center gap-2 rounded-xl border border-black/15 px-3 py-2.5 text-sm font-semibold transition hover:bg-black/5"
            >
              <svg viewBox="0 0 24 24" class="size-4 shrink-0 fill-current" aria-hidden="true">
                <path [attr.d]="githubPath" />
              </svg>
              <span class="truncate">Repositório</span>
              <span class="sr-only">&ngsp;(abre em nova aba)</span>
            </a>
            <a
              [href]="'https://github.com/' + p.owner.username"
              target="_blank"
              rel="noopener"
              class="inside-button flex min-w-0 items-center justify-center gap-2 rounded-xl border border-black/15 px-3 py-2.5 text-sm font-semibold transition hover:bg-black/5"
              [title]="'Perfil de ' + p.owner.username + ' no GitHub'"
            >
              @if (ownerAvatar(); as src) {
                <img
                  [src]="src"
                  alt=""
                  width="20"
                  height="20"
                  class="size-5 shrink-0 rounded-full"
                />
              }
              <span class="truncate">Perfil</span>
              <span class="sr-only">&ngsp;de {{ p.owner.username }} (abre em nova aba)</span>
            </a>
          </nav>

          <!-- Inside view -->
          <section class="mt-2" aria-labelledby="inside-title">
            <button
              type="button"
              class="flex w-full items-center justify-center gap-2 rounded-xl border border-black/15 px-3 py-2.5 text-sm font-semibold transition hover:bg-black/5 inside-button"
              [attr.aria-pressed]="inside()"
              (click)="ui.toggleInterior(p.id)"
            >
              <svg
                viewBox="0 0 24 24"
                class="size-4 fill-none stroke-current stroke-2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M3 10.5 12 4l9 6.5V20H3z" />
                <path d="M9 20v-6h6v6" />
              </svg>
              {{ inside() ? 'Ver por fora' : 'Ver por dentro' }}
            </button>
            <p class="mt-1.5 text-center text-xs opacity-80">
              Dica: clique de novo no prédio para entrar ou sair.
            </p>
            @if (inside()) {
              <h3
                id="inside-title"
                class="mt-4 text-xs font-bold tracking-wide uppercase opacity-80"
              >
                Lá dentro
              </h3>
              <p class="mt-1 text-xs opacity-85">{{ floorsText() }}</p>
              <ul class="mt-2 space-y-1.5 text-sm">
                @for (fact of insidePlan().facts; track fact.label) {
                  <li>
                    <strong class="font-semibold">{{ fact.label }}</strong>
                    <span class="block text-xs opacity-80">{{ fact.source }}</span>
                  </li>
                }
              </ul>
            } @else {
              <h3 id="inside-title" class="sr-only">Interior</h3>
            }
          </section>
        </div>

        <!-- Score and progress -->
        <section aria-labelledby="score-title">
          <h3 id="score-title" class="sr-only">Pontuação</h3>
          <div class="flex items-baseline justify-between">
            <p>
              <strong class="text-3xl">{{ p.cityScore | number: '1.0-0' }}</strong>
              <span class="text-sm">/ 1000 pts</span>
            </p>
            @if (p.progress.nextTier; as next) {
              <p class="text-right text-xs opacity-85">
                faltam <strong>{{ p.progress.pointsToNext | number: '1.0-0' }}</strong><br />para
                {{ next.label }}
              </p>
            } @else {
              <p class="text-xs font-semibold">Tier máximo</p>
            }
          </div>
          <div class="mt-2 flex gap-1" aria-hidden="true">
            @for (tier of tiers; track tier; let i = $index) {
              <span
                class="h-1.5 flex-1 rounded-full"
                [class]="i <= tierIndex() ? 'bg-clay' : 'bg-black/10'"
              ></span>
            }
          </div>
          <div
            class="mt-2 h-2 overflow-hidden rounded-full bg-black/10"
            role="progressbar"
            aria-label="Progresso até o próximo tier"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="progress()"
          >
            <div
              class="h-full rounded-full bg-clay transition-[width] duration-700"
              [style.width.%]="progress()"
            ></div>
          </div>
        </section>

        <!-- How the score is made -->
        <section aria-labelledby="weights-title">
          <h3 id="weights-title" class="text-xs font-bold tracking-wide uppercase opacity-80">
            Como a pontuação é formada
          </h3>
          @if (detail.value(); as d) {
            <ul class="mt-2 space-y-2">
              @for (item of d.scoreBreakdown; track item.metric) {
                <li>
                  <div class="flex justify-between text-xs">
                    <span
                      ><strong>{{ item.label }}</strong> · peso
                      {{ item.weight * 100 | number: '1.0-0' }}%</span
                    >
                    <span
                      >{{ item.points | number: '1.0-0' }} /
                      {{ item.weight * 1000 | number: '1.0-0' }}</span
                    >
                  </div>
                  <div
                    class="mt-1 h-1.5 overflow-hidden rounded-full bg-black/10"
                    aria-hidden="true"
                  >
                    <div
                      class="h-full rounded-full bg-ink/70 weight-bar"
                      [style.width.%]="(item.points / (item.weight * 1000)) * 100"
                    ></div>
                  </div>
                  <p class="mt-0.5 text-[0.7rem] opacity-80">
                    {{ compact(item.value) }} de referência {{ compact(item.reference) }} (escala
                    logarítmica)
                  </p>
                </li>
              }
            </ul>
          } @else if (detail.isLoading()) {
            <div
              class="mt-2 h-28 animate-pulse rounded-xl bg-black/5"
              aria-label="Carregando"
            ></div>
          }
        </section>

        <!-- Metrics -->
        <section aria-labelledby="metrics-title">
          <h3 id="metrics-title" class="text-xs font-bold tracking-wide uppercase opacity-80">
            Métricas reais
          </h3>
          <dl class="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
            @for (m of metrics(); track m.label) {
              <div class="rounded-xl bg-black/5 px-1 py-2">
                <dt class="opacity-80">{{ m.label }}</dt>
                <dd class="text-sm font-bold">{{ m.value }}</dd>
              </div>
            }
          </dl>
          @if (p.latestReleaseTag) {
            <p class="mt-2 text-xs">
              ⚑ Última versão: <strong>{{ p.latestReleaseTag }}</strong>
            </p>
          }
          @if (p.lastCommit; as c) {
            <p class="mt-1 text-xs">
              Último commit {{ rel(c.committedAt) }}
              @if (c.author) {
                por <strong>{{ c.author }}</strong>
              }
              @if (c.message) {
                : <span class="italic">“{{ firstLine(c.message) }}”</span>
              }
            </p>
          }
        </section>

        @if (p.topContributors.length) {
          <section aria-labelledby="people-title">
            <h3 id="people-title" class="text-xs font-bold tracking-wide uppercase opacity-80">
              Quem constrói
            </h3>
            <ul class="mt-2 flex flex-wrap gap-2">
              @for (person of p.topContributors; track person.login) {
                <li>
                  <a
                    [href]="person.htmlUrl ?? 'https://github.com/' + person.login"
                    target="_blank"
                    rel="noopener"
                    class="flex items-center gap-1.5 rounded-full bg-black/5 py-1 pr-2.5 pl-1 text-xs hover:bg-black/10"
                  >
                    @if (avatarOf(person.avatarUrl); as src) {
                      <img
                        [src]="src"
                        alt=""
                        width="22"
                        height="22"
                        class="size-[22px] rounded-full"
                      />
                    }
                    <span class="font-semibold">{{ person.login }}</span>
                    <span class="opacity-80">{{ person.contributions | number }}</span>
                  </a>
                </li>
              }
            </ul>
          </section>
        }

        <!-- This lot's log -->
        <section aria-labelledby="log-title">
          <h3 id="log-title" class="text-xs font-bold tracking-wide uppercase opacity-80">
            Diário deste imóvel
          </h3>
          @if (detail.value(); as d) {
            <ol class="mt-2 space-y-2">
              @for (event of d.recentEvents; track event.id) {
                <li class="flex gap-2 text-xs">
                  <span
                    class="grid size-6 shrink-0 place-items-center rounded-full text-white"
                    [style.background]="meta(event.type).tone"
                    aria-hidden="true"
                    >{{ meta(event.type).icon }}</span
                  >
                  <span class="min-w-0">
                    <span class="block">{{ event.summary }}</span>
                    <span class="opacity-80">{{ rel(event.createdAt) }}</span>
                  </span>
                </li>
              } @empty {
                <li class="text-xs opacity-80">Nada registrado ainda.</li>
              }
            </ol>
          } @else if (detail.error()) {
            <p class="mt-2 text-xs" role="alert">Não foi possível carregar o diário.</p>
          }
        </section>

        @if (p.isMine) {
          <section aria-labelledby="actions-title" class="border-t border-black/10 pt-4">
            <h3 id="actions-title" class="sr-only">Ações do dono</h3>
            <p class="text-xs opacity-80">
              Última leitura do GitHub: {{ rel(p.lastSyncedAt) }}. A cidade também confere seus
              commits sozinha.
            </p>
            <div class="mt-3 flex gap-2">
              <button
                type="button"
                class="flex-1 rounded-xl bg-ink px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0b121b] disabled:cursor-wait disabled:opacity-60 sync-button"
                [disabled]="syncing()"
                (click)="sync()"
              >
                {{ syncing() ? 'Sincronizando…' : 'Sincronizar agora' }}
              </button>
              <button
                type="button"
                class="rounded-xl border border-[#a3341a]/40 px-3 py-2.5 text-sm font-semibold text-[#a3341a] hover:bg-[#a3341a]/10 demolish-button"
                (click)="askDemolish()"
              >
                Demolir
              </button>
            </div>
            <p class="mt-2 min-h-4 text-xs font-semibold" role="status">{{ message() }}</p>
          </section>
        }
      </div>
    </aside>

    <dialog
      #confirm
      role="alertdialog"
      aria-labelledby="demolish-title"
      aria-describedby="demolish-desc"
      class="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl bg-[#f7f8f5] p-6 text-ink shadow-2xl backdrop:bg-[#0d1328]/45"
    >
      <h2 id="demolish-title" class="font-display text-2xl">Demolir {{ p.repoName }}?</h2>
      <p id="demolish-desc" class="mt-2 text-sm text-ink-soft">
        O prédio vira poeira e o lote fica livre para outro morador. O repositório no GitHub não é
        tocado, e você pode construí-lo de novo depois.
      </p>
      <div class="mt-5 flex justify-end gap-2">
        <button
          type="button"
          class="rounded-xl px-4 py-2 text-sm font-semibold hover:bg-black/5"
          (click)="confirmDialog().nativeElement.close()"
          autofocus
        >
          Cancelar
        </button>
        <button
          type="button"
          class="rounded-xl bg-[#a3341a] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          [disabled]="demolishing()"
          (click)="demolish()"
        >
          {{ demolishing() ? 'Demolindo…' : 'Demolir' }}
        </button>
      </div>
    </dialog>
  `,
  styles: `
    :host-context([data-hud='dark']) .weight-bar {
      background: #eef2fb;
    }
    .tech-card {
      background: rgb(255 255 255 / 0.38);
      box-shadow: inset 0 0 0 1px rgb(23 32 43 / 0.08);
    }
    :host-context([data-hud='dark']) .tech-card {
      background: rgb(255 255 255 / 0.05);
      box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1);
    }
    :host-context([data-hud='dark']) .inside-button {
      border-color: rgb(255 255 255 / 0.25);
    }
    :host-context([data-hud='dark']) .sync-button {
      background: #eef2fb;
      color: #0d1328;
    }
    :host-context([data-hud='dark']) .demolish-button {
      color: #ffb4a1;
      border-color: rgb(255 180 161 / 0.5);
    }
  `,
})
export class Inspector {
  private readonly api = inject(CityApiService);
  private readonly store = inject(CityStore);
  protected readonly ui = inject(CityUiState);

  readonly plot = input.required<Plot>();
  readonly now = input.required<number>();

  protected readonly confirmDialog = viewChild.required<ElementRef<HTMLDialogElement>>('confirm');
  protected readonly tiers = TIER_ORDER;
  protected readonly syncing = signal(false);
  protected readonly demolishing = signal(false);
  /** Feedback of the last action, cleared when another building is shown. */
  protected readonly message = linkedSignal({
    source: () => this.plot().id,
    computation: () => '',
  });

  /** Detail with the score breakdown and this lot's log; reloads after every sync. */
  protected readonly detail = resource({
    params: () => ({ id: this.plot().id, synced: this.plot().lastSyncedAt }),
    loader: ({ params }) => this.api.plotDetail(params.id),
  });

  protected readonly tierLabel = computed(() => TIER_LABELS[this.plot().tier]);
  protected readonly tierIndex = computed(() => TIER_ORDER.indexOf(this.plot().tier));
  protected readonly progress = computed(() =>
    this.plot().progress.nextTier ? Math.round(this.plot().progress.progressToNext * 100) : 100,
  );
  protected readonly vitality = computed(() => VITALITY[vitalityOf(this.plot(), this.now())]);
  protected readonly inside = computed(() => this.ui.interiorPlotId() === this.plot().id);
  protected readonly insidePlan = computed(() =>
    interiorPlan(this.plot(), vitalityOf(this.plot(), this.now())),
  );
  protected readonly floorsText = computed(() => {
    const floors = this.insidePlan().floors;
    return `${floors.length === 1 ? '1 andar' : `${floors.length} andares`}: ${floors.map((f) => f.label).join(' · ')}`;
  });
  protected readonly githubPath = siGithub.path;
  protected readonly ownerAvatar = computed(() => avatar(this.plot().owner.avatarUrl, 80));
  protected readonly languageLogo = computed(() => languageIcon(this.plot().primaryLanguage));
  /** The logo in its brand color; a near-black brand follows the text color, to show on dark glass. */
  protected readonly watermarkColor = computed(() => {
    const logo = this.languageLogo();
    return logo && luminance(`#${logo.hex}`) > 0.04 ? `#${logo.hex}` : 'currentColor';
  });
  protected readonly metrics = computed(() => {
    const m = this.plot().metrics;
    return [
      { label: 'Commits', value: compactNumber(m.commitsCount) },
      { label: 'Linhas', value: compactNumber(m.estimatedLines) },
      { label: 'Pessoas', value: compactNumber(m.contributorsCount) },
      { label: 'Estrelas', value: compactNumber(m.starsCount) },
      { label: 'Forks', value: compactNumber(m.forksCount) },
      { label: 'PRs abertos', value: compactNumber(m.openPrsCount) },
    ];
  });

  protected rel(iso: string | null): string {
    return relativeTime(iso, this.now() || Date.now());
  }

  protected compact(value: number): string {
    return compactNumber(value);
  }

  protected meta(type: keyof typeof EVENT_META) {
    return EVENT_META[type];
  }

  protected avatarOf(url: string | null): string | null {
    return avatar(url, 44);
  }

  protected firstLine(message: string): string {
    const line = message.split('\n')[0];
    return line.length > 90 ? `${line.slice(0, 89)}…` : line;
  }

  protected close(): void {
    this.store.select(null);
  }

  protected async sync(): Promise<void> {
    this.syncing.set(true);
    this.message.set('');
    try {
      const result = await this.api.syncPlot(this.plot().id);
      this.store.applyLocal({ kind: 'plot', reason: 'synced', plot: result.plot });
      for (const event of result.events) this.store.applyLocal({ kind: 'activity', event });
      this.message.set(
        result.superseded
          ? 'Outra leitura terminou primeiro; a cidade já está em dia.'
          : result.events.length
            ? `Atualizado: ${result.events.length} novidade${result.events.length === 1 ? '' : 's'}.`
            : 'Tudo em dia: nenhuma mudança no GitHub.',
      );
    } catch (error) {
      const info = readApiError(error);
      this.message.set(
        info.resetAt
          ? `${info.message} Tente ${relativeTime(info.resetAt, Date.now())}.`
          : info.message,
      );
    } finally {
      this.syncing.set(false);
    }
  }

  protected askDemolish(): void {
    this.confirmDialog().nativeElement.showModal();
  }

  protected async demolish(): Promise<void> {
    const id = this.plot().id;
    this.demolishing.set(true);
    try {
      await this.api.deletePlot(id);
      this.confirmDialog().nativeElement.close();
      // The crater comes with the stream's echo.
      this.store.applyLocal({ kind: 'removed', plotId: id, ruin: null });
    } catch (error) {
      this.confirmDialog().nativeElement.close();
      this.message.set(readApiError(error).message);
    } finally {
      this.demolishing.set(false);
    }
  }
}
