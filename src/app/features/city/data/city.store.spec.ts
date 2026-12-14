import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import type { CityEvent, Plot, Ruin } from './city.models';
import { CityStore, type SceneUpdate } from './city.store';

function plot(id: number, overrides: Partial<Plot> = {}): Plot {
  return {
    id,
    owner: { id: 1, username: 'ana', avatarUrl: null },
    isMine: true,
    githubRepoId: 100 + id,
    fullName: `ana/repo-${id}`,
    ownerLogin: 'ana',
    repoName: `repo-${id}`,
    description: null,
    htmlUrl: `https://github.com/ana/repo-${id}`,
    isPrivate: false,
    defaultBranch: 'main',
    primaryLanguage: 'TypeScript',
    primaryLanguageColor: '#3178c6',
    metrics: {
      codeBytes: 1000,
      estimatedLines: 30,
      commitsCount: 10,
      recentCommitsCount: 2,
      contributorsCount: 1,
      forksCount: 0,
      starsCount: 0,
      openPrsCount: 0,
      openIssuesCount: 0,
    },
    latestReleaseTag: null,
    lastCommit: null,
    lastPushAt: null,
    topContributors: [],
    cityScore: 120,
    tier: 'tiny_house',
    progress: {
      tierIndex: 0,
      tierLabel: 'Casinha Pequena',
      nextTier: null,
      progressToNext: 0.3,
      pointsToNext: 10,
    },
    grid: { x: 0, y: 0 },
    createdAt: '2026-12-14T10:00:00Z',
    lastSyncedAt: '2026-12-14T10:00:00Z',
    ...overrides,
  };
}

const ruin = (id: number, x = 0, y = 0): Ruin => ({
  id,
  fullName: 'ana/old-repo',
  builderUsername: 'ana',
  primaryLanguage: 'Go',
  primaryLanguageColor: '#00ADD8',
  tier: 'tiny_house',
  grid: { x, y },
  demolishedAt: '2026-12-14T12:00:00Z',
});

const activity = (id: number): CityEvent => ({
  id,
  plotId: 1,
  type: 'commit_burst',
  actorLogin: 'ana',
  actorAvatar: null,
  summary: '+1 commit',
  metadata: {},
  createdAt: '2026-12-14T10:00:00Z',
  plot: { fullName: 'ana/repo-1', grid: { x: 0, y: 0 } },
});

describe('CityStore', () => {
  let store: CityStore;
  let updates: SceneUpdate[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    store = TestBed.inject(CityStore);
    updates = [];
    store.updates.subscribe((u) => updates.push(u));
  });

  it('adds a created plot once, even when the stream echoes it', () => {
    store.applyLocal({ kind: 'plot', reason: 'created', plot: plot(1) });
    store.applyLocal({ kind: 'plot', reason: 'created', plot: plot(1) });
    expect(store.plots()).toHaveLength(1);
    expect(updates).toHaveLength(1);
  });

  it('applies a newer sync and skips a repeated one', () => {
    store.applyLocal({ kind: 'plot', reason: 'created', plot: plot(1) });
    const synced = plot(1, { tier: 'middle_house', lastSyncedAt: '2026-12-14T11:00:00Z' });
    store.applyLocal({ kind: 'plot', reason: 'synced', plot: synced });
    store.applyLocal({ kind: 'plot', reason: 'synced', plot: synced });
    expect(store.plot(1)?.tier).toBe('middle_house');
    expect(updates).toHaveLength(2);
  });

  it('removes a demolished plot and clears its selection', () => {
    store.applyLocal({ kind: 'plot', reason: 'created', plot: plot(1) });
    store.select(1);
    store.applyLocal({ kind: 'removed', plotId: 1, ruin: null });
    expect(store.plots()).toHaveLength(0);
    expect(store.selectedPlotId()).toBeNull();
  });

  it('marks the crater a demolition leaves, once', () => {
    store.applyLocal({ kind: 'plot', reason: 'created', plot: plot(1) });
    store.applyLocal({ kind: 'removed', plotId: 1, ruin: ruin(7) });
    expect(store.ruins()).toEqual([ruin(7)]);
    expect(updates.at(-1)).toEqual({ kind: 'removed', plotId: 1, ruin: ruin(7) });
  });

  it('marks the crater of its own demolition when the stream echoes it', () => {
    store.applyLocal({ kind: 'plot', reason: 'created', plot: plot(1) });
    store.applyLocal({ kind: 'removed', plotId: 1, ruin: null });
    expect(store.ruins()).toEqual([]);
    // The echo: the plot is gone already, only its crater is new.
    store.applyLocal({ kind: 'removed', plotId: 1, ruin: ruin(7) });
    expect(store.ruins()).toEqual([ruin(7)]);
    expect(updates.at(-1)).toEqual({ kind: 'ruin', ruin: ruin(7) });
  });

  it('clears a crater when a new building goes up on it', () => {
    store.applyLocal({ kind: 'plot', reason: 'created', plot: plot(1) });
    store.applyLocal({ kind: 'removed', plotId: 1, ruin: ruin(7) });
    store.applyLocal({ kind: 'removed', plotId: 9, ruin: ruin(8, 1, 0) });
    store.applyLocal({ kind: 'plot', reason: 'created', plot: plot(2, { grid: { x: 0, y: 0 } }) });
    expect(store.ruins()).toEqual([ruin(8, 1, 0)]);
  });

  it('keeps the feed newest first, without duplicates', () => {
    store.applyLocal({ kind: 'activity', event: activity(1) });
    store.applyLocal({ kind: 'activity', event: activity(2) });
    store.applyLocal({ kind: 'activity', event: activity(2) });
    expect(store.feed().map((e) => e.id)).toEqual([2, 1]);
  });
});
