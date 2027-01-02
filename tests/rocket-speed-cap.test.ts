import { describe, expect, it } from 'vitest';
import { bowOut, bowRoom, OVER_VH, overEarly, overFloor, overPace, overRoom, overWide } from '../src/core/arc';
import { createGeometry } from '../src/core/geometry';
import { bowIn, createPhysics, paced } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';

const H = 1 / 240, wrap = (d: number) => { while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
/** What is seen of the ship in a frame after the parting: the time since, s; its speed, px/s; the way it goes and the way its nose points, deg; how fast the nose turns, deg/s. */
type Seen = { el: number; v: number; dir: number; nose: number; turn: number; x: number; y: number; orbit: boolean };
/**
 * A stack launched at clock 0 in a window `vh` by `cw`, with the planet (radius `r`) at height `cy`, flown from the parting until it is in its orbit. The ship is seen
 * once a frame, after the frame's four steps and the walls of the window (clampChase), so its speed is taken there. `move` puts the planet elsewhere mid-flight,
 * `tune` sets tune values, `see` is shown every frame from the parting on, and `after` flies on that many seconds in the orbit.
 * The pad, the planet and the canvas the ship is drawn in are where the demo page has them (measured in a browser at 1440 by 900 and at 2560 by 1440).
 */
function fly(vh: number, cw: number, cy: number, r: number, { move, tune, see, after = 0 }: { move?: { at: number; cy: number }; tune?: Record<string, number>; see?: (f: Seen) => void; after?: number } = {}) {
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock: 0 };
  Object.assign(world.tune, tune);
  world.dims.pad = { x: cw - 40, y: vh - 67, g: 20, ok: true };
  const sky = { on: true, left: cw - 40, y: cy, moonN: 0, glLeft: cw - 300, pos: { cx: cw + 1 + r / 5, cy, r }, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const seq = { s: { stacked: true, booster: true }, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => seq.s.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  const yMin = geo.bodyHalf() + 2, yMax = vh - geo.bodyHalf() - 2, T = world.tune.stageAt / 1000;
  let n = 0, part = 0, partT = -1, join = -1, px = ship.x, py = ship.y, pv = 0, top = 0, jump = 0, held = 0, slow = 0, arrive = 0;
  for (let s = 0; s < 30 && (join < 0 || s - partT < join + after); s += H) {
    if (seq.s.stacked && s >= T - 1e-9) { seq.s.stacked = false; part = Math.hypot(ship.vx, ship.vy); partT = s; }
    if (move && partT >= 0 && s - partT >= move.at) (sky as unknown as { pos: { cy: number } }).pos.cy = move.cy;
    time.clock += H * 1000; phys.stepChase(H);
    if (++n % 4) continue;
    const bx = ship.x; phys.clampChase(yMin, yMax);
    const v = Math.hypot(ship.x - px, ship.y - py) / (4 * H), el = s + H - partT, dir = (Math.atan2(ship.x - px, py - ship.y) * 180) / Math.PI; px = ship.x; py = ship.y;
    if (partT >= 0 && join < 0) {
      top = Math.max(top, v); if (bx !== ship.x) held++;
      if (el > 0.03) { jump = Math.max(jump, Math.abs(v - pv)); if (v < 30) slow += 4 * H; }
      if (ship.orbit.on) { join = el; arrive = v; }
    }
    if (partT >= 0 && el > 0 && see) see({ el, v, dir, nose: ship.ang, turn: ship.angV, x: ship.x, y: ship.y, orbit: ship.orbit.on });
    pv = v;
  }
  return { part, top, jump, held, slow, join, arrive, out: ship.arc.out, bow: world.tune.bow, cx: cw + 1 + r / 5, cy };
}
/** The least the ship comes to its orbit with, as a share of its parting speed, at any planet height in any window. */
const ARRIVE = 0.65;
const WINDOWS = [[600, 1024], [720, 1280], [800, 1280], [900, 1440], [1080, 1920], [1440, 2560]];
/** The planet's heights in a window `vh` high: from the top of the page (small) to the end of it (big, as low as it sits). */
const heights = (vh: number, r: number, n: number) => Array.from({ length: n }, (_, i) => 66 + r + ((vh - 189 - 2 * r) * i) / (n - 1));

describe('the speed of the ship from the parting to its orbit', () => {
  it('is never over 1.25 times the speed it parted at, at any planet height in any window', () => {
    let worst = 0, flown = 0;
    for (const [vh, cw] of WINDOWS) for (const r of [46, 62, 78]) for (const cy of heights(vh, r, 9)) {
      let turn = 0;
      const f = fly(vh, cw, cy, r, { see: (m) => { if (!m.orbit) turn = Math.max(turn, Math.abs(m.turn)); } }); flown++; worst = Math.max(worst, f.top / f.part);
      expect(f.part, `${vh}x${cw} planet at ${cy} r ${r}: parting speed`).toBeGreaterThan(160);
      expect(f.top / f.part, `${vh}x${cw} planet at ${cy} r ${r}: top speed over parting speed`).toBeLessThanOrEqual(1.25);
      // It gets there (no stall), the edge of its canvas never holds it, and its speed has no step in it from one frame to the next (the most was 24 px/s, a kick
      // just after the parting; what is left is the braking over the top of a short way).
      expect(f.join, `${vh}x${cw} planet at ${cy} r ${r}: in orbit`).toBeGreaterThan(1); expect(f.join).toBeLessThan(8);
      expect(f.held, `${vh}x${cw} planet at ${cy} r ${r}: frames held by the canvas edge`).toBe(0);
      expect(f.jump, `${vh}x${cw} planet at ${cy} r ${r}: change of speed in a frame`).toBeLessThan(20);
      // Into its orbit it comes at speed, most of what it parted at: the braking is the orbit's, not the way's (it came at 49 to 102 px/s).
      expect(f.arrive / f.part, `${vh}x${cw} planet at ${cy} r ${r}: speed into orbit over parting speed`).toBeGreaterThan(ARRIVE);
      // And on the way its nose never turns faster than in the turn out of orbit (it turned at up to 436 deg/s).
      expect(turn, `${vh}x${cw} planet at ${cy} r ${r}: fastest turn of the nose, deg/s`).toBeLessThanOrEqual(170.5);
    }
    expect(flown).toBe(162);
    // The bound is used, not just met: the fast stretches fly at the top speed, not far under it.
    expect(worst).toBeGreaterThan(1.2);
  });

  it('holds with the planet moved to another place mid-flight, a scroll during the trip', () => {
    for (const [at, from, to] of [[0.5, 150, 600], [1.5, 150, 600], [1.5, 600, 150], [3, 400, 150], [3, 200, 620], [0.3, 300, 620], [1, 500, 130]]) {
      const f = fly(900, 1440, from, 60, { move: { at, cy: to } });
      expect(f.top / f.part, `planet from ${from} to ${to} after ${at} s`).toBeLessThanOrEqual(1.25);
      expect(f.join, `planet from ${from} to ${to} after ${at} s: in orbit`).toBeGreaterThan(1);
    }
  });

  it('takes the trip a little longer where it was too fast, and no longer where it was not', () => {
    // A planet a little above the parting is a short way and was among the fastest (1.75 times the parting speed): it is in orbit in 1.67 s, not 1.52.
    const mid = fly(900, 1440, 492, 61);
    expect(mid.join).toBeGreaterThan(1.6); expect(mid.join).toBeLessThan(1.75);
    // A planet at the top of the page was 1.28 times: 3.52 s, where it was 3.47.
    const high = fly(900, 1440, 144, 47);
    expect(high.join).toBeGreaterThan(3.45); expect(high.join).toBeLessThan(3.6);
  });

  it('keeps the full bow where the window has room for it and flattens it where the canvas edge would hold the ship', () => {
    // (with the wide way to a low planet off, --rocket-wide-arc: its bow runs the other way round, and takes only what room the canvas leaves that)
    for (const cy of heights(900, 62, 5)) { const f = fly(900, 1440, cy, 62, { tune: { wideArc: 0 } }); expect(f.out).toBeGreaterThanOrEqual(f.bow); }
    // (2560 by 1440 with the planet low: the full bow ran the ship along the canvas edge, where it stood still for half a second: as it is with no limit on the top, --rocket-top-most 0)
    const tall = fly(1440, 2560, 1133, 73, { tune: { topMost: 0, wideArc: 0 } });
    expect(tall.out).toBeLessThan(tall.bow * 0.5); expect(tall.held).toBe(0); expect(tall.slow).toBeLessThan(0.1);
  });

  it('bows as measured to a low planet at the defaults, to 1.5 px, clear of the canvas edge and with no stall', () => {
    // (the window, the planet and the bow taken, px; with --rocket-wide-arc 0 the first four are 129, 155, 151 and 151)
    for (const [vh, cw, cy, r, out] of [[900, 1440, 600, 62, 87.4], [900, 1440, 660, 62, 72.7], [900, 1440, 711, 62, 55.3], [1080, 1920, 840, 78, 62.3], [1440, 2560, 1133, 73, 125.5]]) {
      const f = fly(vh, cw, cy, r), at = `${vh}x${cw} planet at ${cy} r ${r}`;
      expect(Math.abs(f.out - out), at).toBeLessThan(1.5);
      expect(f.held, at).toBe(0);
      expect(f.slow, at).toBeLessThan(0.1);
    }
  });
});

/**
 * The way from the parting to the orbit as it is seen: how far the nose is off the way the ship goes from 0.3 s after the parting on, deg; the fastest the nose
 * turns, deg/s; the slowest the ship is, on the whole way and over its last 0.4 s, as shares of its parting speed; and its first half lap round the planet, s.
 */
function wayUp(cy: number, r: number, tune?: Record<string, number>) {
  const seen: Seen[] = [];
  const f = fly(900, 1440, cy, r, { tune, after: 2, see: (m) => seen.push(m) });
  let off = 0, turn = 0, slow = Number.POSITIVE_INFINITY, last = Number.POSITIVE_INFINITY, round = 0, was = Number.NaN, half = -1, lapTop = 0;
  for (const m of seen) {
    if (m.el <= f.join) {
      if (m.el >= 0.3) off = Math.max(off, Math.abs(wrap(m.nose - m.dir)));
      turn = Math.max(turn, Math.abs(m.turn)); slow = Math.min(slow, m.v); if (m.el > f.join - 0.4) last = Math.min(last, m.v);
    } else {
      const at = (Math.atan2(m.y - f.cy, m.x - f.cx) * 180) / Math.PI; if (was === was) round += wrap(at - was); was = at;
      if (half < 0 && Math.abs(round) >= 180) half = m.el - f.join; if (half < 0) lapTop = Math.max(lapTop, m.v);
    }
  }
  return { off, turn, slow: slow / f.part, last: last / f.part, arrive: f.arrive / f.part, join: f.join, half, lapTop, top: f.top / f.part };
}
/** The two flights the nose and the arrival were measured on in a browser, at 1440 by 900: the planet at mid page, and low (a short way with a tight turn in it). */
const MID = [310, 52.5] as const, LOW = [472, 62.5] as const, AS_IT_WAS = { noseLead: 0, joinKeep: 0 };

describe('the way up after the parting: the nose on its path, and into the orbit with speed', () => {
  it('has the nose within about 15 degrees of the way the ship goes from 0.3 s after the parting, turning at 170 deg/s or less', () => {
    const mid = wayUp(...MID), low = wayUp(...LOW);
    expect(mid.off).toBeLessThan(12); expect(low.off).toBeLessThan(18);
    expect(mid.turn).toBeLessThanOrEqual(170.5); expect(low.turn).toBeLessThanOrEqual(170.5);
    // (as it was: 27 and 59 degrees behind the path, the nose flung round at 262 deg/s as the orbit took it)
    const midWas = wayUp(...MID, AS_IT_WAS), lowWas = wayUp(...LOW, AS_IT_WAS);
    expect(midWas.off).toBeGreaterThan(25); expect(lowWas.off).toBeGreaterThan(50); expect(lowWas.turn).toBeGreaterThan(250);
  });

  it('comes to its orbit with at least 0.75 of the speed it parted at, where it came with under half', () => {
    const mid = wayUp(...MID), low = wayUp(...LOW);
    // The whole way to a planet at mid page; to a low one the tight turn half a second before the join still costs speed (0.68, as it did), the join does not.
    expect(mid.slow).toBeGreaterThan(0.75); expect(low.slow).toBeGreaterThan(0.65);
    expect(mid.last).toBeGreaterThan(0.75); expect(low.last).toBeGreaterThan(0.75);
    expect(mid.arrive).toBeGreaterThan(0.75); expect(low.arrive).toBeGreaterThan(0.75);
    expect(mid.top).toBeLessThanOrEqual(1.25); expect(low.top).toBeLessThanOrEqual(1.25);
    const midWas = wayUp(...MID, AS_IT_WAS), lowWas = wayUp(...LOW, AS_IT_WAS);
    expect(midWas.arrive).toBeLessThan(0.5); expect(lowWas.arrive).toBeLessThan(0.45);
    // It is there no later for it.
    expect(Math.abs(mid.join - midWas.join)).toBeLessThan(0.05); expect(Math.abs(low.join - lowWas.join)).toBeLessThan(0.05);
  });

  it('keeps the quick first lap: half way round the planet in under a second, as before', () => {
    for (const [cy, r] of [MID, LOW]) {
      const now = wayUp(cy, r), was = wayUp(cy, r, AS_IT_WAS);
      expect(now.half).toBeGreaterThan(0.7); expect(now.half).toBeLessThan(1);
      expect(Math.abs(now.half - was.half)).toBeLessThan(0.08);
      expect(now.lapTop).toBeGreaterThan(400);
    }
  });

  it('takes each half alone: the lead of the nose changes no speed at the join, the speed kept turns no nose faster', () => {
    const nose = wayUp(...LOW, { noseLead: 1, joinKeep: 0 }), keep = wayUp(...LOW, { noseLead: 0, joinKeep: 0.75 });
    expect(nose.off).toBeLessThan(18); expect(nose.arrive).toBeLessThan(0.45);
    expect(keep.arrive).toBeGreaterThan(0.75); expect(keep.off).toBeGreaterThan(50);
  });
});

describe('over the top with way on (--rocket-over-top)', () => {
  /** A flight at 1440 by 900 with the planet at `cy`: its frames up to a tenth of a second into the orbit, and what is read off the way from the parting to the join. */
  function overTop(cy: number, over: number, tune: Record<string, number> = {}) {
    const seen: Seen[] = [];
    const f = fly(900, 1440, cy, 55, { tune: { overTop: over, ...tune }, after: 0.1, see: (m) => seen.push(m) });
    const way = seen.filter((m) => m.el <= f.join);
    return { f, seen, slow: Math.min(...way.filter((m) => m.el >= 0.3).map((m) => m.v)) / f.part, turn: Math.max(...seen.map((m) => Math.abs(m.turn))) };
  }

  it.each([480, 540, 600, 660, 720])('with the planet at %i the ship is never under half its parting speed from the parting to the join, where it all but stood', (cy) => {
    const now = overTop(cy, 1);
    expect(now.slow).toBeGreaterThanOrEqual(0.5);
    expect(now.f.top).toBeLessThanOrEqual(1.25 * now.f.part); expect(now.f.top).toBeLessThanOrEqual(211);
    expect(now.turn).toBeLessThanOrEqual(170.5);
    expect(now.f.held).toBe(0); // the bow stays inside the canvas
    expect(now.f.jump).toBeLessThan(20);
    // (as it was: from the middle of the window down it came nearly to rest; at 480 it did not)
    if (cy > 500) expect(overTop(cy, 0, { wideArc: 0 }).slow).toBeLessThan(0.4);
  });

  it('leaves the climb to a high planet as it was, frame for frame, and a window with no room over the parting', () => {
    for (const cy of [150, 310]) expect(overTop(cy, 1).seen).toEqual(overTop(cy, 0).seen);
    // (with the short window's loop off, --rocket-over-short: it has its tests below)
    const short = (over: number) => { const seen: Seen[] = []; fly(OVER_VH[0], 1024, 400, 55, { tune: { overTop: over, overShort: 0 }, see: (m) => seen.push(m) }); return seen; };
    expect(short(1)).toEqual(short(0));
  });

  it('changes the bow and the clock by nothing at 0, and by all the tune says for a planet low in a window with room', () => {
    for (const low of [0, 0.1, 0.4, 0.71, 1]) {
      expect(overEarly(low, 0)).toBe(low); expect(overWide(low, 0)).toBe(0.4 * low); expect(overFloor(low, 0)).toBe(0);
    }
    expect(overEarly(1, 1)).toBeCloseTo(2.6, 12); expect(overWide(1, 1)).toBeCloseTo(1.4, 12); expect(overFloor(1, 1)).toBe(0.75);
    expect(overEarly(0, 1)).toBe(0); expect(overFloor(0, 1)).toBe(0);
    expect(overRoom(OVER_VH[0])).toBe(0); expect(overRoom(OVER_VH[1])).toBe(1); expect(overRoom(1440)).toBe(1);
  });

  it('quickens the clock only under the floor, by no more than 2.5 times and gathering it no faster than 3 a second', () => {
    const h = 1 / 240;
    expect(overPace(150, 127, 1, 1, h)).toBe(1); expect(overPace(400, 127, 0.5, 2, h)).toBe(0.5); expect(overPace(20, 0, 1, 1, h)).toBe(1);
    let pace = 1;
    for (let i = 0; i < 480; i++) { const next = overPace(10, 127, 1, pace, h); expect(next - pace).toBeLessThanOrEqual(3 * h + 1e-9); expect(next).toBeGreaterThanOrEqual(pace); pace = next; }
    expect(pace).toBe(2.5);
    // no further than the floor asks, and it lets go as soon as the plan picks up
    expect(overPace(100, 127, 1, 2, h)).toBeCloseTo(1.27, 12);
  });
});

describe('bowIn', () => {
  it('is the sideways bow itself with no easing, and from the end of the easing on', () => {
    for (const early of [0, 0.5, 1, 3]) for (let q = 0; q <= 1; q += 0.05) {
      expect(bowIn(q, early, 0)).toEqual(bowOut(q, early));
      if (q >= 0.2) expect(bowIn(q, early, 0.2)).toEqual(bowOut(q, early));
    }
  });
  it('comes in from nothing, is never wider than the bow, and its rate is the rate of its width', () => {
    for (const early of [0, 0.5, 1, 3]) {
      expect(bowIn(0, early, 0.2).at).toBe(0); expect(bowIn(0, early, 0.2).rate).toBe(0);
      for (let q = 0.002; q < 0.3; q += 0.002) {
        const o = bowIn(q, early, 0.2), d = 1e-5;
        expect(o.at).toBeLessThanOrEqual(bowOut(q, early).at + 1e-12); expect(o.at).toBeGreaterThanOrEqual(0);
        if (Math.abs(q - 0.2) > 1e-4) expect(o.rate).toBeCloseTo((bowIn(q + d, early, 0.2).at - bowIn(q - d, early, 0.2).at) / (2 * d), 4);
      }
    }
  });
});

describe('paced', () => {
  const TOP = 200;
  it('leaves every speed up to the parting speed (0.8 of the top) as it is', () => {
    for (const v of [0, 1, 80, 159.9, 160]) expect(paced(v, TOP)).toBe(v);
  });
  it('bends over above that with no corner, always rising and never at the top', () => {
    let was = paced(160, TOP);
    for (let v = 160.5; v < 2000; v += 0.5) { const p = paced(v, TOP); expect(p).toBeGreaterThanOrEqual(was); expect(p).toBeLessThanOrEqual(TOP); expect(p).toBeLessThanOrEqual(v); was = p; }
    // (no corner: just over the knee the slope is still 1)
    expect((paced(161, TOP) - paced(160, TOP)) / 1).toBeGreaterThan(0.99);
    expect(paced(240, TOP)).toBeGreaterThan(195); expect(paced(1e6, TOP)).toBe(TOP);
  });
});

describe('bowRoom', () => {
  /** How near the wall the bowed way comes, px: the steered way (as bowRoom has it) less `out` of the bow. */
  const nearest = (x0: number, v0: number, x1: number, v1: number, T: number, early: number, wall: number, out: number) => {
    let near = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= 200; i++) {
      const q = i / 200, x = x0 + v0 * T * q * (1 - q) * (1 - q) + (x1 - x0) * q * q * (3 - 2 * q) - v1 * T * q * q * (1 - q);
      near = Math.min(near, x - out * bowOut(q, early).at - wall);
    }
    return near;
  };
  it('gives a bow that stays right of the wall, and is no limit where the wall is far', () => {
    for (const early of [0, 0.5, 1, 3]) for (const wall of [1200, 1300, 1340]) {
      const room = bowRoom(1400, -8, 1420, 60, 3, early, wall);
      expect(nearest(1400, -8, 1420, 60, 3, early, wall, room)).toBeGreaterThan(-1.5);
      expect(room).toBeGreaterThan(0);
    }
    expect(bowRoom(1400, -8, 1420, 60, 3, 0, 1000)).toBeGreaterThan(300);
  });
  it('is none at all where the way is already at the wall', () => {
    expect(bowRoom(1300, 0, 1300, 0, 3, 0, 1310)).toBe(0);
  });
});

describe('the way up in a short window (--rocket-over-short) and how fast it changes speed over the top (--rocket-over-push)', () => {
  /** A flight's way from the parting to the join: the most the velocity it is seen at changes from one frame to the next, px/s, and its slowest (from 0.3 s on) and fastest speed as shares of its parting speed. */
  function way(vh: number, cw: number, cy: number, r: number, tune?: Record<string, number>) {
    const seen: Seen[] = [];
    const f = fly(vh, cw, cy, r, { tune, see: (m) => seen.push(m) });
    const on = seen.filter((m) => m.el <= f.join), vel = (m: Seen) => [m.v * Math.sin((m.dir * Math.PI) / 180), -m.v * Math.cos((m.dir * Math.PI) / 180)];
    let step = 0;
    for (let i = 1; i < on.length; i++) if (on[i].el > 0.03) { const [ax, ay] = vel(on[i - 1]), [bx, by] = vel(on[i]); step = Math.max(step, Math.hypot(bx - ax, by - ay)); }
    return { f, step, slow: Math.min(...on.filter((m) => m.el >= 0.3).map((m) => m.v)) / f.part, turn: Math.max(...on.map((m) => Math.abs(m.turn))) };
  }
  /** Where the page puts the planet in a window `vh` high: from the top of it to its end, small and high to big and low. */
  const places = (vh: number) => [46, 62, 78].flatMap((r) => [0, 1, 2, 3, 4].map((i) => [66 + r + (Math.max(0, vh - 306 - r) * i) / 4, r]));

  it.each([500, 600, 720])('a window %i px high: never under half its parting speed on the way, where it all but stood, no faster for it and at most 0.35 s longer on the way', (vh) => {
    let stood = 9;
    for (const cw of [1024, 1440]) for (const [cy, r] of places(vh)) {
      const at = `${vh}x${cw} planet at ${cy} r ${r}`, now = way(vh, cw, cy, r), was = way(vh, cw, cy, r, { overShort: 0, overPush: 0 });
      expect(now.slow, `${at}: slowest`).toBeGreaterThanOrEqual(0.5);
      expect(now.step, `${at}: change of velocity in a frame`).toBeLessThan(20);
      expect(now.f.top / now.f.part, `${at}: top speed`).toBeLessThanOrEqual(1.25);
      expect(now.turn, `${at}: nose`).toBeLessThanOrEqual(170.5);
      expect(now.f.held, `${at}: held by the canvas edge`).toBe(0);
      expect(now.f.join, `${at}: in orbit`).toBeLessThan(was.f.join + 0.35); // (the loop is the longer way)
      stood = Math.min(stood, was.slow);
    }
    // (with the loop off it came nearly to rest at some of these)
    expect(stood).toBeLessThan(0.2);
  });

  it('changes its velocity by under 20 px/s from one frame to the next over the top, at every planet place', () => {
    let was = 0;
    for (const cw of [1024, 1440, 2560]) for (const r of [46, 55, 62, 70, 78]) for (let cy = 66 + r; cy <= 660; cy += 30) {
      const at = `900x${cw} planet at ${cy} r ${r}`;
      expect(way(900, cw, cy, r).step, at).toBeLessThan(20);
      if (cy > 450) was = Math.max(was, way(900, cw, cy, r, { overPush: 0 }).step);
    }
    // (as it was: over 20 at some of them)
    expect(was).toBeGreaterThan(20);
  });

  it('is off at 0, and does nothing in a window with room to go over the top in', () => {
    for (const cy of [300, 500]) {
      const a: Seen[] = [], b: Seen[] = [];
      fly(960, 1440, cy, 62, { see: (m) => a.push(m) }); fly(960, 1440, cy, 62, { tune: { overShort: 0 }, see: (m) => b.push(m) });
      expect(a).toEqual(b);
    }
  });
});
