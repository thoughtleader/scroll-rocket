import { describe, expect, it } from 'vitest';
import { looks } from '../src/assets/looks';
import { KEY, KEY_PTS, keyGrow, keyNear, keyOutline } from '../src/booster3d';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { farRungs, padKeyline, towerSimple } from '../src/flight/padDepth';

/** The catch at a reader's size: an ink line round the booster once it is small, and a far tower drawn with a few even rungs. */
const BARGE = 0.589, TOWER = 0.3245; // px per unit of a booster down on the barge and in the far tower's arms, as measured in a 1440 by 900 window

describe('the keyline round a small booster', () => {
  it('is all there at the sizes it lands at, and gone while the booster is still large', () => {
    expect(keyNear(TOWER)).toBe(1);
    expect(keyNear(BARGE)).toBe(1);
    expect(keyNear(1.3)).toBe(0);
    expect(keyNear(2.5)).toBe(0);
    // it comes in as the booster falls away, with no step
    for (let u = 2; u > 0.2; u -= 0.01) { expect(keyNear(u - 0.01)).toBeGreaterThanOrEqual(keyNear(u)); expect(keyNear(u - 0.01) - keyNear(u)).toBeLessThan(0.04); }
  });

  it('is under a pixel wide on the page at any size, and never reaches far out of a booster too small to see', () => {
    for (const u of [TOWER, BARGE, 0.8, 1.1]) { expect(keyGrow(u) * u).toBeCloseTo(KEY.px, 6); expect(keyGrow(u) * u).toBeLessThan(1); }
    expect(keyGrow(0.05)).toBe(KEY.reach);
    expect(keyGrow(0)).toBe(KEY.reach);
  });

  const strip = (g: number, w: number, h: number) => { const out = new Float32Array(KEY_PTS * 6); keyOutline(out, g, w, h); return out; };
  /** Whether a point is inside the hull's own shape: the body between the flare and the rim, with the fins left out. */
  const inHull = (x: number, y: number) => Math.abs(x) < 6 - 1e-6 && y > -20.1 && y < 21.9;

  it('sits on the hull\'s outline and reaches out of it, never into the hull', () => {
    for (const u of [TOWER, BARGE, 0.9]) {
      const g = keyGrow(u), out = strip(g, 4.8, 2.4);
      for (let i = 0; i < KEY_PTS; i++) {
        const x = out[6 * i], y = out[6 * i + 1], ox = out[6 * i + 3], oy = out[6 * i + 4];
        expect(inHull(ox, oy)).toBe(false);
        // the outer corner is as far out as the line is wide, or a miter's worth more at a corner
        const far = Math.hypot(ox - x, oy - y);
        expect(far).toBeGreaterThan(g * 0.99);
        expect(far).toBeLessThan(g * 1.6);
        expect(out[6 * i + 2]).toBe(0);
      }
    }
  });

  it('is the same on both sides, open at the tail, and goes round the fins as they stand', () => {
    const out = strip(1.5, 4.8, 2.4);
    for (let i = 0; i < KEY_PTS / 2; i++) {
      const j = KEY_PTS - 1 - i;
      expect(out[6 * j]).toBeCloseTo(-out[6 * i], 5); expect(out[6 * j + 1]).toBeCloseTo(out[6 * i + 1], 5);
      expect(out[6 * j + 3]).toBeCloseTo(-out[6 * i + 3], 5); expect(out[6 * j + 4]).toBeCloseTo(out[6 * i + 4], 5);
    }
    // it starts and ends at the bells' outer corners, the lowest points: nothing closes the tail, where the flame comes out
    expect(out[0]).toBeGreaterThan(6); expect(out[6 * (KEY_PTS - 1)]).toBeLessThan(-6);
    expect(out[1]).toBe(out[6 * (KEY_PTS - 1) + 1]);
    for (let i = 1; i < KEY_PTS - 1; i++) expect(out[6 * i + 1]).toBeGreaterThan(out[1]);
    // the fins: out to their tips at a roll of 0, nearly flat to the hull when they are edge on or folded
    const xs = (o: Float32Array) => Math.max(...Array.from({ length: KEY_PTS }, (_, i) => o[6 * i]));
    expect(xs(out)).toBeCloseTo(6 + 4.8, 5);
    expect(xs(strip(1.5, 0, 2.4))).toBeLessThan(7.2);
  });
});

describe('the far tower', () => {
  it('is drawn simply only under the tuned size, never at home, and never when the tune is 0', () => {
    expect(towerSimple(0.55, 0.7, false)).toBe(true);
    expect(towerSimple(0.75, 0.7, false)).toBe(false);
    expect(towerSimple(1, 0.7, false)).toBe(false);
    expect(towerSimple(0.3, 0, false)).toBe(false);
    expect(towerSimple(0.3, 0, true)).toBe(false);
    expect(towerSimple(1, 1, true)).toBe(false);
    expect(towerSimple(0.99, 1, false)).toBe(true);
  });

  it('changes once as the size crosses the line, not back and forth at it', () => {
    let now = false, changes = 0;
    const step = (f: number) => { const next = towerSimple(f, 0.7, now); if (next !== now) { now = next; changes++; } };
    // down through the line with a wobble on it, and back up the same way
    for (let i = 0; i <= 200; i++) step(0.9 - 0.3 * (i / 200) + 0.008 * Math.sin(i * 1.7));
    expect(now).toBe(true); expect(changes).toBe(1);
    for (let i = 0; i <= 200; i++) step(0.6 + 0.3 * (i / 200) + 0.008 * Math.sin(i * 1.7));
    expect(now).toBe(false); expect(changes).toBe(2);
  });

  it('has even rungs a whole number of device pixels apart, with paper between them', () => {
    for (const d of [1, 1.5, 2, 3]) for (let f = 0.15; f <= 0.9; f += 0.01) {
      const { one, pitch } = farRungs(f, d);
      expect(Math.abs(one * d - Math.round(one * d))).toBeLessThan(1e-9);
      expect(Math.abs(pitch * d - Math.round(pitch * d))).toBeLessThan(1e-9);
      expect(one * d).toBeGreaterThanOrEqual(1);
      // at least two lines' worth of paper between one rung and the next
      expect(pitch).toBeGreaterThanOrEqual(3 * one - 1e-9);
    }
    // from high up, on a plain screen: 1 px rungs 4 px apart, so five of them under the top one on a mast 24 px tall
    expect(farRungs(0.55, 1)).toEqual({ one: 1, pitch: 4 });
  });

  it('gives a booster in its arms the whole keyline while far, and none at home', () => {
    expect(padKeyline(0.55)).toBe(1);
    expect(padKeyline(0.7)).toBe(1);
    expect(padKeyline(0.95)).toBe(0);
    expect(padKeyline(1)).toBe(0);
    for (let f = 0.5; f < 1; f += 0.01) expect(padKeyline(f + 0.01)).toBeLessThanOrEqual(padKeyline(f));
  });
});

describe('the two strengths a host may set', () => {
  it('have their defaults, are held to 0 to 1, and the 3D booster is told its line\'s', () => {
    const world = {} as Tuned, NAMES = ['--rocket-keyline', '--rocket-tower-far'];
    readTune((_, d) => d, world);
    expect([world.tune.keyline, world.tune.towerFar]).toEqual([0.6, 0.7]);
    expect([world.tune.keyline, world.tune.towerFar]).toEqual([DEFAULTS.keyline, DEFAULTS.towerFar]);
    expect(looks.keyline).toBe(0.6);
    readTune((name, d) => (NAMES.includes(name) ? -3 : d), world);
    expect([world.tune.keyline, world.tune.towerFar, looks.keyline]).toEqual([0, 0, 0]);
    readTune((name, d) => (NAMES.includes(name) ? 99 : d), world);
    expect([world.tune.keyline, world.tune.towerFar, looks.keyline]).toEqual([1, 1, 1]);
    readTune((_, d) => d, world);
    expect(looks.keyline).toBe(DEFAULTS.keyline);
  });
});
