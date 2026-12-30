import { describe, expect, it } from 'vitest';
import { noseProfile } from '../src/rocketParts3d';

describe('the 3D rocket’s rounded nose', () => {
  const p = noseProfile();

  it('runs from a blunted apex (below the old point at 13.6) down to the hull’s straight run at (6, -4.4), the same body as the drawing', () => {
    expect(p[0].x).toBe(0);
    expect(p[0].y).toBeGreaterThan(12);
    expect(p[0].y).toBeLessThan(13.6);
    const end = p[p.length - 1];
    expect(end.x).toBeCloseTo(6, 6);
    expect(end.y).toBeCloseTo(-4.4, 6);
  });

  it('only widens and only descends, so the lathe never folds back on itself', () => {
    for (let i = 1; i < p.length; i++) {
      expect(p[i].x).toBeGreaterThanOrEqual(p[i - 1].x - 1e-9);
      expect(p[i].y).toBeLessThanOrEqual(p[i - 1].y + 1e-9);
    }
  });

  it('is rounded at the apex: the outline leaves it flat, not at a point', () => {
    // a point would have the first step as steep as the old ogive (dx 0.3 over dy 0.4); the blunted nose steps out wider than it drops
    expect(p[1].x).toBeGreaterThan(p[0].y - p[1].y);
  });
});
