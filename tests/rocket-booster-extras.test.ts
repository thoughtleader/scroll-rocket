import { describe, expect, it } from 'vitest';
import { PIVOT_GAP, boosterFromShip, catchPose, createBoosterPath, extents, type BoosterPath, type PathInput } from '../src/core/boosterPath';
import { createNearMiss } from '../src/core/extras';
import { initialPad, type PadEvent, padStep } from '../src/core/pad';
import { wearStep } from '../src/core/wear';

const PAD_U = (20 / 29.2) * 0.86;
const PAD = { x: 1408, button: 860 };
const { arms, mast } = catchPose(PAD.x, (y) => PAD.button + (y - 29.56) * PAD_U, PAD_U);
const from = (up: number, over: Partial<PathInput> = {}): PathInput => ({
  ...boosterFromShip({ x: PAD.x - 30, y: arms.y - up - PIVOT_GAP, vx: -55, vy: -200, a: -14, va: -12, u: 1 }),
  arms, mast, bounds: { left: 1150, right: 1440, top: 0, bottom: PAD.button }, ...over,
});
const sameCatch = (a: BoosterPath, b: BoosterPath) => {
  expect(b.duration).toBe(a.duration);
  const p = a.at(1), q = b.at(1);
  for (const k of ['x', 'y', 'a', 'u', 'tilt'] as const) expect(q[k]).toBeCloseTo(p[k], 6);
};
/** The longest step of the middle between frames at 60 a second, px. */
const stride = (path: BoosterPath) => {
  const n = Math.ceil(path.duration * 60);
  return Math.max(...Array.from({ length: n }, (_, i) => Math.hypot(path.at((i + 1) / n).x - path.at(i / n).x, path.at((i + 1) / n).y - path.at(i / n).y)));
};
/** The mast is never crossed, and no frame jumps: nothing moves much farther in one than on the plain way home. */
const clean = (path: BoosterPath, plain: BoosterPath) => {
  expect(stride(path)).toBeLessThan(stride(plain) + 2);
  const n = Math.ceil(path.duration * 60);
  let last = path.at(0);
  for (let i = 1; i <= n; i++) {
    const s = path.at(i / n), e = extents(s.a, s.u);
    if (s.y + e.b > mast.top) expect(s.x + e.r).toBeLessThanOrEqual(mast.x + 0.6);
    expect(Math.abs(((s.a - last.a + 540) % 360) - 180)).toBeLessThan(30);
    last = s;
  }
};

describe.each([520, 240, 70])('a near miss from %i px up', (up) => {
  it.each([1, -1] as const)('comes in crooked (side %i) and makes the same catch in the same time', (miss) => {
    const plain = createBoosterPath(from(up)), crooked = createBoosterPath(from(up, { miss }));
    sameCatch(plain, crooked);
    clean(crooked, plain);
    expect(Math.abs(crooked.at(0.78).a - plain.at(0.78).a)).toBeGreaterThan(5);
    expect(plain.at(0.78).x - crooked.at(0.78).x).toBeGreaterThan(2);
    expect(crooked.cues.filter((c) => c.kind === 'wobble')).toHaveLength(1);
  });
});

describe('the extra flip', () => {
  const plain = createBoosterPath(from(420));
  const flip = plain.flipFrom(0.2);
  if (!flip) throw new Error('no flip');
  const flipped = createBoosterPath(from(420, { flip }));

  it('turns once more, engines out, before the landing burn, to the same catch in the same time', () => {
    sameCatch(plain, flipped);
    clean(flipped, plain);
    const mid = (flip.from + flip.to) / 2;
    expect(Math.abs(((flipped.at(mid).a - plain.at(mid).a + 540) % 360) - 180)).toBeGreaterThan(150);
    expect(flipped.at(mid).throttle).toBe(0);
    expect(flipped.cues.find((c) => c.kind === 'burn')?.p).toBeGreaterThanOrEqual(flip.to - 1e-9);
    expect(flipped.at(0.2)).toMatchObject({ x: expect.closeTo(plain.at(0.2).x, 0) });
  });

  it('is refused too late to finish, or too low', () => {
    expect(plain.flipFrom(0.68)).toBeNull();
    const low = boosterFromShip({ x: PAD.x, y: arms.y - 10 - PIVOT_GAP, vx: 0, vy: 0, a: 0, u: 0.7 });
    expect(createBoosterPath(from(22, low)).flipFrom(0.05)).toBeNull();
  });
});

describe('the near miss picker', () => {
  it('never the first flight, then by the percentage, and never when off', () => {
    const rolls = [0.05, 0.15, 0.9];
    let i = 0;
    const pick = createNearMiss(() => rolls[i++]);
    expect([pick(20), pick(20), pick(20), pick(20), pick(0)]).toEqual([0, -1, 1, 0, 0]);
  });
});

describe('the flight-proven booster', () => {
  const run = (limit: number, events: PadEvent[], n = 0) => {
    let s = initialPad({ booster: true });
    const seen: number[] = [];
    for (const e of events) {
      const was = s;
      s = padStep(s, e);
      n = wearStep(n, limit, s, was);
      seen.push(n);
    }
    return { n, seen };
  };
  const cycle: PadEvent[] = [
    { type: 'ignition' }, { type: 'staged' }, { type: 'boosterCaught' }, { type: 'handover' }, { type: 'workDone' },
    { type: 'landBegin' }, { type: 'home', stowMs: 600 }, { type: 'handover' }, { type: 'workDone' },
  ];

  it('marks each catch and brings a clean one after the limit, not before the marked one has left', () => {
    expect(run(2, cycle).n).toBe(1);
    const second = run(2, cycle, 1);
    // caught: two marks, still on it while the truck takes it; clean once it has gone
    expect(second.seen.slice(2, 5)).toEqual([2, 2, 0]);
  });
  it('brings a clean one when the ship is home before the old one has gone, and never marks when off', () => {
    expect(run(1, [{ type: 'ignition' }, { type: 'staged' }, { type: 'boosterCaught' }, { type: 'handover' }, { type: 'landBegin' }, { type: 'home', stowMs: 600 }]).seen.slice(-3)).toEqual([1, 1, 0]);
    expect(run(0, cycle, 3).n).toBe(0);
  });
});
