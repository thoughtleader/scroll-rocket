import { describe, expect, it } from 'vitest';
import { noseProfile, wingRoom } from '../src/rocketParts3d';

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

describe('the freed probe’s wings', () => {
  // the probe's full half span on screen, in the ship's drawing units
  const HALF = 16;

  it('spread only part of the way while the probe is still over the ship', () => {
    const held = wingRoom(8, 0, HALF);
    expect(held).toBeGreaterThan(0.4); expect(held).toBeLessThan(0.7);
    // on the nose, beside the barrel, just off the tail: its tips would still reach the hull
    for (const [along, across] of [[12.7, 0], [14, 2], [0, 9], [-14, -3]]) expect(wingRoom(along, across, HALF)).toBe(held);
  });

  it('open the rest as its tips come clear of the outline, all of it once they are', () => {
    const held = wingRoom(8, 0, HALF);
    let last = held;
    for (let d = 0; d <= 40; d += 2) { const k = wingRoom(12.7 + d, 0, HALF); expect(k).toBeGreaterThanOrEqual(last); last = k; }
    expect(wingRoom(12.7 + HALF, 0, HALF)).toBe(1); expect(wingRoom(12.7 + HALF - 3, 0, HALF)).toBeLessThan(1);
    // clear to the side counts from the barrel, and a bigger probe (nearer the eye) needs more
    expect(wingRoom(0, 6 + HALF, HALF)).toBe(1); expect(wingRoom(0, -(6 + HALF), HALF)).toBe(1);
    expect(wingRoom(0, 6 + HALF, 1.5 * HALF)).toBeLessThan(1); expect(wingRoom(12.7 + 12, 0, HALF)).toBeGreaterThan(held);
  });
});
