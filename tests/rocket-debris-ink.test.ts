import { describe, expect, it } from 'vitest';
import { PIECES } from '../src/core/swarm';
import { DEFAULTS, debrisLook, readTune, type Tuned } from '../src/core/tune';
import { paled, ringGap, ringLine, shardBatch, shardSecond, turnsSilver } from '../src/sats3d';

/** The black shards of the swarm's list (its odd places), and how many of them are drawn silver at a tone. */
const BLACK = Array.from({ length: PIECES / 2 }, (_, j) => 2 * j + 1);
const turned = (tone: number) => BLACK.filter((i) => turnsSilver(i, tone)).length;
const read = (vars: Record<string, number>) => {
  const world = { tune: DEFAULTS, r3dCfg: 1, r3dBankCfg: 1, r3dDepthCfg: 1, r3dScaleCfg: 1, r3dPark: 0.55, r3dFloor: 12, r3dFadeCfg: 0 } as Tuned;
  readTune((name, d) => vars[name] ?? d, world);
  return world.tune;
};

describe('the wreckage in the drawing\'s ink', () => {
  it('at tone 0 nothing is changed: no black shard is drawn silver and none pales', () => {
    expect(turned(0)).toBe(0);
    for (const age of [0, 20, 39, 60]) expect(paled(age, 40, 0)).toBe(0);
  });

  it('black goes from half of the plain shards to a quarter at tone 1, a shard at a time, and one drawn silver stays so at every higher tone', () => {
    expect(turned(1)).toBe(BLACK.length / 2);
    expect(turned(0.7)).toBe((BLACK.length * 3) / 8);
    let before = new Set<number>();
    for (let tone = 0; tone <= 1.001; tone += 0.05) {
      const now = new Set(BLACK.filter((i) => turnsSilver(i, tone)));
      for (const i of before) expect(now.has(i)).toBe(true);
      before = now;
    }
    // (spread through a burst: of any eight black shards after each other, the same share)
    for (let from = 0; from + 8 <= BLACK.length; from += 8) expect(BLACK.slice(from, from + 8).filter((i) => turnsSilver(i, 1)).length).toBe(4);
  });

  it('a plain shard keeps its ink for the first half of its life, then pales evenly to the tone at its end and no further', () => {
    expect(paled(10, 40, 0.7)).toBe(0);
    expect(paled(20, 40, 0.7)).toBe(0);
    expect(paled(30, 40, 0.7)).toBeCloseTo(0.35, 6);
    expect(paled(40, 40, 0.7)).toBeCloseTo(0.7, 6);
    expect(paled(55, 40, 0.7)).toBeCloseTo(0.7, 6);
    // (a piece that lasts for ever never pales)
    expect(paled(500, Infinity, 1)).toBe(0);
  });
});

describe('the first strike\'s ring as a drawn mark', () => {
  it('at 1 it is the closed band it was: 18 % of its radius, no gaps', () => {
    expect(ringLine(1)).toBeCloseTo(0.18, 6);
    expect(ringGap(1)).toBe(0);
  });

  it('at the shipped 0.4 it is a line of 2 px or less at the largest it is seen on the page, in strokes with gaps', () => {
    // (the ring is seen from about 20 px to about 34 px in radius at a reader's size)
    expect(ringLine(DEFAULTS.strikeRing) * 34).toBeLessThanOrEqual(2);
    expect(ringLine(DEFAULTS.strikeRing) * 27).toBeGreaterThan(1.2);
    expect(ringGap(DEFAULTS.strikeRing)).toBeGreaterThan(0.15);
    expect(ringGap(DEFAULTS.strikeRing)).toBeLessThan(0.4);
  });

  it('it thins all the way to nothing, and never grows past the old band or opens its gaps wider than at the shipped value', () => {
    expect(ringLine(0)).toBe(0);
    let last = 0;
    for (let k = 0; k <= 1.001; k += 0.1) { const w = ringLine(k); expect(w).toBeGreaterThanOrEqual(last); last = w; }
    expect(ringLine(3)).toBeCloseTo(0.18, 6);
    expect(ringGap(0)).toBe(ringGap(DEFAULTS.strikeRing));
    expect(ringGap(0.7)).toBeCloseTo(ringGap(0.4) / 2, 6);
  });
});

describe('their two tune variables', () => {
  it('ship at 0.7 and 0.4, and are handed to the drawing as read', () => {
    const t = read({});
    expect([t.wreckTone, t.strikeRing]).toEqual([0.7, 0.4]);
    expect(debrisLook).toMatchObject({ tone: 0.7, ring: 0.4 });
  });

  it('the off values are 0 and 1, and a value out of range is held to its end', () => {
    const off = read({ '--rocket-wreck-tone': 0, '--rocket-strike-ring': 1 });
    expect([off.wreckTone, off.strikeRing]).toEqual([0, 1]);
    expect(debrisLook).toMatchObject({ tone: 0, ring: 1 });
    const far = read({ '--rocket-wreck-tone': 5, '--rocket-strike-ring': -2 });
    expect([far.wreckTone, far.strikeRing]).toEqual([1, 0]);
    read({});
  });
});

describe('a piece that comes for the ship in the full ink', () => {
  it('is drawn among the black whatever it was, and a rock\'s piece and a silver one end in the ink', () => {
    // a silver shard (an even place): among the black, wearing the pale shard's colours as it sets off and none of them once it is in its ink
    expect(shardBatch(4, 0, true)).toBe(1);
    for (const tone of [0, 0.7]) expect([shardSecond(4, 1, tone, 1, true), shardSecond(4, 1, tone, 0, true)]).toEqual([1, 0]);
    // a rock's piece stays in its batch and goes into that batch's second set, which is the ink
    expect(shardBatch(4, 1, true)).toBe(2);
    expect([shardSecond(4, 2, 0.7, 1, true), shardSecond(4, 2, 0.7, 0.25, true), shardSecond(4, 2, 0.7, 0, true)]).toEqual([0, 0.75, 1]);
  });

  it('off, every shard is in the batch and the colours it had', () => {
    for (let i = 0; i < PIECES; i++) {
      expect(shardBatch(i, 0, false)).toBe(i & 1);
      expect(shardBatch(i, 1, false)).toBe(2);
      for (const tone of [0, 0.7, 1]) for (const keep of [1, 0.4, 0]) {
        const batch = i & 1;
        expect(shardSecond(i, batch, tone, keep, false)).toBe(tone > 0 && (batch === 0 || turnsSilver(i, tone)) ? keep : 0);
        expect(shardSecond(i, 2, tone, keep, false)).toBe(0);
      }
    }
  });

  it('its switch ships on, is handed to the drawing as read, and 0 is the off value', () => {
    expect(read({}).hitInk).toBe(1);
    expect(debrisLook.hitInk).toBe(1);
    expect(read({ '--rocket-hit-ink': 0 }).hitInk).toBe(0);
    expect(debrisLook.hitInk).toBe(0);
    read({});
  });
});
