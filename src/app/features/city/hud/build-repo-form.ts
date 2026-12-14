import { Component, inject, output, signal } from '@angular/core';
import { FormField, FormRoot, form, required, validate } from '@angular/forms/signals';
import { readApiError } from '../../../core/api/api-error';
import { CityApiService } from '../data/city-api.service';
import { CityStore } from '../data/city.store';

const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

/** Accepts `owner/repo` or a github.com URL. */
export function normalizeRepo(input: string): string {
  const value = input
    .trim()
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
  const url = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+\/[^/\s#?]+)/i.exec(value);
  return url ? url[1] : value;
}

/**
 * Builds one of the user's public repositories. The full repository picker
 * comes later; this takes a name or a link.
 */
@Component({
  selector: 'app-build-repo-form',
  imports: [FormField, FormRoot],
  template: `
    <form [formRoot]="buildForm" class="flex flex-col gap-2">
      <label for="repo-name" class="text-sm font-semibold">Repositório do GitHub</label>
      <div class="flex gap-2">
        <input
          id="repo-name"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="dono/repositorio"
          aria-describedby="repo-hint repo-error"
          class="min-w-0 flex-1 rounded-xl border border-ink/15 bg-white/90 px-3 py-2.5 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-2"
          [formField]="buildForm.fullName"
          [attr.aria-invalid]="showErrors() ? 'true' : null"
        />
        <button
          type="submit"
          class="rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0b121b] disabled:cursor-wait disabled:opacity-60"
          [disabled]="buildForm().submitting()"
        >
          {{ buildForm().submitting() ? 'Construindo…' : 'Construir' }}
        </button>
      </div>
      <p id="repo-hint" class="text-xs opacity-80">
        Público, e você precisa ter permissão de escrita nele. Ex.:
        <span class="font-mono">vercel/next.js</span>
      </p>
      <p
        id="repo-error"
        class="dark-error min-h-4 text-xs font-semibold text-[#a3341a]"
        role="alert"
      >
        @if (showErrors()) {
          {{ buildForm.fullName().errors()[0]?.message }}
        } @else if (serverError(); as message) {
          {{ message }}
        }
      </p>
    </form>
  `,
  styles: `
    :host-context([data-hud='dark']) .dark-error {
      color: #ffb4a1;
    }
  `,
})
export class BuildRepoForm {
  private readonly api = inject(CityApiService);
  private readonly store = inject(CityStore);

  readonly built = output<number>();

  private readonly model = signal({ fullName: '' });
  protected readonly serverError = signal<string | null>(null);

  protected readonly buildForm = form(
    this.model,
    (path) => {
      required(path.fullName, { message: 'Informe o repositório, como dono/repositorio.' });
      validate(path.fullName, ({ value }) =>
        value() && !REPO.test(normalizeRepo(value()))
          ? {
              kind: 'repo_format',
              message: 'Use o formato dono/repositorio ou cole o link do GitHub.',
            }
          : undefined,
      );
    },
    {
      submission: {
        action: async (field) => {
          this.serverError.set(null);
          try {
            const { plot, event } = await this.api.createPlot(
              normalizeRepo(field.fullName().value()),
            );
            this.store.applyLocal({ kind: 'plot', reason: 'created', plot });
            this.store.applyLocal({ kind: 'activity', event });
            this.model.set({ fullName: '' });
            // Select here: the stream's echo may already have swapped this form out.
            this.store.select(plot.id);
            this.built.emit(plot.id);
          } catch (error) {
            this.serverError.set(readApiError(error).message);
          }
          return undefined;
        },
      },
    },
  );

  protected showErrors(): boolean {
    const field = this.buildForm.fullName();
    return field.touched() && field.invalid();
  }
}
