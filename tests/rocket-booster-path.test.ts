import { describe, expect, it } from 'vitest';
import { lookAheadMs } from '../src/assets/fins';
import { finSteer } from '../src/booster3d';
import { DEFAULTS } from '../src/core/tune';
import {
  PIVOT_GAP, boosterFromShip, catchPose, createBoosterClock, createBoosterPath, STAGING, extents, staging, ventPuffs, type PathInput,
} from '../src/core/boosterPath';

// A 1440 x 900 window: the pad on the Chat button, the right-hand strip, the ship at its flight size (1 px per unit).
const PAD_U = (20 / 29.2) * 0.86;
const PAD = { x: 1408, button: 860 };
const artY = (y: number) => PAD.button + (y - 29.56) * PAD_U;
const { arms, mast } = catchPose(PAD.x, artY, PAD_U);
const bounds = { left: 1150, right: 1440, top: 0, bottom: PAD.button };

/** A separation `up` px above the catch, `side` px right of the pad, the ship climbing. */
const from = (up: number, side = 0, over: Partial<Parameters<typeof boosterFromShip>[0]> = {}): PathInput => ({
  ...boosterFromShip({ x: PAD.x + side, y: arms.y - up - PIVOT_GAP, vx: -55, vy: -200, a: -14, va: -12, u: 1, ...over }),
  roll: 360, shade: 1, z: 400, arms: { ...arms, z: 440 }, mast, bounds,
});

const SEPARATIONS: [string, PathInput][] = [
  ['high, left of the pad', from(520, -40)],
  ['high, right of the mast', from(520, 16, { vx: 40, a: 8 })],
  ['middle', from(240, -10)],
  ['low', from(70, 0, { vx: -10, vy: -120, a: -4, va: 0 })],
  ['very low, one booster length above the arms', from(22, 0, { vx: 0, vy: -90, a: 0, va: 0, u: 0.7 })],
  ['near the top of the window, fast', from(780, -30, { vy: -420 })],
  ['lane right of the pad, near the edge', from(400, 18, { vx: 90, a: 10 })],
  ['already descending', from(300, -20, { vy: 60 })],
];

const corners = (s: { x: number; y: number; a: number; u: number }) => {
  const e = extents(s.a, s.u);
  return { left: s.x - e.l, right: s.x + e.r, top: s.y - e.t, bottom: s.y + e.b };
};

describe.each(SEPARATIONS)('the booster home from %s', (_, input) => {
  const path = createBoosterPath(input);
  const T = path.duration;

  it('starts at the separation pose and speed', () => {
    const s = path.at(0), d = 0.0005, n = path.at(d / T);
    expect(s.x).toBeCloseTo(input.x, 6);
    expect(s.y).toBeCloseTo(input.y, 6);
    expect(s.a).toBeCloseTo(input.a, 6);
    expect(s.u).toBeCloseTo(input.u, 6);
    expect(s.shade).toBeCloseTo(1, 6);
    expect(Math.abs((n.x - s.x) / d - input.vx)).toBeLessThan(4);
    expect(Math.abs((n.y - s.y) / d - input.vy)).toBeLessThan(6);
    expect(Math.abs((n.a - s.a) / d - (input.va ?? 0))).toBeLessThan(2);
  });

  it('ends upright in the arms, at rest, engines off', () => {
    const s = path.at(1), before = path.at(1 - 0.01 / T);
    expect(s.x).toBeCloseTo(arms.x, 6);
    expect(s.y).toBeCloseTo(arms.y, 6);
    expect(s.a).toBeCloseTo(0, 6);
    expect(s.u).toBeCloseTo(PAD_U, 6);
    expect(s.shade).toBeCloseTo(0, 6);
    expect(s.throttle).toBeCloseTo(0, 6);
    expect(s.roll % 180).toBeCloseTo(0, 6);
    expect(Math.hypot(s.x - before.x, s.y - before.y) / 0.01).toBeLessThan(3);
    expect(Math.abs(s.a - before.a) / 0.01).toBeLessThan(2);
  });

  it('never jumps: position, speed and heading are continuous', () => {
    const dt = 1 / 240, n = Math.ceil(T / dt);
    let prev = path.at(0), vx = input.vx, vy = input.vy;
    for (let k = 1; k <= n; k++) {
      const s = path.at((k * dt) / T);
      const nx = (s.x - prev.x) / dt, ny = (s.y - prev.y) / dt;
      // the hardest thing in a flight is the drift cutting a fast climb short near an edge; anything beyond is a kink
      const cap = Math.max(60, Math.hypot(input.vx, input.vy) * 0.6);
      if (k > 1) expect(Math.hypot(nx - vx, ny - vy), `speed step at ${(k * dt).toFixed(3)} s`).toBeLessThan(cap);
      expect(Math.abs(s.a - prev.a)).toBeLessThan(3);
      expect(Math.abs(s.throttle - prev.throttle)).toBeLessThan(0.1);
      expect(Math.abs(s.tilt - prev.tilt)).toBeLessThan(6);
      expect(Math.abs(s.u - prev.u)).toBeLessThan(0.02);
      vx = nx; vy = ny; prev = s;
    }
  });

  it('gathers speed while it is large and is the steady fall again when small: fastest long before the burn, never faster after, slow just after the parting', () => {
    const dt = 1 / 240, flopped = path.cues.find((c) => c.kind === 'flipStop')!.p * T, steady = createBoosterPath({ ...input, gather: 0 });
    const pace = (way: typeof path, t: number) => (way.at((t + dt) / T).y - way.at(t / T).y) / dt;
    // (the shipped fall is half way to the full gathering one: both keep the shape)
    for (const [way, start] of [[path, 0.75], [createBoosterPath({ ...input, gather: 1 }), 0.5]] as const) {
      const down = (t: number) => pace(way, t);
      let fastest = 0, when = 0;
      for (let t = 0.3; t + dt <= T; t += dt) if (down(t) > fastest) { fastest = down(t); when = t; }
      // its fastest comes in the first half of the way to the burn, while it still has most of its size to lose
      expect(when).toBeLessThan(0.62 * way.burnAt);
      expect(way.at(when / T).u - PAD_U, `size at its fastest, ${when.toFixed(2)} s`).toBeGreaterThanOrEqual(0.7 * (input.u - PAD_U));
      for (let t = Math.min(flopped, when); t + 2 * dt <= when; t += dt) expect(down(t + dt) - down(t), `gathering at ${t.toFixed(3)} s`).toBeGreaterThan(-1e-6);
      for (let t = when + dt; t + 2 * dt <= T; t += dt) expect(down(t + dt) - down(t), `easing at ${t.toFixed(3)} s`).toBeLessThan(1e-6);
      // just after the parting it is well under its fastest, and by the burn it is the steady fall: the same place at the same moment from there on
      expect(down(0.3)).toBeGreaterThan(0); expect(down(0.3)).toBeLessThan(fastest * start);
      expect(fastest).toBeLessThan(1.45 * pace(steady, 0.4));
      for (let t = way.burnAt; t <= T; t += 0.05) expect(way.at(t / T).y).toBeCloseTo(steady.at(t / T).y, 6);
    }
  });

  it('steers its fins by the same turn as the steady fall, at the shipped strength: never at their stop, and drawn no smaller while they swing', () => {
    // (the fins go by the body's turn and the path's clock, which the gathering fall keeps; only its height, and with it its size, differs)
    const steady = createBoosterPath({ ...input, gather: 0 }), ahead = lookAheadMs / 1000;
    for (let t = 0; t <= T; t += 1 / 120) {
      const p = t / T, turn = path.turnRate(p, ahead);
      expect(turn).toBeCloseTo(steady.turnRate(p, ahead), 9);
      const tilt = Math.abs(finSteer(turn, t * 1000, path.burnAt * 1000, DEFAULTS.finSteer));
      expect(tilt, `fins at ${t.toFixed(2)} s`).toBeLessThan(75);
      // it is the higher of the two until the burn, so it is as large as the steady fall there or larger
      if (t <= path.burnAt) expect(path.at(p).u, `size at ${t.toFixed(2)} s`).toBeGreaterThanOrEqual(steady.at(p).u - 1e-9);
    }
  });

  it('keeps the steady fall’s clock: the same duration, burn and cues, the same start and end', () => {
    const steady = createBoosterPath({ ...input, gather: 0 });
    expect(path.duration).toBe(steady.duration);
    expect(path.burnAt).toBe(steady.burnAt);
    expect(path.cues.map((c) => [c.kind, c.p])).toEqual(steady.cues.map((c) => [c.kind, c.p]));
    for (const p of [0, 1]) { expect(path.at(p).y).toBeCloseTo(steady.at(p).y, 9); expect(path.at(p).x).toBeCloseTo(steady.at(p).x, 9); }
    // it is never under the steady fall before the burn (so it is upright no nearer the mast), and nowhere far from it
    for (let t = 0; t <= T; t += 1 / 60) {
      const gap = steady.at(t / T).y - path.at(t / T).y;
      if (t <= path.burnAt) expect(gap, `height at ${t.toFixed(2)} s`).toBeGreaterThan(-1e-6);
      expect(gap).toBeGreaterThan(-3);
    }
  });

  it('stays inside the strip and never crosses the mast', () => {
    // from 0.3 s: at separation it is wherever the ship put it
    for (let t = 0.3; t <= T; t += 1 / 240) {
      const c = corners(path.at(t / T));
      expect(c.left).toBeGreaterThan(bounds.left - 0.6);
      expect(c.right).toBeLessThan(bounds.right + 0.6);
      expect(c.top).toBeGreaterThan(bounds.top - 0.6);
      expect(c.bottom).toBeLessThan(bounds.bottom + 0.6);
      if (c.bottom > mast.top) expect(c.right, `mast at ${t.toFixed(2)} s`).toBeLessThan(mast.x + 0.01);
    }
  });
});

describe('the booster is not in a hurry to turn', () => {
  // Three falls a reader sees: to the tower from mid-page height and from a little lower (the shortest that still goes onto its belly), and to a barge.
  const DECK = { x: 1260, y: 900 - 17 - 9.5 - 22.5 * PAD_U, u: PAD_U };
  const toDeck: PathInput = { ...from(240, 0), arms: DECK, mast: { x: 1840, top: DECK.y - 70 }, bounds: { left: 1080, right: 1440, top: 0, bottom: 900 }, deck: true };
  const FALLS: [string, PathInput][] = [['the tower, 240 px up', from(240, -10)], ['the tower, 170 px up', from(170, -10)], ['a barge', toDeck]];
  /** The fastest the drawn attitude turns either way over the whole fall, deg/s. */
  const fastest = (path: ReturnType<typeof createBoosterPath>) => {
    const T = path.duration, dt = 1 / 240;
    let most = 0;
    for (let t = 0; t + dt <= T; t += dt) most = Math.max(most, Math.abs(path.at((t + dt) / T).a - path.at(t / T).a) / dt);
    return most;
  };

  it.each(FALLS)('to %s it turns at 150 degrees a second at most, onto its belly and back upright, where it turned at over 160', (_, input) => {
    expect(DEFAULTS.boosterTurn).toBe(150);
    expect(fastest(createBoosterPath(input))).toBeLessThanOrEqual(150);
    expect(fastest(createBoosterPath({ ...input, turn: 0 }))).toBeGreaterThan(160);
  });

  it.each(FALLS)('to %s the slower turns cost no time: the same duration, burn and cues for the engines and the arms, the same height and size all the way down', (_, input) => {
    const now = createBoosterPath(input), was = createBoosterPath({ ...input, turn: 0 }), T = now.duration;
    expect(now.duration).toBe(was.duration);
    expect(now.burnAt).toBe(was.burnAt);
    const cues = (path: typeof now) => path.cues.filter((c) => ['stage', 'burn', 'settle', 'catch'].includes(c.kind)).map((c) => [c.kind, c.p]);
    expect(cues(now)).toEqual(cues(was));
    // the two thruster puffs that belong to the turns go with them: the one that stops the flop later, the one that starts the turn upright sooner or as it was
    const at = (path: typeof now, kind: string) => path.cues.find((c) => c.kind === kind)!.p * T;
    expect(at(now, 'flipStop')).toBeGreaterThan(at(was, 'flipStop'));
    expect(at(now, 'right')).toBeLessThanOrEqual(at(was, 'right'));
    for (let t = 0; t <= T; t += 1 / 60) {
      const a = now.at(t / T), b = was.at(t / T);
      expect(a.y, `height at ${t.toFixed(2)} s`).toBe(b.y);
      expect(a.u).toBe(b.u);
      expect([a.throttle, a.spread, a.shade, a.z, a.roll]).toEqual([b.throttle, b.spread, b.shade, b.z, b.roll]);
    }
    // it is upright when it was: from the end of the turn on the two are the same booster
    for (let t = 0.75 * T; t <= T; t += 1 / 60) { expect(now.at(t / T).a).toBeCloseTo(was.at(t / T).a, 9); expect(now.at(t / T).x).toBeCloseTo(was.at(t / T).x, 9); }
  });

  it.each(FALLS)('to %s it still goes right onto its belly and rides there', (_, input) => {
    const path = createBoosterPath(input), T = path.duration;
    let least = 0, belly = 0;
    for (let t = 0; t <= T; t += 1 / 120) { const a = path.at(t / T).a; least = Math.min(least, a); if (a < -70) belly += 1 / 120; }
    expect(least).toBeLessThan(-85);
    expect(belly).toBeGreaterThan(0.6);
  });

  it('with no limit (0) the turns are timed as they were, and a limit no turn reaches changes nothing', () => {
    for (const [, input] of FALLS) {
      const was = createBoosterPath({ ...input, turn: 0 }), T = was.duration, at = (kind: string) => was.cues.find((c) => c.kind === kind)!.p * T;
      expect(at('flipStop')).toBeCloseTo(Math.min(0.9, 0.26 * T), 9);
      expect(at('right')).toBeLessThan(was.burnAt);
      // (a limit above the fastest it ever turned asks for no more time than the turns had: the rocking on top of them is all that gives way)
      const loose = createBoosterPath({ ...input, turn: 300 });
      expect(loose.cues.map((c) => [c.kind, c.p])).toEqual(was.cues.map((c) => [c.kind, c.p]));
    }
  });

  it('where the fall has no time to give, it turns as slowly as it can and is still upright in time', () => {
    // a limit far under what a 3 s fall can keep: both turns take all the room they may have, no more
    const input = from(170, -10), slow = createBoosterPath({ ...input, turn: 40 }), was = createBoosterPath({ ...input, turn: 0 }), T = slow.duration;
    expect(fastest(slow)).toBeLessThan(fastest(createBoosterPath(input)) + 1e-6);
    expect(fastest(slow)).toBeLessThan(0.7 * fastest(was));
    for (let t = 0.75 * T; t <= T; t += 1 / 60) expect(slow.at(t / T).a).toBeCloseTo(was.at(t / T).a, 9);
    for (let t = 0.3; t <= T; t += 1 / 240) {
      const c = corners(slow.at(t / T));
      if (c.bottom > mast.top) expect(c.right, `mast at ${t.toFixed(2)} s`).toBeLessThan(mast.x + 0.01);
    }
  });
});

describe('the booster’s phases and clock', () => {
  const path = createBoosterPath(from(520, -40));

  it('takes about 5.6 s from high up and less from low down', () => {
    expect(path.duration).toBeGreaterThan(5.2);
    expect(path.duration).toBeLessThan(5.9);
    expect(createBoosterPath(from(70)).duration).toBe(3.8);
    expect(createBoosterPath({ ...from(70), least: 3 }).duration).toBeLessThan(3.5);
  });

  it('is blown off the ship: it stops climbing at once and rides the air down on its belly', () => {
    const T = path.duration, y0 = path.at(0).y;
    const highest = Math.min(...Array.from({ length: 200 }, (_, i) => path.at(i / 200).y));
    expect(y0 - highest).toBeLessThan(25);
    expect(path.at(0.6 / T).y).toBeGreaterThan(y0);
    // on its belly, rocking on the air and sliding with it rather than dropping flat down a line
    const fall = Array.from({ length: 40 }, (_, i) => path.at(i / 100 + 0.1)).filter((s) => s.phase === 'fall'), a = fall.map((s) => s.a), x = fall.map((s) => s.x);
    expect(Math.min(...a)).toBeGreaterThan(-100); expect(Math.max(...a)).toBeLessThan(-55);
    expect(Math.max(...a) - Math.min(...a)).toBeGreaterThan(12);
    expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(6);
  });

  it('turns upright late, brakes with a burn, and visibly slows', () => {
    const phases: string[] = [];
    let peak = 0, atBurn = 0, prev = path.at(0);
    for (let k = 1, n = Math.ceil(path.duration / 0.005); k <= n; k++) {
      const t = Math.min(path.duration, k * 0.005), s = path.at(t / path.duration);
      if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
      const v = (s.y - prev.y) / 0.005;
      if (v > peak) peak = v;
      if (!atBurn && s.phase === 'burn') atBurn = v;
      prev = s;
    }
    expect(phases).toEqual(['part', 'flop', 'fall', 'burn', 'settle', 'caught']);
    expect(path.at(0.4).a).toBeLessThan(-70);
    // no engines in the fall; the burn is lit well before the arms
    expect(path.at(0.4).throttle).toBeLessThan(0.05);
    expect(path.at(0.7).throttle).toBeGreaterThan(0.75);
    expect(atBurn).toBeGreaterThan(peak * 0.7);
  });

  it('falls at one steady speed with the gathering turned off', () => {
    const steady = createBoosterPath({ ...from(520, -40), gather: 0 }), T = steady.duration, dt = 1 / 240;
    const down = (t: number) => (steady.at((t + dt) / T).y - steady.at(t / T).y) / dt;
    // (the size it is drawn at changes on the way, the height does not: a steady 131 px/s from just after the parting to the brake)
    for (let t = 0.4; t < 0.5 * T; t += 0.1) expect(Math.abs(down(t) - down(0.4))).toBeLessThan(0.5);
    // and half way between the two it is half way between them
    const half = createBoosterPath({ ...from(520, -40), gather: 0.5 }), full = createBoosterPath({ ...from(520, -40), gather: 1 });
    expect(half.at(0.3).y).toBeCloseTo((steady.at(0.3).y + full.at(0.3).y) / 2, 6);
    // which is how it ships: a path given no pace of its own takes the tune's default
    expect(DEFAULTS.boosterFall).toBe(0.5);
    expect(createBoosterPath(from(520, -40)).at(0.3).y).toBeCloseTo(half.at(0.3).y, 9);
    // the full gathering fall is at its fastest long before the burn (it used to be at the burn), and never over 1.35 times the steady speed
    const pace = (way: typeof steady, t: number) => (way.at((t + dt) / T).y - way.at(t / T).y) / dt;
    expect(pace(full, 0.5 * full.burnAt)).toBeGreaterThan(1.2 * pace(full, full.burnAt));
    for (let t = 0.3; t < T; t += 0.05) expect(pace(full, t)).toBeLessThan(1.35 * down(0.4));
  });

  it('gives every cue exactly once, however the frames fall', () => {
    for (const rate of [1, 2.5]) {
      const clock = createBoosterClock(), got: string[] = [];
      for (let k = 0; clock.p < 1 && k < 2000; k++) {
        const { p0, p1 } = clock.step(k % 3 ? 1 / 60 : 1 / 9, rate, path.duration);
        got.push(...path.cuesBetween(p0, p1).map((c) => c.kind));
      }
      expect(got).toEqual(path.cues.map((c) => c.kind));
    }
  });

  it('hurries without a jump: the clock starts at the plain rate and eases up', () => {
    const clock = createBoosterClock();
    let prev = 0, step = 0;
    for (let k = 0; k < 60; k++) {
      const { p1 } = clock.step(1 / 60, k < 20 ? 1 : 2.5, path.duration);
      const next = (p1 - prev) * path.duration * 60;
      if (k) expect(Math.abs(next - step)).toBeLessThan(0.2);
      step = next; prev = p1;
    }
    expect(clock.rate).toBeGreaterThan(2.4);
    const hurried = createBoosterClock();
    expect(hurried.step(1 / 60, 2.5, path.duration).p1 * path.duration * 60).toBeLessThan(1.2);
  });

  it('stages: throttle down, then the ship lights with a flash, then they part', () => {
    expect(staging(-1)).toMatchObject({ throttle: 1, spread: 1, ship: 0, flash: 0 });
    expect(staging(-0.08).throttle).toBeCloseTo(0.18, 6);
    expect(staging(-0.02).flash).toBeCloseTo(1, 6);
    expect(staging(0.2)).toMatchObject({ spread: 0, ship: 1, flash: 0 });
    // the path picks the booster's throttle up where staging leaves it
    expect(path.at(0).throttle).toBeCloseTo(staging(0).throttle, 6);
  });

  it('vents two jets out of the ring sides before they part, carried along with the ship and gone in under 0.4 s', () => {
    const [left, right] = ventPuffs({ x: 500, y: 300, vx: 12, vy: -200, a: 0, u: 1 });
    // one a side of the hull, level with each other, well under the ship's pivot and above the booster's middle
    expect([left.x, right.x]).toEqual([494, 506]);
    expect(left.y).toBe(right.y);
    expect(left.y).toBeGreaterThan(300);
    expect(left.y).toBeLessThan(300 + PIVOT_GAP);
    // blown apart, and both climbing as the ship does
    expect(left.vx).toBeLessThan(12);
    expect(right.vx - 12).toBeCloseTo(12 - left.vx, 6);
    expect([left.vy, right.vy]).toEqual([-200, -200]);
    // with the stack laid over they still leave square to the hull
    const [l, r] = ventPuffs({ x: 500, y: 300, vx: 0, vy: 0, a: 90, u: 1 });
    expect(r.vx).toBeCloseTo(0, 6);
    expect(r.vy).toBeGreaterThan(0);
    expect(l.vy).toBeLessThan(0);
    // every shot is before the parting and the last is out well within 0.4 s of the first
    const first = STAGING.vent[0], last = STAGING.vent[STAGING.vent.length - 1];
    expect(last).toBeLessThan(0);
    expect(last - first + left.life).toBeLessThan(0.4);
  });
});

describe('not in a hurry to the arms', () => {
  // the parting of a 1440 x 900 window: 156 px above the catch, the booster drawn at 1.9 px a unit
  const input: PathInput = { ...from(0), x: PAD.x - 8, y: arms.y - 156, vx: -10, vy: -167, a: -4, va: -4, u: 1.9 }, was = createBoosterPath({ ...input, least: 3 }), now = createBoosterPath(input);
  /** Seconds with the nose 75 degrees or more from upright. */
  const belly = (path: typeof now) => Array.from({ length: Math.round(path.duration * 480) }, (_, i) => path.at(i / 480 / path.duration)).filter((s) => s.a <= -75).length / 480;

  it('has its way home in 3.8 s where it had 3, most of the gain on its belly, and is caught where it was', () => {
    expect(DEFAULTS.boosterLeast).toBe(3.8);
    expect([was.duration, now.duration]).toEqual([3, 3.8]);
    expect(belly(was)).toBeLessThan(0.5);
    expect(belly(now)).toBeGreaterThan(0.65);
    const a = was.at(1), b = now.at(1);
    for (const key of ['x', 'y', 'a', 'u', 'z'] as const) expect(b[key]).toBeCloseTo(a[key], 9);
  });

  it('leaves the ship no faster and no harder than it did', () => {
    const dt = 1 / 240;
    const first = (path: typeof now) => {
      const p = Array.from({ length: Math.round(0.9 / dt) }, (_, i) => path.at((i * dt) / path.duration));
      const v = p.slice(1).map((s, i) => ({ x: (s.x - p[i].x) / dt, y: (s.y - p[i].y) / dt, a: (s.a - p[i].a) / dt }));
      const dv = v.slice(1).map((s, i) => Math.hypot(s.x - v[i].x, s.y - v[i].y) / dt);
      return { speed: Math.max(...v.map((s) => Math.hypot(s.x, s.y))), turn: Math.max(...v.map((s) => Math.abs(s.a))), push: Math.max(...dv) };
    };
    for (const [, sep] of SEPARATIONS) {
      const a = first(createBoosterPath({ ...sep, least: 3 })), b = first(createBoosterPath(sep));
      expect(b.speed).toBeLessThan(a.speed + 0.5);
      expect(b.turn).toBeLessThan(a.turn + 0.5);
      expect(b.push).toBeLessThan(a.push * 1.001 + 1);
    }
  });

  it('leaves a long fall, and the way to a deck, as they were', () => {
    const high = from(520, -40), deck: PathInput = { ...from(240), arms: { x: 1200, y: 850, u: 0.6 }, mast: { x: 1840, top: 780 }, deck: true };
    for (const i of [high, deck]) {
      const a = createBoosterPath({ ...i, least: 3 }), b = createBoosterPath({ ...i, least: 3.8 });
      expect(b.duration).toBe(a.duration);
      for (const p of [0.1, 0.4, 0.7, 1]) expect(b.at(p)).toEqual(a.at(p));
    }
  });
});
