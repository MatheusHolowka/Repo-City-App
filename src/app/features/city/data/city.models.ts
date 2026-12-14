/** Mirrors of the API's response types (api/src/city/city.dto.ts). */

export type Tier =
  'tiny_house' | 'middle_house' | 'mansion' | 'office_building' | 'corporate_tower' | 'megacorp_hq';

export const TIER_ORDER: readonly Tier[] = [
  'tiny_house',
  'middle_house',
  'mansion',
  'office_building',
  'corporate_tower',
  'megacorp_hq',
];

export const TIER_LABELS: Readonly<Record<Tier, string>> = {
  tiny_house: 'Casinha Pequena',
  middle_house: 'Casa de Classe Média',
  mansion: 'Mansão',
  office_building: 'Prédio Comercial',
  corporate_tower: 'Torre Corporativa',
  megacorp_hq: 'Sede de Megacorporação',
};

export type CityEventType =
  'plot_created' | 'commit_burst' | 'tier_upgraded' | 'release_published' | 'pr_activity';

export interface TopContributor {
  login: string;
  avatarUrl: string | null;
  contributions: number;
  htmlUrl: string | null;
}

export interface Plot {
  id: number;
  owner: { id: number; username: string; avatarUrl: string | null };
  isMine: boolean;
  githubRepoId: number;
  fullName: string;
  ownerLogin: string;
  repoName: string;
  description: string | null;
  htmlUrl: string;
  isPrivate: boolean;
  defaultBranch: string | null;
  primaryLanguage: string | null;
  primaryLanguageColor: string | null;
  metrics: {
    codeBytes: number;
    estimatedLines: number;
    commitsCount: number;
    recentCommitsCount: number;
    contributorsCount: number;
    forksCount: number;
    starsCount: number;
    openPrsCount: number;
    openIssuesCount: number;
  };
  latestReleaseTag: string | null;
  lastCommit: {
    sha: string;
    message: string | null;
    author: string | null;
    authorAvatar: string | null;
    committedAt: string | null;
  } | null;
  lastPushAt: string | null;
  topContributors: TopContributor[];
  cityScore: number;
  tier: Tier;
  progress: {
    tierIndex: number;
    tierLabel: string;
    nextTier: { tier: Tier; label: string; minScore: number } | null;
    progressToNext: number;
    pointsToNext: number;
  };
  grid: { x: number; y: number };
  createdAt: string;
  lastSyncedAt: string | null;
}

export interface CityEvent {
  id: number;
  plotId: number;
  type: CityEventType;
  actorLogin: string | null;
  actorAvatar: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  plot: { fullName: string; grid: { x: number; y: number } };
}

export interface Census {
  occupants: number;
  registeredUsers: number;
  plots: number;
  totalCommits: number;
  totalLines: number;
  totalStars: number;
  totalForks: number;
  totalContributors: number;
  openPrs: number;
  openIssues: number;
  byTier: Record<Tier, number>;
  topOccupants: {
    id: number;
    username: string;
    avatarUrl: string | null;
    plots: number;
    totalScore: number;
    totalCommits: number;
  }[];
}

/** A crater where a demolished plot stood, until a new building takes its cell. */
export interface Ruin {
  id: number;
  fullName: string;
  builderUsername: string;
  primaryLanguage: string | null;
  primaryLanguageColor: string | null;
  tier: string;
  grid: { x: number; y: number };
  demolishedAt: string;
}

export interface CitySnapshot {
  plots: Plot[];
  ruins: Ruin[];
  census: Census;
}

export interface GithubRepoListItem {
  githubRepoId: number;
  fullName: string;
  ownerLogin: string;
  name: string;
  description: string | null;
  htmlUrl: string;
  isPrivate: boolean;
  isFork: boolean;
  isArchived: boolean;
  primaryLanguage: string | null;
  starsCount: number;
  forksCount: number;
  pushedAt: string | null;
  canBuild: boolean;
  plot: { id: number; ownerUsername: string; isMine: boolean } | null;
}

/** What the scene should play, in order, as the live stream reports it. */
export type CityChange =
  | { kind: 'plot'; reason: 'created' | 'synced'; plot: Plot }
  /** `ruin` is the crater it leaves; null when the user's own request removed it before the stream said. */
  | { kind: 'removed'; plotId: number; ruin: Ruin | null }
  | { kind: 'activity'; event: CityEvent };

export type CityTheme = 'day' | 'sunset' | 'night';

export type ScoreMetric = 'lines' | 'commits' | 'contributors' | 'forks' | 'stars';

export interface ScoreBreakdownItem {
  metric: ScoreMetric;
  label: string;
  value: number;
  weight: number;
  reference: number;
  /** Points this metric adds to the score (0 … weight × 1000). */
  points: number;
}

export interface PlotDetail extends Plot {
  scoreBreakdown: ScoreBreakdownItem[];
  recentEvents: CityEvent[];
}

export interface SyncResult {
  plot: Plot;
  events: CityEvent[];
  superseded: boolean;
}
