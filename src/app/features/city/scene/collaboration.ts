import type { Plot } from '../data/city.models';

/** Two buildings that share real contributors. */
export interface CollaborationLink {
  a: number;
  b: number;
  /** Logins found among the top contributors of both repositories. */
  people: string[];
}

const isBot = (login: string) => /\[bot\]$|-bot$|^dependabot|^renovate/i.test(login);

/**
 * Pairs of plots whose top contributors overlap, strongest first.
 * Bots don't count: they "contribute" to everything.
 */
export function collaborationLinks(plots: readonly Plot[]): CollaborationLink[] {
  const people = plots.map((p) => ({
    id: p.id,
    logins: new Set(p.topContributors.map((c) => c.login.toLowerCase()).filter((l) => !isBot(l))),
  }));
  const links: CollaborationLink[] = [];
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      const shared = [...people[i].logins].filter((l) => people[j].logins.has(l));
      if (shared.length) links.push({ a: people[i].id, b: people[j].id, people: shared.sort() });
    }
  }
  return links.sort((x, y) => y.people.length - x.people.length || x.a - y.a || x.b - y.b);
}
