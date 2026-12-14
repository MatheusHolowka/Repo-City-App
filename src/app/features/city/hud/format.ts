import type { CityEventType } from '../data/city.models';

const relative = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
const STEPS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 30],
  ['month', 12],
  ['year', Infinity],
];

/** "agora", "há 5 minutos", "ontem"… `now` comes from the caller (no hidden clock). */
export function relativeTime(iso: string | null, now: number): string {
  if (!iso) return '—';
  let value = (Date.parse(iso) - now) / 1000;
  if (Math.abs(value) < 45) return 'agora';
  for (const [unit, size] of STEPS) {
    if (Math.abs(value) < size) return relative.format(Math.round(value), unit);
    value /= size;
  }
  return relative.format(Math.round(value), 'year');
}

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/** 12.400 → "12,4 mil". */
export function compactNumber(value: number): string {
  return compact.format(value);
}

export const EVENT_META: Readonly<
  Record<CityEventType, { icon: string; label: string; tone: string }>
> = {
  plot_created: { icon: '⌂', label: 'Novo imóvel', tone: '#5f7f4f' },
  commit_burst: { icon: '⚒', label: 'Obra', tone: '#c8684a' },
  tier_upgraded: { icon: '★', label: 'Evolução', tone: '#9a7428' },
  release_published: { icon: '⚑', label: 'Lançamento', tone: '#2f6fdf' },
  pr_activity: { icon: '⛭', label: 'Pull requests', tone: '#8a6d12' },
};

/** GitHub avatars accept a size; smaller images for small slots. */
export function avatar(url: string | null, size: number): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('githubusercontent.com')) u.searchParams.set('s', String(size));
    return u.toString();
  } catch {
    return url;
  }
}
