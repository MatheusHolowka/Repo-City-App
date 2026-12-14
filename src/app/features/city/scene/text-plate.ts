import { CanvasTexture, SRGBColorSpace } from 'three';

export interface PlateLine {
  text: string;
  /** Pixel size on the 512-wide canvas. */
  size: number;
  weight?: 400 | 600 | 700 | 800;
  color?: string;
}

/**
 * Text drawn once on a canvas, for a sign or a banner in the scene. Long lines
 * shrink to fit instead of being cut.
 */
export function textPlate(
  lines: readonly PlateLine[],
  options: { width?: number; height?: number; background: string; border?: string },
): CanvasTexture {
  const width = options.width ?? 512;
  const height = options.height ?? 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = options.background;
    g.fillRect(0, 0, width, height);
    if (options.border) {
      g.strokeStyle = options.border;
      g.lineWidth = 10;
      g.strokeRect(5, 5, width - 10, height - 10);
    }
    const total = lines.reduce((sum, l) => sum + l.size * 1.25, 0);
    let y = (height - total) / 2;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    for (const line of lines) {
      let size = line.size;
      const font = (s: number) => `${line.weight ?? 600} ${s}px system-ui, sans-serif`;
      g.font = font(size);
      while (size > 12 && g.measureText(line.text).width > width - 40) {
        size -= 2;
        g.font = font(size);
      }
      g.fillStyle = line.color ?? '#ffffff';
      g.fillText(line.text, width / 2, y + (line.size - size) / 2);
      y += line.size * 1.25;
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
