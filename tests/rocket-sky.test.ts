import { describe, expect, it } from 'vitest';
import { birdBeat, birdEscape, birdPoint, skyBirds } from '../src/assets/birds';
import { cloudBand, cloudCut, cloudFamilies, cloudSplit, cloudTravel } from '../src/assets/clouds';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { SPLIT, cloudKind, createBirdPlan, edgeFade, splitCurl, splitGap } from '../src/flight/atmos';

/** The sky over the pad (flight/atmos.ts with assets/clouds.ts and assets/birds.ts): the kinds of cloud, the strip's edges, a split cloud, the birds. */
describe('the three kinds of cloud', () => {
  it('go by height: wisps on top, the level-based ones in the middle, the heavy banks low', () => {
    expect(cloudKind(0.94)).toBe(0);
    expect(cloudKind(0.8)).toBe(0);
    expect(cloudKind(0.79)).toBe(1);
    expect(cloudKind(0.65)).toBe(1);
    expect(cloudKind(0.5)).toBe(2);
    // the same bands as the pack's own
    const fams = [cloudFamilies.high, cloudFamilies.middle, cloudFamilies.low];
    for (const share of [0.5, 0.64, 0.65, 0.72, 0.8, 0.9]) expect(cloudBand(share)).toBe(fams[cloudKind(share)]);
  });

  it('are thin on top and heavy below, each in four shapes of nine to twelve puffs', () => {
    const tallest = (f: (typeof cloudFamilies)[keyof typeof cloudFamilies]) => Math.max(...f.variants.flat().map((p) => p[2]));
    expect(tallest(cloudFamilies.high)).toBeLessThanOrEqual(5);
    expect(tallest(cloudFamilies.middle)).toBeGreaterThan(10);
    expect(tallest(cloudFamilies.low)).toBeGreaterThan(tallest(cloudFamilies.middle));
    for (const f of Object.values(cloudFamilies)) {
      expect(f.variants.length).toBe(4);
      for (const v of f.variants) { expect(v.length).toBeGreaterThanOrEqual(9); expect(v.length).toBeLessThanOrEqual(12); }
    }
  });
});

describe("the strip's edge", () => {
  it('has let a puff go by the time its own drawn edge gets there', () => {
    // a puff 30 px across each way, a fade 34 px long
    expect(edgeFade(30, 30, 34)).toBe(0); // its edge is on the strip's: nothing left to cut
    expect(edgeFade(10, 30, 34)).toBe(0); // partly over it
    expect(edgeFade(64, 30, 34)).toBe(1); // a fade's length clear of it
    expect(edgeFade(47, 30, 34)).toBeCloseTo(0.5, 5);
  });

  it('showed a cut before: half a puff was still there with its middle 20 px from the edge', () => {
    // (the old rule faded on the middle alone: a 30 px puff was at half strength with a third of it over the edge)
    expect(edgeFade(20, 0, 40)).toBeCloseTo(0.5, 5);
    expect(edgeFade(20, 30, 40)).toBe(0);
  });
});

describe('a cloud the stack goes through', () => {
  it('opens in a third of a second, drifts shut over a couple and is whole again', () => {
    expect(splitGap(0)).toBe(0);
    expect(splitGap(cloudSplit.openMs)).toBe(1);
    expect(splitGap(SPLIT.shutFrom)).toBe(1);
    const mid = splitGap(SPLIT.shutFrom + SPLIT.shutMs / 2);
    expect(mid).toBeCloseTo(0.5, 5);
    expect(splitGap(SPLIT.end)).toBe(0);
    expect(SPLIT.shutMs).toBeGreaterThanOrEqual(2000);
    // never a step: no two samples 16 ms apart differ by more than a tenth of the way
    for (let ms = 0; ms < SPLIT.end; ms += 16) expect(Math.abs(splitGap(ms + 16) - splitGap(ms))).toBeLessThan(0.1);
  });

  it('has its edges rolled back while it is open, flat again before it has shut', () => {
    expect(splitCurl(0)).toBe(0);
    expect(splitCurl(cloudSplit.curlFromMs + cloudSplit.curlMs)).toBe(1);
    expect(splitCurl(SPLIT.flatFrom + SPLIT.flatMs)).toBe(0);
    expect(SPLIT.flatFrom + SPLIT.flatMs).toBeLessThan(SPLIT.end);
  });

  it('parts into two uneven pieces, the smaller one going farther', () => {
    const w = 38;
    for (const x of [0, 3, -3, 20, -30]) {
      const cut = cloudCut(x, w);
      expect(Math.abs(cut)).toBeGreaterThanOrEqual(0.18 * w - 1e-9); // never down the middle
      expect(Math.abs(cut)).toBeLessThanOrEqual(0.4 * w + 1e-9);
      const left = cloudTravel(-1, w, cut), right = cloudTravel(1, w, cut);
      expect(left).toBeLessThan(0);
      expect(right).toBeGreaterThan(0);
      // (a cut right of the middle leaves the smaller piece on the right)
      if (cut > 0) expect(right).toBeGreaterThan(-left); else expect(-left).toBeGreaterThan(right);
    }
  });
});

describe('the birds', () => {
  it('never come in the first parked spell where the pad crew comes, and not at all at 0', () => {
    const plan = createBirdPlan(() => 0);
    expect(plan(100, 50)).toBe(Infinity); // the page's first spell is the crew's
    expect(plan(100, 50)).toBeLessThan(Infinity);
    expect(plan(0, 50)).toBe(Infinity);
    expect(createBirdPlan(() => 0)(100, 0)).toBeLessThan(Infinity); // no crew: the first spell is free
  });

  it('come in the set share of the spells, some seconds after the rocket has parked', () => {
    let n = 0;
    const rolls = [0.14, 0.5, 0.16, 0.5];
    const plan = createBirdPlan(() => rolls[n++ % rolls.length]);
    plan(15, 50);
    const wait = plan(15, 50); // 14 of 100 is inside 15 percent
    expect(wait).toBeGreaterThanOrEqual(14);
    expect(wait).toBeLessThanOrEqual(30);
    expect(plan(15, 50)).toBe(Infinity); // 16 of 100 is not
  });

  it('have a chance the host may set, and 0 turns them off', () => {
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect(world.tune.birds).toBe(DEFAULTS.birds);
    readTune((name, d) => (name === '--rocket-birds' ? 0 : d), world);
    expect(world.tune.birds).toBe(0);
    readTune((name, d) => (name === '--rocket-birds' ? 250 : d), world);
    expect(world.tune.birds).toBe(100);
  });

  it('beat a few times and then glide for most of the cycle', () => {
    for (const bird of skyBirds) {
      const [, , , , , beat, cycle] = bird.beatMs;
      expect(beat / cycle).toBeLessThan(0.25);
      // in the glide the pose is the glide's own
      const at = (cycle - bird.phaseMs + beat + 200) % cycle;
      expect(birdBeat(bird, at)).toBe(0);
      // and the outline never tears between one pose and the next: a point moves under 2 px in 16 ms
      for (let ms = 0; ms < cycle; ms += 16) for (let i = 0; i < 24; i++) expect(Math.abs(birdPoint(bird, birdBeat(bird, ms + 16), i) - birdPoint(bird, birdBeat(bird, ms), i))).toBeLessThan(2);
    }
  });

  it('turn away within a second of the engines lighting, the second bird after the first', () => {
    expect(skyBirds[1].delayMs).toBeGreaterThan(skyBirds[0].delayMs);
    const last = birdEscape[birdEscape.length - 1];
    expect(last[0] + skyBirds[1].delayMs).toBeLessThanOrEqual(1125);
    expect(last[5]).toBe(0); // gone
    expect(last[2]).toBeLessThan(0); // up
  });
});
