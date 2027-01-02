import { describe, expect, it } from 'vitest';
import { MARK_LIFE, MARK_SIZE } from '../src/flight/particles';
import { type Tuned, readTune } from '../src/core/tune';
import { SALUTE_DEG, SALUTE_PEAK, SALUTE_REST, SALUTE_S, saluteBank, saluteDue, saluteHad } from '../src/core/arc';

/** The salute at the page's end (core/arc.ts; flight/flight `quietLap` asks `saluteDue` each frame and draws `saluteBank`). */
describe("the salute at the page's end", () => {
  // a page of 3900 px in a window of 900: 3000 px of scroll, and the end counts from 150 px short of it
  const max = 3000, vh = 900, bottom = 150;

  it('is due with the page at rest near its end', () => {
    expect(saluteDue(max, max, SALUTE_REST, false, vh, bottom)).toBe(true);
    expect(saluteDue(max - 150, max, 5000, false, vh, bottom)).toBe(true);
  });

  it('once where it has been had', () => {
    expect(saluteDue(max, max, 5000, true, vh, bottom)).toBe(false);
  });

  it('is had once a page, by its path, and going back to one does not repeat it', () => {
    const pages = new Set(['/journal']);
    expect(saluteHad(2, true, pages, '/guide')).toBe(false);
    expect(saluteHad(2, true, pages, '/journal')).toBe(true);
  });

  it('at 1 is had once a visit, whatever the page', () => {
    expect(saluteHad(1, true, new Set(), '/guide')).toBe(true);
    expect(saluteHad(1, false, new Set(['/guide']), '/guide')).toBe(false);
  });

  it('not while the page still moves, nor short of its end', () => {
    expect(saluteDue(max, max, SALUTE_REST - 1, false, vh, bottom)).toBe(false);
    expect(saluteDue(max - 151, max, 5000, false, vh, bottom)).toBe(false);
    expect(saluteDue(0, max, 5000, false, vh, bottom)).toBe(false);
  });

  it('never on a page shorter than two windows, even at its end', () => {
    expect(saluteDue(899, 899, 5000, false, vh, bottom)).toBe(false);
    expect(saluteDue(0, 0, 5000, false, vh, bottom)).toBe(false);
    expect(saluteDue(900, 900, 5000, false, vh, bottom)).toBe(true);
    // (a window not measured yet is no window)
    expect(saluteDue(max, max, 5000, false, 0, bottom)).toBe(false);
  });

  it("whatever the end is tuned to, it lies in the page's lower half", () => {
    expect(saluteDue(400, 1000, 5000, false, vh, 5000)).toBe(false);
    expect(saluteDue(500, 1000, 5000, false, vh, 5000)).toBe(true);
    expect(saluteDue(1000, 1000, 5000, false, vh, 0)).toBe(true);
    expect(saluteDue(999, 1000, 5000, false, vh, -20)).toBe(false);
  });

  it('rocks one way, as far the other, and comes level: at rest at both ends and at each turn', () => {
    expect(saluteBank(0)).toBe(0); expect(saluteBank(SALUTE_S)).toBeCloseTo(0, 9);
    expect(saluteBank(-1)).toBe(0); expect(saluteBank(SALUTE_S + 1)).toBeCloseTo(0, 9);
    expect(saluteBank(0.25 * SALUTE_S)).toBeCloseTo(SALUTE_DEG, 9);
    expect(saluteBank(0.5 * SALUTE_S)).toBeCloseTo(0, 9);
    expect(saluteBank(0.75 * SALUTE_S)).toBeCloseTo(-SALUTE_DEG, 9);
    const h = 1e-4, rate = (s: number) => (saluteBank(s + h) - saluteBank(s - h)) / (2 * h);
    for (const u of [0.001, 0.25, 0.75, 0.999]) expect(Math.abs(rate(u * SALUTE_S))).toBeLessThan(2);
  });

  it('never turns faster than its peak, and never jumps', () => {
    const dt = 1 / 240;
    let top = 0, far = 0;
    for (let s = 0; s < SALUTE_S; s += dt) { top = Math.max(top, Math.abs(saluteBank(s + dt) - saluteBank(s)) / dt); far = Math.max(far, Math.abs(saluteBank(s))); }
    expect(top).toBeLessThanOrEqual(SALUTE_PEAK + 1e-6); expect(top).toBeGreaterThan(SALUTE_PEAK - 2);
    expect(far).toBeLessThanOrEqual(SALUTE_DEG + 1e-9);
    // 20 deg each way at no more than 60 deg/s, eased, takes a little over a second and a half
    expect(SALUTE_S).toBeGreaterThan(1.4); expect(SALUTE_S).toBeLessThan(1.8);
  });

  it('reads how plainly its puffs show from the tune: 1 by default, clamped; a marked puff is larger and lasts about half a second, an unmarked one is as it was', () => {
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect(world.tune.puffMark).toBe(1);
    readTune((name, d) => (name === '--rocket-puff-mark' ? 9 : d), world);
    expect(world.tune.puffMark).toBe(1.5);
    readTune((name, d) => (name === '--rocket-puff-mark' ? -1 : d), world);
    expect(world.tune.puffMark).toBe(0);
    // (the salute's puff lasts 263 ms unmarked and is 1.015 of a thruster puff's size)
    const life = (mark: number) => 263 * (1 + MARK_LIFE * mark), size = (mark: number) => 1.015 * (1 + MARK_SIZE * mark);
    expect([life(0), size(0)]).toEqual([263, 1.015]);
    expect(life(1)).toBeGreaterThan(450); expect(life(1)).toBeLessThan(600);
    expect(size(1) / size(0)).toBeGreaterThan(1.5); expect(size(1.5) / size(0)).toBeLessThan(3);
  });
});
