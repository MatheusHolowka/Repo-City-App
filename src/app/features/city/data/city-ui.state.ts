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
  /** The building shown cut away, from the inside (only while it is selected). */
  readonly interiorPlotId = signal<number | null>(null);

  toggleInterior(plotId: number): void {
    this.interiorPlotId.update((current) => (current === plotId ? null : plotId));
  }

  togglePanel(panel: SidePanel): void {
    this.panel.update((current) => (current === panel ? null : panel));
  }
}
