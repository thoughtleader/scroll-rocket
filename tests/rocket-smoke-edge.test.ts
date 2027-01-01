import { describe, expect, it } from 'vitest';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { farAt } from '../src/core/view';
import { puffOwn, smokeHang, smokeStops, topLeft, topVary } from '../src/flight/atmos';

/** The edge of the launch smoke (flight/atmos.ts): its own stamp, the pale tops that differ, what hangs behind, and the off value that is the smoke as it was. */
/* It ships off; these are held at the half strength it was drawn and looked at with. */
const HALF = 0.5;
describe('the edge of the launch smoke', () => {
  it('ships off, with a strength the host may set from 0 to 1', () => {
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect(world.tune.smokeEdge).toBe(DEFAULTS.smokeEdge);
    expect(DEFAULTS.smokeEdge).toBe(0);
    readTune((name, d) => (name === '--rocket-smoke-edge' ? HALF : d), world);
    expect(world.tune.smokeEdge).toBe(HALF);
    readTune((name, d) => (name === '--rocket-smoke-edge' ? -3 : d), world);
    expect(world.tune.smokeEdge).toBe(0);
    readTune((name, d) => (name === '--rocket-smoke-edge' ? 7 : d), world);
    expect(world.tune.smokeEdge).toBe(1);
  });

  it('keeps the stamp solid further out, and is the soft stamp at 0', () => {
    expect(smokeStops(0)).toEqual([0.5, 0.78]);
    expect(smokeStops(DEFAULTS.smokeEdge)).toEqual(smokeStops(0));
    const [mid, rim] = smokeStops(HALF);
    expect(mid).toBeCloseTo(0.65, 9); expect(rim).toBeCloseTo(0.855, 9);
    // (at full strength the stops still go outward in order and end inside the stamp)
    const full = smokeStops(1);
    expect(full[0]).toBeGreaterThan(mid); expect(full[1]).toBeGreaterThan(full[0]); expect(full[1]).toBeLessThan(1);
  });

  it('gives each puff numbers of its own that do not change while it lasts', () => {
    let low = 1, high = 0, alike = 0;
    for (let i = 0; i < 400; i++) {
      const life = 0.8 + i * 0.0131, tone = 0.03 + ((i * 37) % 100) * 0.0025;
      const a = puffOwn(life, tone, 0), b = puffOwn(life, tone, 1);
      expect(puffOwn(life, tone, 0)).toBe(a);
      low = Math.min(low, a); high = Math.max(high, a);
      if (Math.abs(a - b) < 0.02) alike++;
    }
    expect(low).toBeGreaterThanOrEqual(0); expect(high).toBeLessThan(1);
    expect(low).toBeLessThan(0.05); expect(high).toBeGreaterThan(0.95);
    expect(alike).toBeLessThan(40);
  });

  it('varies the pale tops by about a quarter at half strength and leaves one in three off', () => {
    let bare = 0, least = 1, most = 1;
    for (let i = 0; i < 600; i++) {
      const life = 0.8 + i * 0.0097, tone = 0.03 + ((i * 53) % 100) * 0.0025;
      const size = topVary(puffOwn(life, tone, 0), HALF);
      least = Math.min(least, size); most = Math.max(most, size);
      if (topLeft(puffOwn(life, tone, 2), HALF) === 0) bare++;
    }
    expect(least).toBeGreaterThanOrEqual(0.75); expect(least).toBeLessThan(0.8);
    expect(most).toBeLessThanOrEqual(1.25); expect(most).toBeGreaterThan(1.2);
    expect(bare / 600).toBeGreaterThan(0.26); expect(bare / 600).toBeLessThan(0.4);
  });

  it('changes nothing at 0: every top as it was, and all of the smoke left', () => {
    for (const own of [0, 0.2, 0.5, 0.99]) { expect(topVary(own, 0)).toBe(1); expect(topLeft(own, 0)).toBe(1); }
    for (const far of [1, 0.8, 0.6, DEFAULTS.padFar]) expect(smokeHang(far, DEFAULTS.padFar, 0)).toBe(1);
  });

  it('thins what hangs behind only once the stack has gone, and with the pad', () => {
    const edge = HALF, small = DEFAULTS.padFar;
    // (smoke is made until the stack is 150 px up: all of it is there until then, so the tower is as covered as it was)
    for (const up of [0, 12, 43, 116, 150]) expect(smokeHang(farAt(up, small), small, edge)).toBe(1);
    const mid = smokeHang(farAt(330, small), small, edge), end = smokeHang(small, small, edge);
    expect(mid).toBeLessThan(1); expect(end).toBeLessThan(mid); expect(end).toBeCloseTo(0.5, 9);
    // (a pad that never recedes: nothing to thin by, and no division by nothing)
    expect(smokeHang(1, 1, edge)).toBe(1);
  });
});
