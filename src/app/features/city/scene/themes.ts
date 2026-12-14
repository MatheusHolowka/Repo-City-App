import { Color } from 'three';
import type { CityTheme } from '../data/city.models';

export type Vitality = 'hot' | 'warm' | 'dormant';

/** Everything a lighting mood changes. Colors are hex; the engine interpolates between moods. */
export interface ThemeParams {
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fog: string;
  /** Fog starts at `fogNear × island radius` and ends at `fogFar ×`. */
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  /** Degrees above the horizon. */
  sunElevation: number;
  sunAzimuth: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  envIntensity: number;
  /** Window glow by repository vitality. */
  windows: Record<Vitality, number>;
  /** Unlit glow parts (crowns, lamps, signage): 0 = off, 1 = full. */
  glow: number;
  /** Street lamps and headlights. */
  lamps: number;
  bloomStrength: number;
  cloud: string;
  shadowOpacity: number;
  /** The HUD's glass: light on bright scenes, dark at night. */
  hud: 'light' | 'dark';
}

export const THEMES: Readonly<Record<CityTheme, ThemeParams>> = {
  day: {
    skyTop: '#5f9fd6',
    skyHorizon: '#cfe3f0',
    skyBottom: '#d6e4ea',
    fog: '#d3e3ec',
    fogNear: 1.6,
    fogFar: 4.2,
    sunColor: '#fff4e2',
    sunIntensity: 2.5,
    sunElevation: 52,
    sunAzimuth: 35,
    hemiSky: '#ffffff',
    hemiGround: '#b8c2a6',
    hemiIntensity: 1.05,
    exposure: 1.0,
    envIntensity: 0.55,
    windows: { hot: 0.07, warm: 0.035, dormant: 0 },
    glow: 0.35,
    lamps: 0,
    bloomStrength: 0.08,
    cloud: '#ffffff',
    shadowOpacity: 1,
    hud: 'light',
  },
  sunset: {
    skyTop: '#4d5f95',
    skyHorizon: '#ffb37c',
    skyBottom: '#f3a77d',
    fog: '#f0b48c',
    fogNear: 1.3,
    fogFar: 3.6,
    sunColor: '#ffad66',
    sunIntensity: 2.4,
    sunElevation: 11,
    sunAzimuth: 62,
    hemiSky: '#ffd2a6',
    hemiGround: '#6b5a52',
    hemiIntensity: 0.85,
    exposure: 1.05,
    envIntensity: 0.4,
    windows: { hot: 0.95, warm: 0.55, dormant: 0.1 },
    glow: 0.75,
    lamps: 0.55,
    bloomStrength: 0.22,
    cloud: '#ffd9c4',
    shadowOpacity: 1,
    hud: 'light',
  },
  night: {
    skyTop: '#05081a',
    skyHorizon: '#1b2550',
    skyBottom: '#0d1430',
    fog: '#111a38',
    fogNear: 1.2,
    fogFar: 3.4,
    sunColor: '#9fb4ff',
    sunIntensity: 0.45,
    sunElevation: 38,
    sunAzimuth: -40,
    hemiSky: '#3a4a86',
    hemiGround: '#0c101c',
    hemiIntensity: 0.32,
    exposure: 1.0,
    envIntensity: 0.12,
    windows: { hot: 1.35, warm: 0.7, dormant: 0.08 },
    glow: 1,
    lamps: 1,
    bloomStrength: 0.42,
    cloud: '#2a3566',
    shadowOpacity: 0.6,
    hud: 'dark',
  },
};

/** Linear blend of two moods, for animated theme changes. */
export function blendThemes(a: ThemeParams, b: ThemeParams, t: number): ThemeParams {
  const color = (x: string, y: string) => '#' + new Color(x).lerp(new Color(y), t).getHexString();
  const num = (x: number, y: number) => x + (y - x) * t;
  return {
    skyTop: color(a.skyTop, b.skyTop),
    skyHorizon: color(a.skyHorizon, b.skyHorizon),
    skyBottom: color(a.skyBottom, b.skyBottom),
    fog: color(a.fog, b.fog),
    fogNear: num(a.fogNear, b.fogNear),
    fogFar: num(a.fogFar, b.fogFar),
    sunColor: color(a.sunColor, b.sunColor),
    sunIntensity: num(a.sunIntensity, b.sunIntensity),
    sunElevation: num(a.sunElevation, b.sunElevation),
    sunAzimuth: num(a.sunAzimuth, b.sunAzimuth),
    hemiSky: color(a.hemiSky, b.hemiSky),
    hemiGround: color(a.hemiGround, b.hemiGround),
    hemiIntensity: num(a.hemiIntensity, b.hemiIntensity),
    exposure: num(a.exposure, b.exposure),
    envIntensity: num(a.envIntensity, b.envIntensity),
    windows: {
      hot: num(a.windows.hot, b.windows.hot),
      warm: num(a.windows.warm, b.windows.warm),
      dormant: num(a.windows.dormant, b.windows.dormant),
    },
    glow: num(a.glow, b.glow),
    lamps: num(a.lamps, b.lamps),
    bloomStrength: num(a.bloomStrength, b.bloomStrength),
    cloud: color(a.cloud, b.cloud),
    shadowOpacity: num(a.shadowOpacity, b.shadowOpacity),
    hud: t < 0.5 ? a.hud : b.hud,
  };
}
