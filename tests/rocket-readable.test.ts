import { describe, expect, it } from 'vitest';
import { flinch, flinchAt } from '../src/assets/dodge';
import { coolValue } from '../src/assets/flames';
import { relay, relayDark, relayHoldMost, relayWhite } from '../src/assets/gear-jobs';
import { looks } from '../src/assets/looks';
import { hotStage } from '../src/assets/staging-light';
import { CUE_MS, GLINT, glintMs, glintRuns } from '../src/booster3d';
import { type Matrix, REACT, lampAt } from '../src/core/sea';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { type Weights, coolHeld, coolLook } from '../src/flame3d';

/** The small effects made large, long or dark enough to be seen at a reader's size: each change is a hold, a size or a contrast, never a new motion. */
describe('the porthole in a dodge', () => {
  it('shuts most of the way for a moment as the alarm begins, and is back before half a second is over', () => {
    const end = flinch.keys[flinch.keys.length - 1][0];
    expect(flinchAt(-1)).toBe(0);
    expect(flinchAt(0)).toBe(0);
    expect(flinchAt(150)).toBe(1);
    expect(flinchAt(end)).toBe(0);
    expect(flinchAt(end + 500)).toBe(0);
    expect(end).toBeLessThan(500);
    // it never shuts all the way: the glass is still there
    expect(flinch.depth).toBeGreaterThan(0.4);
    expect(flinch.depth).toBeLessThan(0.8);
    // no step on the way in or out
    for (let ms = 0; ms < end; ms += 8) expect(Math.abs(flinchAt(ms + 8) - flinchAt(ms))).toBeLessThan(0.2);
  });
});

describe('a relay\'s lights, held', () => {
  const STOPS = [0, 1, 2, 3] as const;
  const lit = (ms: number, hold: number) => STOPS.filter((s) => relayWhite(ms, s, hold) > 0.001);

  it('are the recorded ones at a hold of 1', () => {
    for (const s of STOPS) {
      expect(relayDark(s)).toBe(relay[s][3]);
      expect(relayDark(s, 1)).toBe(relay[s][3]);
      expect(relayWhite((relay[s][1] + relay[s][2]) / 2, s)).toBe(relay[s][4]);
      expect(relayWhite(relay[s][3], s)).toBe(0);
    }
  });

  it('begin when they did and stay on longer, each for over half a second at the default', () => {
    const hold = DEFAULTS.relayHold;
    for (const s of STOPS) {
      expect(relayWhite(relay[s][0], s, hold)).toBe(0);
      expect(relayWhite(relay[s][1], s, hold)).toBe(relay[s][4]);
      expect(relayWhite(relay[s][3], s, hold)).toBe(relay[s][4]);
      expect(relayDark(s, hold) - relay[s][0]).toBeGreaterThan(500);
      expect(relayWhite(relayDark(s, hold), s, hold)).toBe(0);
    }
  });

  it('never has two alight at once, at the default hold or at the most a host may ask', () => {
    for (const hold of [DEFAULTS.relayHold, relayHoldMost, 99]) {
      for (let ms = 0; ms < relayDark(3, hold) + 100; ms += 5) expect(lit(ms, hold).length).toBeLessThanOrEqual(1);
      for (const s of [0, 1, 2] as const) expect(relayDark(s, hold)).toBeLessThan(relay[s + 1][0]);
    }
    expect(DEFAULTS.relayHold).toBeLessThanOrEqual(relayHoldMost);
  });
});

describe('the glow left in the bells, held', () => {
  const brake: Weights = { air: 0, high: 0, brake: 1, landing: 0 };
  const end = 680;

  it('is the recorded glow at a hold of 1', () => {
    for (const ms of [-1, 0, 140, 430, end]) {
      const a = coolLook(ms, brake, 1), b = coolHeld(ms, brake, 1, 1);
      expect(b.a).toBeCloseTo(a.a, 9);
      expect(b.band).toBeCloseTo(a.band, 9);
    }
  });

  it('lasts the hold times as long, starts higher up the bell and draws back to the lip', () => {
    const hold = looks.coolHold;
    expect(coolHeld(end, brake, 1, hold).a).toBeGreaterThan(0.3);
    expect(coolHeld(end * hold, brake, 1, hold).a).toBe(0);
    expect(coolHeld(0, brake, 1, hold).band).toBeGreaterThan(coolLook(0, brake, 1).band);
    let was = Number.POSITIVE_INFINITY;
    for (let ms = 0; ms <= end * hold; ms += 40) { const band = coolHeld(ms, brake, 1, hold).band; expect(band).toBeLessThanOrEqual(was); was = band; }
  });

  it('starts hot and pales: all of the heat at cutoff, none when the glow is gone, and nothing before cutoff', () => {
    const hold = looks.coolHold;
    expect(coolHeld(-1, brake, 1, hold).hot).toBe(0);
    expect(coolHeld(0, brake, 1, hold).hot).toBe(1);
    expect(coolHeld(end * hold, brake, 1, hold).hot).toBe(0);
    expect(coolHeld(300, brake, 1, hold).hot).toBeCloseTo(coolValue('brake', 300 / hold, 1) / coolValue('brake', 0, 1), 9);
  });
});

describe('the steel\'s glint under the staging light', () => {
  it('runs on a slower clock than the light and outlives it, and is over when its own lane is', () => {
    expect(GLINT.slow).toBeGreaterThan(1);
    expect(glintMs(CUE_MS)).toBeLessThan(CUE_MS);
    expect(glintRuns(undefined)).toBe(false);
    expect(glintRuns(-1)).toBe(false);
    expect(glintRuns(0)).toBe(true);
    expect(glintRuns(CUE_MS + 1)).toBe(true);
    // the lane's last lit row is the end
    const last = hotStage.findIndex((row, i) => i > 0 && row[6] === 0 && hotStage[i - 1][6] > 0);
    expect(last).toBeGreaterThan(0);
    expect(glintRuns(hotStage[last][0] * GLINT.slow - 1)).toBe(true);
    expect(glintRuns(hotStage[last][0] * GLINT.slow)).toBe(false);
    // still short: it is a glint, not a lamp
    expect(hotStage[last][0] * GLINT.slow).toBeLessThan(700);
  });
});

describe('the mast\'s lamp, lit larger', () => {
  it('is drawn the asked number of times its size, at the same place and strength', () => {
    const a: Matrix = [9, 9, 9, 9, 9, 9], b: Matrix = [9, 9, 9, 9, 9, 9], ms = REACT.secured + 900;
    expect(lampAt(ms, b, DEFAULTS.seaLamp)).toBe(lampAt(ms, a));
    expect(b[0]).toBeCloseTo(a[0] * DEFAULTS.seaLamp, 9);
    expect(b[3]).toBeCloseTo(a[3] * DEFAULTS.seaLamp, 9);
    expect([b[4], b[5]]).toEqual([a[4], a[5]]);
    expect(lampAt(REACT.secured - 1, b, DEFAULTS.seaLamp)).toBe(0);
  });
});

describe('the strengths a host may set for them', () => {
  const NAMES = ['--rocket-stage-glint', '--rocket-cooling-hold', '--rocket-cooling-tint', '--rocket-dodge-flinch', '--rocket-bird-size', '--rocket-relay-hold', '--rocket-sea-lamp'];
  const read = (w: Tuned) => [w.tune.stageGlint, w.tune.coolHold, w.tune.coolTint, w.tune.dodgeFlinch, w.tune.birdSize, w.tune.relayHold, w.tune.seaLamp];

  it('have their defaults, are held to their ranges, and the flame is told its two', () => {
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect(read(world)).toEqual([DEFAULTS.stageGlint, DEFAULTS.coolHold, DEFAULTS.coolTint, DEFAULTS.dodgeFlinch, DEFAULTS.birdSize, DEFAULTS.relayHold, DEFAULTS.seaLamp]);
    expect([looks.coolHold, looks.coolTint]).toEqual([DEFAULTS.coolHold, DEFAULTS.coolTint]);
    readTune((name, d) => (NAMES.includes(name) ? 0 : d), world);
    expect(read(world)).toEqual([0, 0.5, 0, 0, 0.5, 1, 0.5]);
    expect([looks.coolHold, looks.coolTint]).toEqual([0.5, 0]);
    readTune((name, d) => (NAMES.includes(name) ? 99 : d), world);
    expect(read(world)).toEqual([2, 5, 1, 1, 2.5, 6, 2.5]);
    readTune((_, d) => d, world);
    expect([looks.coolHold, looks.coolTint]).toEqual([DEFAULTS.coolHold, DEFAULTS.coolTint]);
  });
});
