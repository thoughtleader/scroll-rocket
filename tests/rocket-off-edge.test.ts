import { describe, it, expect } from 'vitest';
import { bankFloor, offEdge } from '../src/flight/atmos';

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

/** The banks as lumps: past the edge a bank puff's floor levels off low, at a height of its own, so nothing climbs away as a slope. */
describe('the floor of a bank of lumps', () => {
  it('is as it was over the button, and everywhere at 0', () => {
    for (const own of [0, 0.5, 0.999]) {
      expect(bankFloor(0, own, 1)).toBe(0);
      for (const off of [1, 12, 90, 300]) expect(bankFloor(offEdge(off, 12), own, 0)).toBe(offEdge(off, 12));
    }
  });
  it('rises gently to a height of the puff\'s own, 5 to 21 px, and no higher', () => {
    for (const own of [0, 0.5, 1]) {
      let last = 0;
      for (let off = 1; off <= 120; off++) { const up = bankFloor(offEdge(off, 12), own, 1); expect(up).toBeGreaterThanOrEqual(last); expect(up - last).toBeLessThanOrEqual(1); last = up; }
      expect(bankFloor(1000, own, 1)).toBeCloseTo(5 + 16 * own, 6);
    }
    // (puffs of their own heights: no one line under them)
    expect(bankFloor(1000, 0.9, 1) - bankFloor(1000, 0.1, 1)).toBeGreaterThan(10);
  });
  it('goes part of the way at a strength between', () => {
    expect(bankFloor(200, 0.5, 0.5)).toBeCloseTo((200 + 13) / 2, 2);
  });
});
