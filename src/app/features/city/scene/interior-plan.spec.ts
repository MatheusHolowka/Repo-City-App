import type { Plot, Tier } from '../data/city.models';
import { facingToward } from './interiors';
import { interiorPlan, logCount } from './interior-plan';

const plot = (tier: Tier, metrics: Partial<Plot['metrics']> = {}, release: string | null = null) =>
  ({
    tier,
    latestReleaseTag: release,
    metrics: {
      codeBytes: 0,
      estimatedLines: 0,
      commitsCount: 0,
      recentCommitsCount: 0,
      contributorsCount: 0,
      forksCount: 0,
      starsCount: 0,
      openPrsCount: 0,
      openIssuesCount: 0,
      ...metrics,
    },
  }) as Plot;

describe('logCount', () => {
  it('is 0 for nothing, the max at the reference, at least 1 otherwise', () => {
    expect(logCount(0, 1000, 10)).toBe(0);
    expect(logCount(1000, 1000, 10)).toBe(10);
    expect(logCount(10_000_000, 1000, 10)).toBe(10);
    expect(logCount(1, 1_000_000, 10)).toBe(1);
  });
});

describe('interiorPlan', () => {
  it('grows from a studio to a five-floor headquarters', () => {
    expect(interiorPlan(plot('tiny_house'), 'dormant').floors.map((f) => f.rooms)).toEqual([
      ['studio'],
    ]);
    expect(interiorPlan(plot('mansion'), 'dormant').floors).toHaveLength(2);
    const hq = interiorPlan(plot('megacorp_hq'), 'dormant');
    expect(hq.floors).toHaveLength(5);
    expect(hq.floors.flatMap((f) => f.rooms)).toContain('serverRoom');
    expect(hq.monitors).toBe(3);
  });

  it('gives one desk per contributor, within the tier limits', () => {
    expect(interiorPlan(plot('office_building', { contributorsCount: 12 }), 'hot').desks).toBe(12);
    expect(interiorPlan(plot('office_building', { contributorsCount: 1 }), 'hot').desks).toBe(4);
    expect(interiorPlan(plot('megacorp_hq', { contributorsCount: 2500 }), 'hot').desks).toBe(45);
    expect(interiorPlan(plot('tiny_house', { contributorsCount: 30 }), 'hot').desks).toBe(1);
  });

  it('fills the desks by how recent the commits are', () => {
    const office = (v: 'hot' | 'warm' | 'dormant') =>
      interiorPlan(plot('office_building', { contributorsCount: 20 }), v).people;
    expect(office('hot')).toBe(15);
    expect(office('warm')).toBe(7);
    expect(office('dormant')).toBe(0);
  });

  it('turns real numbers into objects', () => {
    const plan = interiorPlan(
      plot(
        'corporate_tower',
        { openPrsCount: 40, openIssuesCount: 0, starsCount: 0, estimatedLines: 10 },
        'v1.0.0',
      ),
      'warm',
    );
    expect(plan.stickyNotes).toBe(24); // one per open PR, capped
    expect(plan.boxes).toBe(0); // no open issues
    expect(plan.trophies).toBe(1); // the release alone
    expect(plan.plants).toBe(1);
    expect(plan.racks).toBeGreaterThanOrEqual(2);
    expect(interiorPlan(plot('mansion'), 'warm').racks).toBe(0); // no datacenter at home
  });

  it('explains each object with the number behind it', () => {
    const facts = interiorPlan(
      plot('office_building', { contributorsCount: 9, commitsCount: 1234 }),
      'hot',
    ).facts;
    expect(facts[0]).toEqual({
      label: '9 mesas de trabalho',
      count: 9,
      source: 'uma por pessoa que contribuiu (9), até 30',
    });
    expect(facts.some((f) => f.source === '1234 commits')).toBe(true);
  });
});

describe('facingToward', () => {
  it('turns the open corner toward the viewer', () => {
    expect(facingToward(1, 1)).toBe(0);
    expect(facingToward(-1, -1)).toBeCloseTo(Math.PI);
  });
});
