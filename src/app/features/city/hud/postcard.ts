import { Component, DOCUMENT, inject, input, output, signal } from '@angular/core';
import type { Census, CityTheme } from '../data/city.models';

export interface PostcardInfo {
  census: Census | null;
  theme: CityTheme;
  date: Date;
}

const THEME_NAME: Record<CityTheme, string> = {
  day: 'de dia',
  sunset: 'ao pôr do sol',
  night: 'à noite',
};

/** Frames a shot of the city as a postcard: paper border, title, census and a stamp. */
export function composePostcard(
  doc: Document,
  shot: HTMLCanvasElement,
  info: PostcardInfo,
): HTMLCanvasElement {
  const scale = shot.width / 1600 > 1 ? shot.width / 1600 : 1;
  const pad = Math.round(48 * scale);
  const caption = Math.round(150 * scale);
  const canvas = doc.createElement('canvas');
  canvas.width = shot.width + pad * 2;
  canvas.height = shot.height + pad * 2 + caption;
  const g = canvas.getContext('2d');
  if (!g) return shot;

  // Paper.
  g.fillStyle = '#f6f1e6';
  g.fillRect(0, 0, canvas.width, canvas.height);

  // Photo with rounded corners and a soft shadow.
  const radius = 18 * scale;
  g.save();
  g.shadowColor = 'rgba(40, 30, 20, 0.25)';
  g.shadowBlur = 30 * scale;
  g.shadowOffsetY = 10 * scale;
  g.beginPath();
  g.roundRect(pad, pad, shot.width, shot.height, radius);
  g.fillStyle = '#ddd';
  g.fill();
  g.restore();
  g.save();
  g.beginPath();
  g.roundRect(pad, pad, shot.width, shot.height, radius);
  g.clip();
  g.drawImage(shot, pad, pad);
  g.restore();

  // Caption: title on the left, numbers on the right.
  const baseline = pad + shot.height + caption * 0.58;
  g.fillStyle = '#17202b';
  g.font = `${Math.round(64 * scale)}px "Instrument Serif", Georgia, serif`;
  g.fillText('Repo', pad, baseline);
  const repoWidth = g.measureText('Repo').width;
  g.fillStyle = '#c8684a';
  g.font = `italic ${Math.round(64 * scale)}px "Instrument Serif", Georgia, serif`;
  g.fillText('City', pad + repoWidth, baseline);

  const date = info.date.toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  g.fillStyle = '#3d4a59';
  g.font = `500 ${Math.round(20 * scale)}px Manrope, system-ui, sans-serif`;
  g.fillText(`Saudações da cidade ${THEME_NAME[info.theme]} · ${date}`, pad, baseline + 34 * scale);

  if (info.census) {
    const c = info.census;
    const fmt = new Intl.NumberFormat('pt-BR');
    const lines = [
      `${fmt.format(c.plots)} imóveis · ${fmt.format(c.occupants)} moradores`,
      `${fmt.format(c.totalCommits)} commits · ${fmt.format(c.totalStars)} estrelas`,
    ];
    g.textAlign = 'right';
    g.fillStyle = '#17202b';
    g.font = `600 ${Math.round(22 * scale)}px Manrope, system-ui, sans-serif`;
    g.fillText(lines[0], canvas.width - pad, baseline - 8 * scale);
    g.fillStyle = '#3d4a59';
    g.fillText(lines[1], canvas.width - pad, baseline + 26 * scale);
    g.textAlign = 'left';
  }

  // Stamp in the photo's corner.
  const r = 58 * scale;
  const cx = pad + shot.width - r - 24 * scale;
  const cy = pad + r + 24 * scale;
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.18);
  g.strokeStyle = 'rgba(200, 104, 74, 0.9)';
  g.lineWidth = 3 * scale;
  g.setLineDash([6 * scale, 4 * scale]);
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.beginPath();
  g.arc(0, 0, r - 9 * scale, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(200, 104, 74, 0.95)';
  g.textAlign = 'center';
  g.font = `700 ${Math.round(13 * scale)}px Manrope, system-ui, sans-serif`;
  g.fillText('CIDADE VIVA', 0, -6 * scale);
  g.font = `italic ${Math.round(22 * scale)}px "Instrument Serif", Georgia, serif`;
  g.fillText('GitHub', 0, 18 * scale);
  g.restore();
  return canvas;
}

/** The bar shown in postcard mode: capture and download, or leave. */
@Component({
  selector: 'app-postcard-bar',
  template: `
    <div
      class="glass flex flex-wrap items-center gap-3 rounded-full py-2 pr-2 pl-5"
      role="region"
      aria-label="Modo cartão-postal"
    >
      <p class="text-sm font-semibold">Enquadre a cidade e capture o cartão-postal.</p>
      <button
        type="button"
        class="rounded-full bg-clay px-4 py-2 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-60"
        [disabled]="busy()"
        (click)="capture()"
      >
        {{ busy() ? 'Revelando…' : 'Capturar PNG' }}
      </button>
      <button
        type="button"
        class="rounded-full px-4 py-2 text-sm font-semibold hover:bg-black/5"
        (click)="closed.emit()"
      >
        Sair
      </button>
      <span class="sr-only" role="status">{{ status() }}</span>
    </div>
  `,
})
export class PostcardBar {
  private readonly document = inject(DOCUMENT);

  /** Renders the current view (provided by the page, from the 3D viewport). */
  readonly shoot = input.required<() => HTMLCanvasElement | null>();
  readonly info = input.required<PostcardInfo>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly status = signal('');

  protected async capture(): Promise<void> {
    const shot = this.shoot()();
    if (!shot) return;
    this.busy.set(true);
    try {
      await this.document.fonts?.ready;
      const card = composePostcard(this.document, shot, this.info());
      const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, 'image/png'));
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = this.document.createElement('a');
      link.href = url;
      link.download = `repocity-${this.info().date.toISOString().slice(0, 10)}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      this.status.set('Cartão-postal baixado.');
    } finally {
      this.busy.set(false);
    }
  }
}
