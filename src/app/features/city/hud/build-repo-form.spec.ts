import { normalizeRepo } from './build-repo-form';

describe('normalizeRepo', () => {
  it('keeps owner/repo as typed', () => {
    expect(normalizeRepo('  angular/angular ')).toBe('angular/angular');
  });

  it('reads a GitHub link', () => {
    expect(normalizeRepo('https://github.com/nestjs/nest')).toBe('nestjs/nest');
    expect(normalizeRepo('github.com/nestjs/nest.git')).toBe('nestjs/nest');
    expect(normalizeRepo('https://www.github.com/vercel/next.js/tree/canary')).toBe(
      'vercel/next.js',
    );
  });
});
