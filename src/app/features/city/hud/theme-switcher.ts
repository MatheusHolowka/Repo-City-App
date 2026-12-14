import { Component, inject } from '@angular/core';
import { CityStore } from '../data/city.store';
import type { CityTheme } from '../data/city.models';

const OPTIONS: readonly { value: CityTheme; label: string; icon: string }[] = [
  {
    value: 'day',
    label: 'Dia',
    icon: 'M12 4V2m0 20v-2m8-8h2M2 12h2m13.66-5.66 1.41-1.41M4.93 19.07l1.41-1.41m0-11.32L4.93 4.93m14.14 14.14-1.41-1.41M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
  },
  {
    value: 'sunset',
    label: 'Pôr do sol',
    icon: 'M3 18h18M5 21h14M12 3v3m-6.36.64 1.42 1.42M2 13h2m16 0h2m-3.06-5.94-1.42 1.42M7 18a5 5 0 0 1 10 0',
  },
  { value: 'night', label: 'Noite', icon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z' },
];

/** Dia / Pôr do Sol / Noite, as a radio group. */
@Component({
  selector: 'app-theme-switcher',
  template: `
    <div
      role="radiogroup"
      aria-label="Iluminação da cidade"
      class="glass flex gap-1 rounded-full p-1"
    >
      @for (option of options; track option.value) {
        <button
          type="button"
          role="radio"
          [attr.aria-label]="option.label"
          class="flex min-h-8 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition sm:px-3"
          [class]="
            store.theme() === option.value
              ? 'bg-ink text-white shadow-sm theme-on'
              : 'hover:bg-black/5 theme-off'
          "
          [attr.aria-checked]="store.theme() === option.value"
          [attr.tabindex]="store.theme() === option.value ? 0 : -1"
          (click)="store.setTheme(option.value)"
          (keydown)="onKey($event, $index)"
        >
          <svg
            viewBox="0 0 24 24"
            class="size-4 fill-none stroke-current stroke-2"
            aria-hidden="true"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path [attr.d]="option.icon" />
          </svg>
          <span class="sr-only whitespace-nowrap sm:not-sr-only">{{ option.label }}</span>
        </button>
      }
    </div>
  `,
  styles: `
    :host-context([data-hud='dark']) .theme-on {
      background: #eef2fb;
      color: #0d1328;
    }
    :host-context([data-hud='dark']) .theme-off:hover {
      background: rgb(255 255 255 / 0.1);
    }
  `,
})
export class ThemeSwitcher {
  protected readonly store = inject(CityStore);
  protected readonly options = OPTIONS;

  /** Arrow keys move the choice, as a radio group should. */
  protected onKey(event: KeyboardEvent, index: number): void {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + OPTIONS.length) % OPTIONS.length;
    this.store.setTheme(OPTIONS[next].value);
    const group = (event.currentTarget as HTMLElement).parentElement;
    (group?.children[next] as HTMLElement | undefined)?.focus();
  }
}
