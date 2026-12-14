import type { Plot, TopContributor } from '../data/city.models';
import { collaborationLinks } from './collaboration';

const person = (login: string): TopContributor => ({
  login,
  avatarUrl: null,
  contributions: 1,
  htmlUrl: null,
});
const plot = (id: number, logins: string[]) =>
  ({ id, topContributors: logins.map(person) }) as Plot;

describe('collaborationLinks', () => {
  it('links buildings that share contributors, strongest first', () => {
    const links = collaborationLinks([
      plot(1, ['ana', 'bia', 'caio']),
      plot(2, ['Bia', 'caio']),
      plot(3, ['ana']),
      plot(4, ['davi']),
    ]);
    expect(links).toEqual([
      { a: 1, b: 2, people: ['bia', 'caio'] },
      { a: 1, b: 3, people: ['ana'] },
    ]);
  });

  it('ignores bots', () => {
    expect(
      collaborationLinks([plot(1, ['dependabot[bot]']), plot(2, ['dependabot[bot]'])]),
    ).toEqual([]);
  });
});
