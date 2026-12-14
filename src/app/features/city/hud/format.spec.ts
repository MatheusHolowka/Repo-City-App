import { compactNumber, relativeTime } from './format';
import { matchesQuery, repoStatus, sortRepos } from './repo-status';
import type { GithubRepoListItem } from '../data/city.models';

describe('relativeTime', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  it('speaks Portuguese, relative to the given clock', () => {
    expect(relativeTime('2026-12-14T11:59:50Z', now)).toBe('agora');
    expect(relativeTime('2026-12-14T11:55:00Z', now)).toBe('há 5 minutos');
    expect(relativeTime('2026-12-13T12:00:00Z', now)).toBe('ontem');
    expect(relativeTime(null, now)).toBe('—');
  });
});

describe('compactNumber', () => {
  it('abbreviates large numbers', () => {
    // Intl separates the unit with a non-breaking space.
    expect(compactNumber(12_400).replace(/\s/g, ' ')).toBe('12,4 mil');
  });
});

describe('repo status', () => {
  const repo = (over: Partial<GithubRepoListItem>): GithubRepoListItem => ({
    githubRepoId: 1,
    fullName: 'ana/app',
    ownerLogin: 'ana',
    name: 'app',
    description: 'Um app',
    htmlUrl: 'https://github.com/ana/app',
    isPrivate: false,
    isFork: false,
    isArchived: false,
    primaryLanguage: 'Go',
    starsCount: 0,
    forksCount: 0,
    pushedAt: '2026-12-01T00:00:00Z',
    canBuild: true,
    plot: null,
    ...over,
  });

  it('explains why a repository cannot be built', () => {
    expect(repoStatus(repo({}))).toBe('buildable');
    expect(repoStatus(repo({ isPrivate: true }))).toBe('private');
    expect(repoStatus(repo({ canBuild: false }))).toBe('no_permission');
    expect(repoStatus(repo({ plot: { id: 1, ownerUsername: 'ana', isMine: true } }))).toBe('mine');
    expect(repoStatus(repo({ plot: { id: 1, ownerUsername: 'bia', isMine: false } }))).toBe(
      'taken',
    );
  });

  it('lists buildable repositories first, newest push first', () => {
    const sorted = sortRepos([
      repo({ githubRepoId: 1, isPrivate: true }),
      repo({ githubRepoId: 2, pushedAt: '2026-01-01T00:00:00Z' }),
      repo({ githubRepoId: 3, pushedAt: '2026-12-10T00:00:00Z' }),
    ]);
    expect(sorted.map((r) => r.githubRepoId)).toEqual([3, 2, 1]);
  });

  it('searches name, description and language', () => {
    expect(matchesQuery(repo({}), 'GO')).toBe(true);
    expect(matchesQuery(repo({}), 'um ap')).toBe(true);
    expect(matchesQuery(repo({}), 'rust')).toBe(false);
  });
});
