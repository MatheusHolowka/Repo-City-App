import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { type Type } from '@angular/core';
import axe from 'axe-core';
import { LoginPage } from './features/login/login.page';
import { EmptyCity } from './features/city/hud/empty-city';
import { Inspector } from './features/city/hud/inspector';
import { SideDock } from './features/city/hud/side-dock';
import { CityStore } from './features/city/data/city.store';
import type { CityEvent, Plot } from './features/city/data/city.models';

/**
 * AXE checks on the rendered components. jsdom has no layout, so color
 * contrast is checked in the browser instead (see the Marco 4 notes).
 */
async function violations(
  component: Type<unknown>,
  inputs: Record<string, unknown> = {},
  respond: () => void = () => undefined,
) {
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  respond();
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  // Landmarks and headings are judged per page: a component alone is a fragment.
  const result = await axe.run(host, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: false },
      'page-has-heading-one': { enabled: false },
    },
  });
  return result.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}

const plot: Plot = {
  id: 1,
  owner: { id: 1, username: 'ana', avatarUrl: null },
  isMine: true,
  githubRepoId: 10,
  fullName: 'ana/app',
  ownerLogin: 'ana',
  repoName: 'app',
  description: 'Um app de verdade',
  htmlUrl: 'https://github.com/ana/app',
  isPrivate: false,
  defaultBranch: 'main',
  primaryLanguage: 'TypeScript',
  primaryLanguageColor: '#3178c6',
  metrics: {
    codeBytes: 10_000,
    estimatedLines: 300,
    commitsCount: 42,
    recentCommitsCount: 3,
    contributorsCount: 2,
    forksCount: 1,
    starsCount: 7,
    openPrsCount: 1,
    openIssuesCount: 0,
  },
  latestReleaseTag: 'v1.0.0',
  lastCommit: {
    sha: 'abc',
    message: 'feat: inicio',
    author: 'ana',
    authorAvatar: null,
    committedAt: '2026-12-13T10:00:00Z',
  },
  lastPushAt: '2026-12-13T10:00:00Z',
  topContributors: [
    { login: 'ana', avatarUrl: null, contributions: 40, htmlUrl: 'https://github.com/ana' },
  ],
  cityScore: 300,
  tier: 'tiny_house',
  progress: {
    tierIndex: 0,
    tierLabel: 'Casinha Pequena',
    nextTier: { tier: 'middle_house', label: 'Casa de Classe Média', minScore: 340 },
    progressToNext: 0.88,
    pointsToNext: 40,
  },
  grid: { x: 0, y: 0 },
  createdAt: '2026-12-13T10:00:00Z',
  lastSyncedAt: '2026-12-14T10:00:00Z',
};

const event: CityEvent = {
  id: 1,
  plotId: 1,
  type: 'commit_burst',
  actorLogin: 'ana',
  actorAvatar: null,
  summary: '+3 commits · "feat: inicio"',
  metadata: {},
  createdAt: '2026-12-14T09:00:00Z',
  plot: { fullName: 'ana/app', grid: { x: 0, y: 0 } },
};

describe('accessibility (axe)', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('login page', async () => {
    expect(await violations(LoginPage)).toEqual([]);
  });

  it('empty city invitation', async () => {
    expect(await violations(EmptyCity)).toEqual([]);
  });

  it('building inspector', async () => {
    const detail = {
      ...plot,
      recentEvents: [event],
      scoreBreakdown: [
        {
          metric: 'commits',
          label: 'Commits',
          value: 42,
          weight: 0.25,
          reference: 20_000,
          points: 95,
        },
      ],
    };
    const respond = () =>
      TestBed.inject(HttpTestingController).expectOne('/api/city/plots/1').flush(detail);
    expect(
      await violations(Inspector, { plot, now: Date.parse('2026-12-14T12:00:00Z') }, respond),
    ).toEqual([]);
  });

  it('Diário de Obras dock', async () => {
    const store = TestBed.inject(CityStore);
    store.applyLocal({ kind: 'plot', reason: 'created', plot });
    store.applyLocal({ kind: 'activity', event });
    expect(await violations(SideDock, { now: Date.parse('2026-12-14T12:00:00Z') })).toEqual([]);
  });
});
