import { describe, expect, it } from 'vitest';
import { PLUME, delugeOn, plumeGap } from '../src/core/scene';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';

/** The plume of a launch (core/scene.ts): when the deluge runs, and the channel the smoke leaves round the stack. */
describe('the deluge', () => {
  it('comes on a moment before the engines light, runs through ignition and goes off once the stack has left', () => {
    expect(delugeOn(Infinity, -1, 0)).toBe(false); // standing on the pad, no launch due
    expect(delugeOn(PLUME.lead + 400, -1, 0)).toBe(false); // early in the count
    expect(delugeOn(PLUME.lead - 1, -1, 0)).toBe(true);
    expect(delugeOn(-50, -1, 0)).toBe(true); // the beat is over and ignition waits a frame
    expect(delugeOn(Infinity, 0, 0)).toBe(true); // lit
    expect(delugeOn(Infinity, 1.5, PLUME.offUp - 1)).toBe(true);
    expect(delugeOn(Infinity, 2.6, PLUME.offUp + 1)).toBe(false);
  });

  it('does not run on under a stack that never gets away', () => {
    expect(delugeOn(Infinity, PLUME.offAge + 0.1, 0)).toBe(false);
  });

  it('has a strength the host may set, and 0 turns it off', () => {
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect(world.tune.deluge).toBe(DEFAULTS.deluge);
    expect(DEFAULTS.deluge).toBeGreaterThan(0);
    readTune((name, d) => (name === '--rocket-deluge' ? 0 : d), world);
    expect(world.tune.deluge).toBe(0);
    readTune((name, d) => (name === '--rocket-deluge' ? 9 : d), world);
    expect(world.tune.deluge).toBe(2);
  });
});

describe('the channel between the two banks of smoke', () => {
  it('is shut along the ground, where the skirt of steam runs across the foot of the tower', () => {
    expect(plumeGap(0)).toBe(0);
    expect(plumeGap(3)).toBe(0);
  });

  it('is a V: wider than the stack by its nose, and wider the higher', () => {
    // (the stack is about 8 px wide and stands 2 px left of the channel's middle; the tower's far side is about 12 px right of it)
    expect(plumeGap(14)).toBeGreaterThan(PLUME.mid + 4);
    expect(plumeGap(40)).toBeGreaterThan(12);
    for (let h = 0; h < 200; h += 4) expect(plumeGap(h + 4)).toBeGreaterThanOrEqual(plumeGap(h));
  });

  it('shuts behind the stack once its bells are well past, and not before', () => {
    const wake = 120;
    expect(plumeGap(wake, wake)).toBe(plumeGap(wake)); // at the bells: open
    expect(plumeGap(wake - 10, wake)).toBeCloseTo(plumeGap(wake - 10)); // just under them: still open
    expect(plumeGap(wake - 25, wake)).toBeLessThan(plumeGap(wake - 25));
    expect(plumeGap(wake - PLUME.shut - 10, wake)).toBe(0);
    expect(plumeGap(20, wake)).toBe(0);
  });
});
