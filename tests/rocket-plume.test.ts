import { describe, expect, it } from 'vitest';
import { closeThin, flameWhole } from '../src/assets/flames';
import { PLUME, delugeOn, plumeGap } from '../src/core/scene';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { thinLook, type Weights, wholeLook } from '../src/flame3d';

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

/** The flames drawn whole (flame3d `wholeLook`): which flame gets which, and the values that give the flames as they were. */
describe('the flames drawn whole', () => {
  const only = (k: keyof Weights): Weights => ({ air: 0, high: 0, brake: 0, landing: 0, [k]: 1 });

  it('closes the booster\'s core in air and at the landing burn, and nothing of the ship\'s', () => {
    for (const k of ['air', 'landing'] as const) {
      expect(wholeLook(true, only(k), 0.7, 1, 1).close).toBeCloseTo(0.91);
      expect(wholeLook(false, only(k), 0.7, 1, 1)).toEqual({ close: 0, open: 0 });
    }
  });

  it('opens the ship\'s plume out of its nozzle above the clouds, and not the booster\'s', () => {
    expect(wholeLook(false, only('high'), 0.7, 1, 1)).toEqual({ close: 0, open: 1 });
    expect(wholeLook(true, only('high'), 0.7, 1, 1)).toEqual({ close: 0, open: 0 });
  });

  it('leaves the braking burn as it was', () => {
    for (const booster of [true, false]) expect(wholeLook(booster, only('brake'), 1, 1, 1)).toEqual({ close: 0, open: 0 });
  });

  it('gives the flames as they were at 0, and one shape where the looks are off', () => {
    for (const k of ['air', 'high', 'landing'] as const) for (const booster of [true, false]) expect(wholeLook(booster, only(k), 0, 0, 1)).toEqual({ close: 0, open: 0 });
    expect(wholeLook(false, only('high'), 0.7, 1, 0).open).toBe(0);
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect(flameWhole).toEqual({ close: DEFAULTS.flameClose, bell: DEFAULTS.plumeBell });
    readTune((name, d) => (name === '--rocket-flame-close' || name === '--rocket-plume-bell' ? 0 : d), world);
    expect(flameWhole).toEqual({ close: 0, bell: 0 });
    readTune((_, d) => d, world);
  });

  it('takes a flame under about 12 px wide as too narrow for two colours', () => {
    expect(thinLook(closeThin[0] - 2)).toBe(1);
    expect(thinLook(closeThin[1] + 2)).toBe(0);
    expect(thinLook(11.5)).toBeGreaterThan(0.3);
    expect(thinLook(11.5)).toBeLessThan(0.7);
  });
});
