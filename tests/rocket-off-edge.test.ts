import { describe, it, expect } from 'vitest';
import { offEdge } from '../src/flight/atmos';

/** The launch smoke's floor past the button's left edge: flat over the button, then curving up, with no step and never steeper than one in one. */
describe('the smoke floor past the edge of the button', () => {
  it('stays flat over the button and at its edge', () => {
    for (const ry of [4, 12, 30]) { expect(offEdge(-200, ry)).toBe(0); expect(offEdge(0, ry)).toBe(0); }
  });
  it('rises without a step, never steeper than one in one, and ends at that slope', () => {
    for (const ry of [4, 12, 30]) {
      let last = 0;
      for (let off = 0.5; off <= 200; off += 0.5) { const up = offEdge(off, ry); expect(up).toBeGreaterThan(last); expect(up - last).toBeLessThanOrEqual(0.5 + 1e-9); last = up; }
      expect(offEdge(200, ry) - offEdge(199, ry)).toBeCloseTo(1, 9);
    }
  });
  it('lifts a small puff sooner than a big one', () => {
    expect(offEdge(10, 4)).toBeGreaterThan(offEdge(10, 30));
    expect(offEdge(10, 30)).toBeGreaterThan(1);
  });
});
