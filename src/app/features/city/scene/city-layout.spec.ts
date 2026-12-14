import { islandRadius, roadPieces } from './city-layout';
import { PITCH } from './geometry-kit';
import { propsOf, vitalityOf } from './vitality';

describe('roadPieces', () => {
  it('builds no street for an empty city', () => {
    expect(roadPieces([])).toEqual([]);
  });

  it('rings a single lot with 4 strips and 4 crossings', () => {
    const pieces = roadPieces([{ x: 0, y: 0 }]);
    expect(pieces.filter((p) => p.kind === 'cross')).toHaveLength(4);
    expect(pieces.filter((p) => p.kind !== 'cross')).toHaveLength(4);
  });

  it('shares the street between neighbouring lots', () => {
    const pieces = roadPieces([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]);
    // 4 + 4 strips minus the shared one; 4 + 4 crossings minus the 2 shared.
    expect(pieces.filter((p) => p.kind !== 'cross')).toHaveLength(7);
    expect(pieces.filter((p) => p.kind === 'cross')).toHaveLength(6);
  });
});

describe('islandRadius', () => {
  it('is a natural plain when empty and grows with the city', () => {
    const empty = islandRadius([]);
    expect(empty).toBeGreaterThan(PITCH * 3);
    expect(islandRadius([{ x: 6, y: 0 }])).toBeGreaterThan(empty);
  });
});

describe('vitalityOf', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  const at = (iso: string | null) => ({
    lastPushAt: null,
    lastCommit: iso
      ? { sha: 'a', message: null, author: null, authorAvatar: null, committedAt: iso }
      : null,
  });

  it('classifies by days since the last commit', () => {
    expect(vitalityOf(at('2026-12-10T12:00:00Z'), now)).toBe('hot');
    expect(vitalityOf(at('2026-11-01T12:00:00Z'), now)).toBe('warm');
    expect(vitalityOf(at('2026-06-01T12:00:00Z'), now)).toBe('dormant');
    expect(vitalityOf(at(null), now)).toBe('dormant');
  });
});

describe('propsOf', () => {
  const metrics = {
    codeBytes: 0,
    estimatedLines: 0,
    commitsCount: 0,
    recentCommitsCount: 0,
    contributorsCount: 1,
    forksCount: 0,
    starsCount: 0,
    openPrsCount: 0,
    openIssuesCount: 0,
  };

  it('earns props from real metrics', () => {
    expect(propsOf({ metrics, latestReleaseTag: null })).toEqual({
      crane: false,
      flag: false,
      busy: false,
      plaza: 'none',
    });
    expect(
      propsOf({
        metrics: { ...metrics, openPrsCount: 2, contributorsCount: 8, starsCount: 4000 },
        latestReleaseTag: 'v1.0.0',
      }),
    ).toEqual({ crane: true, flag: true, busy: true, plaza: 'fountain' });
  });
});
