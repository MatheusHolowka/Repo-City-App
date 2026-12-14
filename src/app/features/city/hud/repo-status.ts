import type { GithubRepoListItem } from '../data/city.models';

export type RepoStatus = 'buildable' | 'mine' | 'taken' | 'private' | 'no_permission';

/** Whether the signed-in user can build a repository, and why not. */
export function repoStatus(repo: GithubRepoListItem): RepoStatus {
  if (repo.plot?.isMine) return 'mine';
  if (repo.plot) return 'taken';
  if (repo.isPrivate) return 'private';
  if (!repo.canBuild) return 'no_permission';
  return 'buildable';
}

/** Buildable first, then most recently pushed. */
export function sortRepos(repos: readonly GithubRepoListItem[]): GithubRepoListItem[] {
  const rank = (r: GithubRepoListItem) =>
    repoStatus(r) === 'buildable' ? 0 : repoStatus(r) === 'mine' ? 1 : 2;
  return [...repos].sort(
    (a, b) => rank(a) - rank(b) || Date.parse(b.pushedAt ?? '0') - Date.parse(a.pushedAt ?? '0'),
  );
}

export function matchesQuery(repo: GithubRepoListItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    repo.fullName.toLowerCase().includes(q) ||
    (repo.description ?? '').toLowerCase().includes(q) ||
    (repo.primaryLanguage ?? '').toLowerCase().includes(q)
  );
}
