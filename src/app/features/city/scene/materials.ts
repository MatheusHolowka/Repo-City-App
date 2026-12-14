import {
  AdditiveBlending,
  Color,
  DoubleSide,
  LineBasicMaterial,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Material,
} from 'three';
import type { Slot } from './geometry-kit';
import type { ThemeParams, Vitality } from './themes';

const WINDOW_GLOW = new Color('#ffcf87');

/**
 * Materials shared by every model: a city of a thousand buildings compiles a
 * dozen shaders. Theme changes update them in place.
 */
export class SharedMaterials {
  /** Opaque parts, colored per vertex. */
  readonly solid = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
    flatShading: true,
  });
  readonly glass = new MeshStandardMaterial({
    color: '#8fa9bd',
    roughness: 0.1,
    metalness: 0.65,
    envMapIntensity: 1.2,
  });
  readonly windows: Record<Vitality, MeshStandardMaterial> = {
    hot: windowMaterial(),
    warm: windowMaterial(),
    dormant: windowMaterial(),
  };
  /** Unlit glow (crowns, lamps, signage), colored per vertex, dimmed by day. */
  readonly glow = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  readonly water = new MeshStandardMaterial({
    color: '#4fb3c8',
    roughness: 0.05,
    metalness: 0.2,
    emissive: '#1c8fb0',
    emissiveIntensity: 0.1,
  });

  readonly asphalt = new MeshStandardMaterial({ color: '#59606a', roughness: 0.95, metalness: 0 });
  readonly sidewalk = new MeshStandardMaterial({
    color: '#d9d6cd',
    roughness: 0.9,
    flatShading: true,
  });
  readonly laneMark = new MeshBasicMaterial({ color: '#f1ede2' });
  readonly lampHead = new MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false });
  readonly ring = new MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.9,
    toneMapped: false,
    depthWrite: false,
  });
  readonly beam = new MeshBasicMaterial({
    color: '#fff1cf',
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
  readonly scaffold = new MeshStandardMaterial({
    color: '#c9ced3',
    roughness: 0.6,
    metalness: 0.3,
  });
  readonly craneYellow = new MeshStandardMaterial({
    color: '#f2b632',
    roughness: 0.55,
    metalness: 0.25,
  });
  readonly grid = new LineBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  private glowLevel = 1;

  /** By slot, for PartBuilder.build(); `window` resolves to a vitality's material. */
  slots(vitality: Vitality): Readonly<Record<Slot, Material>> {
    return {
      solid: this.solid,
      glass: this.glass,
      window: this.windows[vitality],
      glow: this.glow,
      water: this.water,
    };
  }

  get glowStrength(): number {
    return this.glowLevel;
  }

  applyTheme(theme: ThemeParams): void {
    for (const vitality of ['hot', 'warm', 'dormant'] as const) {
      this.windows[vitality].emissiveIntensity = theme.windows[vitality];
    }
    this.glowLevel = theme.glow;
    // Unlit parts look washed out in daylight: dim them toward a neutral tone.
    this.glow.color.setScalar(0.55 + 0.45 * theme.glow);
    this.lampHead.color.set('#ffd9a0').multiplyScalar(0.45 + 1.4 * theme.lamps);
    this.glass.envMapIntensity = 0.5 + theme.envIntensity * 1.6;
    this.water.emissiveIntensity = 0.08 + theme.lamps * 0.6;
    this.beam.opacity = 0.16 * theme.lamps;
    this.grid.opacity = theme.hud === 'dark' ? 0.12 : 0.22;
  }

  dispose(): void {
    const all: Material[] = [
      this.solid,
      this.glass,
      ...Object.values(this.windows),
      this.glow,
      this.water,
      this.asphalt,
      this.sidewalk,
      this.laneMark,
      this.lampHead,
      this.ring,
      this.beam,
      this.scaffold,
      this.craneYellow,
      this.grid,
    ];
    for (const m of all) m.dispose();
  }
}

/**
 * Windows: dark glass that glows at night. Each window's vertex color is its
 * own light level (lit warm, lit cool, or off), applied to the glow too.
 */
function windowMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: '#5d7385',
    vertexColors: true,
    roughness: 0.18,
    metalness: 0.55,
    envMapIntensity: 1.4,
    emissive: WINDOW_GLOW,
    emissiveIntensity: 0.2,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      // The glass itself stays one color; the per-window tone drives only the glow.
      .replace('#include <color_fragment>', '')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;',
      );
  };
  material.customProgramCacheKey = () => 'repocity-window';
  return material;
}
