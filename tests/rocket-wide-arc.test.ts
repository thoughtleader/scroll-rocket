import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { clamp, wrap } from '../src/core/math';
import { createPhysics } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';

/** One frame at 60 a second: four physics steps. */
const H = 1 / 240, F = 4 * H;
const smooth = (q: number) => { const c = clamp(q, 0, 1); return c * c * (3 - 2 * c); };
type Sight = { vh: number; cw: number; cy: number; r: number; wideArc?: number };
type Row = { x: number; y: number; ang: number };

/** From liftoff to a quarter second into the orbit, frame by frame as the flight runs the physics, the page at rest with the planet at (cw + 1 + r/5, cy). */
function climb({ vh, cw, cy, r, wideArc }: Sight) {
  let draw = 2654435761 >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => { draw = (Math.imul(draw, 1664525) + 1013904223) >>> 0; return draw / 4294967296; });
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock: 0 };
  if (wideArc !== undefined) world.tune.wideArc = wideArc;
  world.dims.pad = { x: cw - 40, y: vh - 67, g: 20, ok: true };
  const pos = { cx: cw + 1 + r / 5, cy, r };
  const sky = { on: true, shown: true, get left() { return pos.cx - pos.r + 1; }, get y() { return pos.cy + 0.45 * pos.r; }, moonN: 0, glLeft: cw - 300, pos, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as never;
  const pad = { stacked: true, booster: true, tower: 'open' };
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => pad.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq: { s: pad, send: () => true } as never, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  const T = world.tune.stageAt / 1000, yMin = geo.bodyHalf() + 2, yMax = vh - geo.bodyHalf() - 2, Tn = cy + 0.45 * r;
  const rows: Row[] = [];
  let sec = 0, join = -1, partAt = -1;
  while (sec < 30 && (join < 0 || rows.length - join < 15)) {
    const lt = (time.clock - ship.launchT) / 1000;
    ship.ctl.thumb = Tn; ship.ctl.ty0 = ship.ctl.ty = ship.ctl.tyRaw = clamp(Tn, yMin, yMax);
    ship.ctl.tx = world.dims.pad.x + (geo.gx() - world.dims.pad.x) * smooth((lt - 0.9) / 1.6);
    for (let i = 0; i < 4; i++) { if (pad.stacked && sec >= T - 1e-9) pad.stacked = false; time.clock += H * 1000; sec += H; phys.stepChase(H); }
    phys.clampChase(yMin, yMax);
    rows.push({ x: ship.x, y: ship.y, ang: ship.ang });
    if (partAt < 0 && !pad.stacked) partAt = rows.length - 1;
    if (join < 0 && ship.orbit.on) join = rows.length - 1;
  }
  return { rows, partAt, join, part: (3 * world.tune.stageUp) / T };
}
type Climb = ReturnType<typeof climb>;

/** How often the way flown, from liftoff to the orbit, crosses itself. */
function crossings({ rows, join }: Climb) {
  const side = (a: Row, b: Row, c: Row) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  let n = 0;
  for (let i = 0; i < join; i++) for (let j = i + 2; j < join; j++) {
    const a = rows[i], b = rows[i + 1], c = rows[j], d = rows[j + 1];
    if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) n++;
  }
  return n;
}

/** From the parting to the orbit: the top speed against the parting speed, the most the velocity changes in a frame (px/s) and the nose's quickest turn (deg/s). */
function seen({ rows, partAt, join, part }: Climb) {
  const out = { top: 0, step: 0, turn: 0 };
  for (let i = partAt + 2; i <= join; i++) {
    const p = rows[i - 2], a = rows[i - 1], q = rows[i], vx = (q.x - a.x) / F, vy = (q.y - a.y) / F;
    out.top = Math.max(out.top, Math.hypot(vx, vy) / part);
    out.step = Math.max(out.step, Math.hypot(vx - (a.x - p.x) / F, vy - (a.y - p.y) / F));
    out.turn = Math.max(out.turn, Math.abs(wrap(q.ang - a.ang)) / F);
  }
  return out;
}

/** Planets low in their window: at the page's end, about level with the parting, and far down a short one. */
const LOW: Sight[] = [
  { vh: 800, cw: 1080, cy: 560, r: 77.6 }, { vh: 900, cw: 1280, cy: 660, r: 77.6 }, { vh: 900, cw: 1440, cy: 660, r: 77.6 },
  { vh: 900, cw: 1440, cy: 612, r: 60 }, { vh: 1080, cw: 1920, cy: 840, r: 78 }, { vh: 1440, cw: 2560, cy: 1200, r: 95 },
  { vh: 500, cw: 1280, cy: 280, r: 52 }, { vh: 720, cw: 1440, cy: 520, r: 77.6 },
];

/** The page's scroll while the ship climbs: px scrolled by seconds since liftoff (the parting is 4 s in), on a page that scrolls `end` px. */
type Scrolled = { vh: number; cw: number; end: number; at: (sec: number) => number; wideArc?: number };

/** A notch of 100 px every `gap` s from just before liftoff to the page's end. */
const notches = (end: number, gap: number) => (sec: number) => Math.min(end, 100 * Math.max(1, 1 + Math.floor((sec + 26 / 60) / gap + 1e-9)));

/**
 * As climb, with the planet going down its window as the page scrolls: height and size follow the scroll through a critically damped spring, from near the top to
 * 240 px off the bottom. The clock goes on once a frame, as the app's does.
 */
function scrolled({ vh, cw, end, at, wideArc }: Scrolled): Climb {
  let draw = 2654435761 >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => { draw = (Math.imul(draw, 1664525) + 1013904223) >>> 0; return draw / 4294967296; });
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock: 0 };
  if (wideArc !== undefined) world.tune.wideArc = wideArc;
  world.dims.pad = { x: cw - 40, y: vh - 67.1875, g: 20, ok: true };
  const size = (p: number) => 1 + 0.7 * (0.5 * p + 0.5 * p ** 2.4);
  const height = (p: number, appr: number) => { const top = 66 + 46 * appr, low = Math.max(top, Math.min(vh - 8 - 46 * appr, vh - 240)); return top + p * (low - top); };
  const ease = (at: number, v: number, to: number, h: number) => { const nv = v + (81 * (to - at) - 18 * v) * h; return [at + nv * h, nv]; };
  const pos = { cx: 0, cy: 0, r: 0 };
  let pS = clamp(at(-1) / end, 0, 1), pV = 0, cy = height(pS, size(pS)), vy = 0, ty = Number.NaN;
  const place = () => { const a = size(pS); pos.cx = cw + 9.2 * a; pos.cy = cy; pos.r = 46 * a; };
  place();
  const sky = { on: true, shown: true, get left() { return pos.cx - pos.r + 1; }, get y() { return pos.cy + 0.45 * pos.r; }, moonN: 0, glLeft: cw - 300, pos, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as never;
  const pad = { stacked: true, booster: true, tower: 'open' };
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => pad.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq: { s: pad, send: () => true } as never, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  const T = world.tune.stageAt / 1000, yMin = geo.bodyHalf() + 2, yMax = vh - geo.bodyHalf() - 2;
  const rows: Row[] = [];
  let sec = 0, join = -1, partAt = -1;
  while (sec < 30 && (join < 0 || rows.length - join < 15)) {
    const p = clamp(at(sec) / end, 0, 1);
    for (let i = 0; i < 3; i++) [pS, pV] = ease(pS, pV, p, F / 3);
    pS = clamp(pS, 0, 1);
    for (let i = 0; i < 3; i++) [cy, vy] = ease(cy, vy, height(p, size(pS)), F / 3);
    place();
    const lt = (time.clock - ship.launchT) / 1000, Tn = pos.cy + 0.45 * pos.r;
    if (Number.isNaN(ty)) ty = Tn;
    ty += (Tn - ty) * (F / 0.25);
    ship.ctl.thumb = Tn; ship.ctl.ty0 = ship.ctl.ty = clamp(ty, yMin, yMax); ship.ctl.tyRaw = clamp(Tn, yMin, yMax);
    ship.ctl.tx = world.dims.pad.x + (geo.gx() - world.dims.pad.x) * smooth((lt - 0.9) / 1.6);
    time.clock += F * 1000;
    for (let i = 0; i < 4; i++) { if (pad.stacked && sec >= T - 1e-9) pad.stacked = false; sec += H; phys.stepChase(H); }
    phys.clampChase(yMin, yMax);
    rows.push({ x: ship.x, y: ship.y, ang: ship.ang });
    if (partAt < 0 && !pad.stacked) partAt = rows.length - 1;
    if (join < 0 && ship.orbit.on) join = rows.length - 1;
  }
  return { rows, partAt, join, part: (3 * world.tune.stageUp) / T };
}

/** The slowest from 0.3 s after the parting to the orbit, against the parting speed. */
const slowest = ({ rows, partAt, join, part }: Climb) => Math.min(...rows.slice(partAt + 18, join + 1).map((q, i) => Math.hypot(q.x - rows[partAt + 17 + i].x, q.y - rows[partAt + 17 + i].y) / F / part));

/** Window, and what its demo page scrolls. */
const SHORT = { vh: 600, cw: 1440, end: 3700 }, MID = { vh: 900, cw: 1440, end: 3400 }, WIDER = { vh: 1080, cw: 1920, end: 3220 }, WIDEST = { vh: 1440, cw: 2560, end: 2860 };

/** One jump down the page, `sec` s after liftoff, to `to` of its `end` px. */
const jump = (end: number, sec: number, to = 1) => (t: number) => (t < sec ? 100 : Math.round(to * end));

/** Jumps just after the parting, where keeping the way chosen there slowed the ship to half its parting speed or less, or looped it. */
const JUMPS: [string, Scrolled][] = [
  ['1920x1080, to the end 0.5 s after the parting', { ...WIDER, at: jump(WIDER.end, 4.5) }],
  ['2560x1440, to the end 0.5 s after the parting', { ...WIDEST, at: jump(WIDEST.end, 4.5) }],
  ['2560x1440, to the end 1 s after the parting', { ...WIDEST, at: jump(WIDEST.end, 5) }],
  ['2560x1440, to three quarters 0.5 s after the parting', { ...WIDEST, at: jump(WIDEST.end, 4.5, 0.75) }],
];

/** A notch every `gap` s down the page until `turn` s, then a notch every `gap` s back up. */
const downUp = (end: number, gap: number, turn: number) => (sec: number) => (sec < turn ? notches(end, gap)(sec) : Math.max(0, notches(end, gap)(turn) - 100 * (Math.floor((sec - turn) / gap) + 1)));

/**
 * A wheel, which may turn back at any time: the way chosen at the parting stays. With each, the slowest and the seconds from parting to orbit it must keep to;
 * taking up the wide curve under it crossed the way on itself, or made the climb over a second longer.
 */
const WHEELS: [string, Scrolled, number, number][] = [
  ['1440x600, a notch every 0.25 s', { ...SHORT, at: notches(SHORT.end, 0.25) }, 0.5, 2.4],
  ['1920x1080, a notch every 0.25 s', { ...WIDER, at: notches(WIDER.end, 0.25) }, 0.15, 3],
  ['1440x900, a notch every 0.15 s, back up from the parting', { ...MID, at: downUp(MID.end, 0.15, 4) }, 0.7, 2.6],
  ['1440x900, a notch every 0.15 s, back up 0.4 s after the parting', { ...MID, at: downUp(MID.end, 0.15, 4.4) }, 0.5, 2.4],
];

afterEach(() => vi.restoreAllMocks());

describe('the way up to a low planet (--rocket-wide-arc)', () => {
  it('never crosses its own path, where the way without it did, and keeps the speed and nose limits', () => {
    for (const sight of LOW) {
      const now = climb(sight), was = climb({ ...sight, wideArc: 0 }), out = seen(now), at = JSON.stringify(sight);
      expect(crossings(was), at).toBeGreaterThan(0);
      expect(now.join, at).toBeGreaterThan(0);
      expect(crossings(now), at).toBe(0);
      expect(out.top, at).toBeLessThanOrEqual(1.25);
      expect(out.step, at).toBeLessThanOrEqual(20);
      expect(out.turn, at).toBeLessThanOrEqual(170.5);
    }
  });

  it('leans no farther in the 1.2 s after the parting than the loop did, and reaches at least as far out where the canvas has the room', () => {
    // (the canvas holds the ship at 250 px in from the window's right edge: the way is planned to stay 6 px clear of that)
    const lean = ({ rows, partAt }: Climb) => Math.max(...rows.slice(partAt, partAt + 72).map((q) => -q.ang));
    const far = ({ rows, partAt, join }: Climb) => Math.min(...rows.slice(partAt, join + 1).map((q) => q.x));
    for (const sight of LOW) {
      const now = climb(sight), was = climb({ ...sight, wideArc: 0 }), at = JSON.stringify(sight);
      expect(lean(now), at).toBeLessThanOrEqual(lean(was) + 0.5);
      expect(far(now), at).toBeLessThanOrEqual(Math.max(far(was), sight.cw - 244) + 0.5);
      expect(far(now), at).toBeGreaterThan(sight.cw - 250);
    }
  });

  it('leans and reaches as far as measured at the defaults: the lean in the 1.2 s after the parting to 1 deg, how far left of the window\'s edge it goes to 2 px', () => {
    // (one pair a sight of LOW, in its order; with --rocket-wide-arc 0 the ship leans 42 to 44 deg and, in a window with room, goes 173 to 240 px left of the edge)
    const PINNED = [[39.67, 246.3], [35.53, 244.8], [35.53, 244.8], [36.57, 246.9], [33.81, 244.2], [34.61, 244.1], [42.01, 244.4], [41.28, 245.4]];
    LOW.forEach((sight, i) => {
      const { rows, partAt, join } = climb(sight), at = JSON.stringify(sight), [lean, wide] = PINNED[i];
      expect(Math.abs(Math.max(...rows.slice(partAt, partAt + 72).map((q) => -q.ang)) - lean), at).toBeLessThan(1);
      expect(Math.abs(sight.cw - Math.min(...rows.slice(partAt, join + 1).map((q) => q.x)) - wide), at).toBeLessThan(2);
    });
  });

  it('leaves the way to a high planet as it was, every frame of it', () => {
    for (const [vh, cw] of [[800, 1080], [900, 1440], [1440, 2560], [500, 1280]]) for (const at of [0.15, 0.3]) {
      const sight = { vh, cw, cy: Math.round(at * vh) + 40, r: 60 };
      expect(climb(sight).rows, JSON.stringify(sight)).toEqual(climb({ ...sight, wideArc: 0 }).rows);
    }
  });

  it('takes up the wide curve after a jump down the page: no crossing, no stall, no jolt', () => {
    for (const [name, scroll] of JUMPS) {
      const f = scrolled(scroll), out = seen(f);
      expect(f.join, name).toBeGreaterThan(0);
      expect(crossings(f), name).toBe(0);
      expect(slowest(f), name).toBeGreaterThanOrEqual(0.6);
      expect(out.top, name).toBeLessThanOrEqual(1.25);
      expect(out.step, name).toBeLessThanOrEqual(20);
      expect(out.turn, name).toBeLessThanOrEqual(170.5);
    }
  });

  it('keeps the way chosen at the parting under a wheel: a steady one, and one that turns back', () => {
    for (const [name, scroll, slow, longest] of WHEELS) {
      const f = scrolled(scroll);
      expect.soft(f.join, name).toBeGreaterThan(0);
      expect.soft(crossings(f), name).toBe(0);
      expect.soft(slowest(f), name).toBeGreaterThanOrEqual(slow);
      expect.soft((f.join - f.partAt) * F, name).toBeLessThanOrEqual(longest);
    }
  });

  it('is, tuned to 0, the way there was: where the ship was on it half a second apart, and where it came to its orbit', () => {
    // (recorded before there was a wide way: x and y half a second apart from the last frame on the booster, then at the join)
    const was = [
      [{ vh: 900, cw: 1440, cy: 660, r: 77.6 }, [[1323.9275, 521.8257], [1235.7657, 464.5344], [1202.3899, 399.2743], [1251.1572, 390.5124], [1322.387, 579.3832]]],
      [{ vh: 1080, cw: 1920, cy: 840, r: 78 }, [[1804.7846, 700.4095], [1717.7015, 641.5372], [1680.3715, 575.5548], [1725.1237, 554.7837], [1802.2853, 759.4268]]],
    ] as const;
    for (const [sight, points] of was) {
      const f = climb({ ...sight, wideArc: 0 });
      [30, 60, 90, 120].map((i) => f.partAt - 1 + i).concat(f.join).forEach((row, i) => {
        expect(f.rows[row].x, `${JSON.stringify(sight)} point ${i}`).toBeCloseTo(points[i][0], 2);
        expect(f.rows[row].y, `${JSON.stringify(sight)} point ${i}`).toBeCloseTo(points[i][1], 2);
      });
    }
  });
});
