import type { Plot, Tier } from '../data/city.models';
import type { Vitality } from './themes';

/** What a room is for: decides its floor and furniture. */
export type RoomKind =
  | 'studio'
  | 'living'
  | 'homeOffice'
  | 'dining'
  | 'library'
  | 'lobby'
  | 'lounge'
  | 'openOffice'
  | 'meeting'
  | 'serverRoom'
  | 'auditorium'
  | 'trophyHall';

/** One floor of the cut-away: one room, or two side by side. */
export interface InteriorFloor {
  label: string;
  rooms: readonly RoomKind[];
}

/** A line of "Lá dentro": what is drawn and which real number decided it. */
export interface InteriorFact {
  label: string;
  count: number;
  source: string;
}

export interface InteriorPlan {
  floors: readonly InteriorFloor[];
  /** One per contributor, up to what the floors hold. */
  desks: number;
  /** Monitors per desk: the bigger the company, the bigger the setup. */
  monitors: 1 | 2 | 3;
  /** Seated at the desks: how busy the repository is right now. */
  people: number;
  books: number;
  plants: number;
  racks: number;
  trophies: number;
  stickyNotes: number;
  boxes: number;
  facts: readonly InteriorFact[];
}

const FLOORS: Record<Tier, readonly InteriorFloor[]> = {
  tiny_house: [{ label: 'Quitinete', rooms: ['studio'] }],
  middle_house: [{ label: 'Térreo', rooms: ['living', 'homeOffice'] }],
  mansion: [
    { label: 'Térreo', rooms: ['living', 'dining'] },
    { label: 'Andar de cima', rooms: ['homeOffice', 'library'] },
  ],
  office_building: [
    { label: 'Recepção', rooms: ['lobby', 'lounge'] },
    { label: '1º andar', rooms: ['openOffice'] },
    { label: '2º andar', rooms: ['openOffice', 'meeting'] },
  ],
  corporate_tower: [
    { label: 'Lobby', rooms: ['lobby', 'lounge'] },
    { label: 'Escritório', rooms: ['openOffice'] },
    { label: 'Escritório', rooms: ['openOffice', 'meeting'] },
    { label: 'Datacenter', rooms: ['serverRoom', 'meeting'] },
  ],
  megacorp_hq: [
    { label: 'Átrio', rooms: ['lobby', 'trophyHall'] },
    { label: 'Auditório', rooms: ['auditorium'] },
    { label: 'Escritório', rooms: ['openOffice'] },
    { label: 'Escritório', rooms: ['openOffice', 'meeting'] },
    { label: 'Datacenter', rooms: ['serverRoom'] },
  ],
};

/** Desks per tier: at least a few, at most what the rooms hold. */
const DESKS: Record<Tier, readonly [number, number]> = {
  tiny_house: [1, 1],
  middle_house: [1, 3],
  mansion: [2, 6],
  office_building: [4, 30],
  corporate_tower: [6, 40],
  megacorp_hq: [8, 45],
};

const MONITORS: Record<Tier, 1 | 2 | 3> = {
  tiny_house: 1,
  middle_house: 2,
  mansion: 2,
  office_building: 2,
  corporate_tower: 2,
  megacorp_hq: 3,
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** 0 → 0, `reference` → `max`, logarithmic in between (like the city score). */
export function logCount(value: number, reference: number, max: number): number {
  if (value <= 0) return 0;
  const share = Math.log10(1 + value) / Math.log10(1 + reference);
  return clamp(Math.round(share * max), 1, max);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What goes inside a building, decided by the repository's real numbers. */
export function interiorPlan(plot: Plot, vitality: Vitality): InteriorPlan {
  const m = plot.metrics;
  const floors = FLOORS[plot.tier];
  const rooms = floors.flatMap((f) => f.rooms);
  const [minDesks, maxDesks] = DESKS[plot.tier];
  const desks = clamp(m.contributorsCount, minDesks, maxDesks);
  const presence = vitality === 'hot' ? 0.75 : vitality === 'warm' ? 0.35 : 0;
  const people = Math.min(desks, Math.ceil(desks * presence));
  const books = logCount(m.commitsCount, 100_000, rooms.includes('library') ? 72 : 24);
  const plants = 1 + logCount(m.starsCount, 200_000, 13);
  const racks = rooms.includes('serverRoom')
    ? Math.max(2, logCount(m.estimatedLines, 5_000_000, 16))
    : 0;
  const trophies = Math.min(
    12,
    logCount(m.starsCount, 200_000, 11) + (plot.latestReleaseTag ? 1 : 0),
  );
  const stickyNotes = Math.min(m.openPrsCount, 24);
  const boxes = logCount(m.openIssuesCount, 5_000, 12);

  const facts: InteriorFact[] = [
    {
      label: plural(desks, 'mesa de trabalho', 'mesas de trabalho'),
      count: desks,
      source: `uma por pessoa que contribuiu (${m.contributorsCount}), até ${maxDesks}`,
    },
    {
      label: plural(people, 'pessoa trabalhando', 'pessoas trabalhando'),
      count: people,
      source:
        vitality === 'hot'
          ? 'commits nos últimos 7 dias: casa cheia'
          : vitality === 'warm'
            ? 'commits nos últimos 60 dias: meio expediente'
            : 'sem commits há mais de 60 dias: luzes apagadas',
    },
    {
      label: plural(books, 'livro na estante', 'livros na estante'),
      count: books,
      source: `${m.commitsCount} commits`,
    },
    {
      label: plural(plants, 'planta', 'plantas'),
      count: plants,
      source: `${m.starsCount} estrelas`,
    },
  ];
  if (racks) {
    facts.push({
      label: plural(racks, 'rack de servidor', 'racks de servidor'),
      count: racks,
      source: `${m.estimatedLines} linhas de código estimadas`,
    });
  }
  facts.push(
    {
      label: plural(trophies, 'troféu', 'troféus'),
      count: trophies,
      source: plot.latestReleaseTag
        ? `estrelas e a release ${plot.latestReleaseTag}`
        : 'estrelas (sem release publicada)',
    },
    {
      label: plural(stickyNotes, 'post-it no quadro', 'post-its no quadro'),
      count: stickyNotes,
      source: `${m.openPrsCount} pull requests abertos`,
    },
    {
      label: plural(boxes, 'caixa por desempacotar', 'caixas por desempacotar'),
      count: boxes,
      source: `${m.openIssuesCount} issues abertas`,
    },
  );

  return {
    floors,
    desks,
    monitors: MONITORS[plot.tier],
    people,
    books,
    plants,
    racks,
    trophies,
    stickyNotes,
    boxes,
    facts,
  };
}
