import type { Plot } from '../data/city.models';
import type { Vitality } from './themes';

const DAY_MS = 86_400_000;

/** hot ≤ 7 days since the last commit, warm ≤ 60, dormant beyond (or never). */
export function vitalityOf(plot: Pick<Plot, 'lastCommit' | 'lastPushAt'>, now: number): Vitality {
  const at = plot.lastCommit?.committedAt ?? plot.lastPushAt;
  if (!at) return 'dormant';
  const days = (now - Date.parse(at)) / DAY_MS;
  if (days <= 7) return 'hot';
  if (days <= 60) return 'warm';
  return 'dormant';
}

/** Which props a plot earns from its metrics. */
export interface PropSet {
  crane: boolean;
  flag: boolean;
  busy: boolean;
  plaza: 'none' | 'plaza' | 'fountain';
}

export function propsOf(plot: Pick<Plot, 'metrics' | 'latestReleaseTag'>): PropSet {
  const { openPrsCount, contributorsCount, starsCount, forksCount } = plot.metrics;
  return {
    crane: openPrsCount > 0,
    flag: Boolean(plot.latestReleaseTag),
    busy: contributorsCount >= 5,
    plaza:
      starsCount >= 1000 || forksCount >= 250
        ? 'fountain'
        : starsCount >= 100 || forksCount >= 25
          ? 'plaza'
          : 'none',
  };
}
