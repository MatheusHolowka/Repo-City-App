import { Service, signal } from '@angular/core';

export type SidePanel = 'feed' | 'census';

/** UI-only state of the city page, shared by the HUD pieces. */
@Service()
export class CityUiState {
  readonly pickerOpen = signal(false);
  /** The left dock: Diário de Obras or Censo (null = closed). */
  readonly panel = signal<SidePanel | null>('feed');
  /** Raio-X de Colaboração. */
  readonly xray = signal(false);
  /** Cartão-postal: HUD hidden, framing the shot. */
  readonly postcard = signal(false);

  togglePanel(panel: SidePanel): void {
    this.panel.update((current) => (current === panel ? null : panel));
  }
}
