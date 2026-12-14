import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { readApiError } from '../../../core/api/api-error';
import { CityApiService } from '../data/city-api.service';
import type { GithubRepoListItem } from '../data/city.models';
import { CityStore } from '../data/city.store';
import { CityUiState } from '../data/city-ui.state';
import { BuildRepoForm } from './build-repo-form';
import { matchesQuery, repoStatus, sortRepos, type RepoStatus } from './repo-status';

const STATUS_LABEL: Record<Exclude<RepoStatus, 'buildable'>, string> = {
  mine: 'Já na cidade',
  taken: 'Construído por outra pessoa',
  private: 'Privado',
  no_permission: 'Sem permissão de escrita',
};

/** "Construir repositório": the user's real GitHub repositories, in a modal dialog. */
@Component({
  selector: 'app-repo-picker',
  imports: [DecimalPipe, BuildRepoForm],
  template: `
    <dialog
      #dialog
      class="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(40rem,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-[#f7f8f5] p-0 text-ink shadow-2xl backdrop:bg-[#0d1328]/45 backdrop:backdrop-blur-sm"
      aria-labelledby="picker-title"
      (close)="ui.pickerOpen.set(false)"
    >
      <div class="flex max-h-[inherit] flex-col">
        <header class="flex items-start gap-4 border-b border-ink/10 px-6 pt-6 pb-4">
          <div class="flex-1">
            <h2 id="picker-title" class="font-display text-3xl leading-tight">
              Construir na cidade
            </h2>
            <p class="mt-1 text-sm text-ink-soft">
              Seus repositórios públicos onde você tem permissão de escrita viram imóveis.
            </p>
          </div>
          <button
            type="button"
            class="rounded-full p-2 hover:bg-black/5"
            aria-label="Fechar"
            (click)="close()"
          >
            <svg viewBox="0 0 24 24" class="size-5 stroke-current stroke-2" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>

        <div class="flex flex-wrap items-center gap-2 px-6 pt-4">
          <label for="repo-search" class="sr-only">Buscar repositórios</label>
          <input
            id="repo-search"
            type="search"
            placeholder="Buscar por nome, descrição ou linguagem"
            class="min-w-0 flex-1 rounded-xl border border-ink/15 bg-white px-3 py-2.5 text-sm placeholder:text-ink-muted"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
          />
          <div
            role="group"
            aria-label="Filtro"
            class="flex rounded-xl bg-black/5 p-1 text-xs font-semibold"
          >
            <button
              type="button"
              class="rounded-lg px-3 py-1.5"
              [class.bg-white]="onlyBuildable()"
              [class.shadow-sm]="onlyBuildable()"
              [attr.aria-pressed]="onlyBuildable()"
              (click)="onlyBuildable.set(true)"
            >
              Disponíveis
            </button>
            <button
              type="button"
              class="rounded-lg px-3 py-1.5"
              [class.bg-white]="!onlyBuildable()"
              [class.shadow-sm]="!onlyBuildable()"
              [attr.aria-pressed]="!onlyBuildable()"
              (click)="onlyBuildable.set(false)"
            >
              Todos
            </button>
          </div>
        </div>

        <div
          class="min-h-40 flex-1 overflow-y-auto px-6 py-4"
          aria-live="polite"
          [attr.aria-busy]="loading()"
        >
          @if (loading()) {
            <ul class="space-y-2" aria-label="Carregando repositórios">
              @for (i of skeleton; track i) {
                <li class="h-16 animate-pulse rounded-2xl bg-black/5"></li>
              }
            </ul>
          } @else if (loadError(); as error) {
            <div class="rounded-2xl border border-clay/30 bg-white p-4 text-sm" role="alert">
              <p>{{ error }}</p>
              <button
                type="button"
                class="mt-3 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white"
                (click)="load()"
              >
                Tentar de novo
              </button>
            </div>
          } @else {
            <p class="mb-2 text-xs text-ink-muted">
              {{ visible().length }} de {{ repos().length }} repositórios
            </p>
            <ul class="space-y-2">
              @for (repo of visible(); track repo.githubRepoId) {
                @let status = statusOf(repo);
                <li
                  class="flex items-center gap-3 rounded-2xl border border-ink/10 bg-white px-4 py-3"
                >
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-bold">{{ repo.fullName }}</p>
                    @if (repo.description) {
                      <p class="truncate text-xs text-ink-soft">{{ repo.description }}</p>
                    }
                    <p class="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-muted">
                      @if (repo.primaryLanguage) {
                        <span>{{ repo.primaryLanguage }}</span>
                      }
                      <span>★ {{ repo.starsCount | number }}</span>
                      <span>⑂ {{ repo.forksCount | number }}</span>
                      @if (repo.isFork) {
                        <span>fork</span>
                      }
                      @if (repo.isArchived) {
                        <span>arquivado</span>
                      }
                    </p>
                  </div>
                  @switch (status) {
                    @case ('buildable') {
                      <button
                        type="button"
                        class="shrink-0 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0b121b] disabled:cursor-wait disabled:opacity-60"
                        [disabled]="building() !== null"
                        [attr.aria-label]="'Construir ' + repo.fullName"
                        (click)="build(repo)"
                      >
                        {{ building() === repo.githubRepoId ? 'Construindo…' : 'Construir' }}
                      </button>
                    }
                    @case ('mine') {
                      <button
                        type="button"
                        class="shrink-0 rounded-xl border border-ink/20 px-3.5 py-2 text-xs font-semibold"
                        [attr.aria-label]="'Ver ' + repo.fullName + ' na cidade'"
                        (click)="visit(repo)"
                      >
                        Ver na cidade
                      </button>
                    }
                    @default {
                      <span
                        class="shrink-0 rounded-lg bg-black/5 px-2.5 py-1 text-xs font-semibold text-ink-soft"
                        >{{ label(status) }}</span
                      >
                    }
                  }
                </li>
              } @empty {
                <li class="rounded-2xl bg-black/5 p-4 text-sm text-ink-soft">
                  Nenhum repositório {{ onlyBuildable() ? 'disponível ' : '' }}encontrado.
                </li>
              }
            </ul>
          }
          @if (buildError(); as message) {
            <p class="mt-3 text-sm font-semibold text-[#a3341a]" role="alert">{{ message }}</p>
          }
        </div>

        <details class="border-t border-ink/10 px-6 py-4 text-sm">
          <summary class="cursor-pointer font-semibold">
            Repositório de uma organização? Informe pelo nome
          </summary>
          <div class="mt-3"><app-build-repo-form (built)="close()" /></div>
        </details>
      </div>
    </dialog>
  `,
})
export class RepoPicker {
  private readonly api = inject(CityApiService);
  private readonly store = inject(CityStore);
  protected readonly ui = inject(CityUiState);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly repos = signal<GithubRepoListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly buildError = signal<string | null>(null);
  protected readonly building = signal<number | null>(null);
  protected readonly query = signal('');
  protected readonly onlyBuildable = signal(true);
  protected readonly skeleton = [0, 1, 2, 3];

  protected readonly visible = computed(() =>
    sortRepos(this.repos()).filter(
      (r) =>
        matchesQuery(r, this.query()) && (!this.onlyBuildable() || repoStatus(r) === 'buildable'),
    ),
  );

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.ui.pickerOpen() && !dialog.open) {
        dialog.showModal();
        this.buildError.set(null);
        void this.load();
      } else if (!this.ui.pickerOpen() && dialog.open) {
        dialog.close();
      }
    });
  }

  protected statusOf(repo: GithubRepoListItem): RepoStatus {
    return repoStatus(repo);
  }

  protected label(status: RepoStatus): string {
    return status === 'buildable' ? '' : STATUS_LABEL[status];
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const repos = await this.api.myRepos();
      this.repos.set(repos);
      // Nothing buildable yet: show everything so the reasons are visible.
      if (!repos.some((r) => repoStatus(r) === 'buildable')) this.onlyBuildable.set(false);
    } catch (error) {
      this.loadError.set(readApiError(error).message);
    } finally {
      this.loading.set(false);
    }
  }

  protected async build(repo: GithubRepoListItem): Promise<void> {
    this.building.set(repo.githubRepoId);
    this.buildError.set(null);
    try {
      const { plot, event } = await this.api.createPlot(repo.fullName);
      this.store.applyLocal({ kind: 'plot', reason: 'created', plot });
      this.store.applyLocal({ kind: 'activity', event });
      this.store.select(plot.id);
      this.close();
    } catch (error) {
      this.buildError.set(readApiError(error).message);
    } finally {
      this.building.set(null);
    }
  }

  protected visit(repo: GithubRepoListItem): void {
    if (repo.plot) this.store.select(repo.plot.id);
    this.close();
  }

  protected close(): void {
    this.ui.pickerOpen.set(false);
  }
}
