import { describe, expect, it } from 'vitest';
import { bowOut, bowRoom } from '../src/core/arc';
import { createGeometry } from '../src/core/geometry';
import { createPhysics, paced } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';

const H = 1 / 240;
/**
 * A stack launched at clock 0 in a window `vh` by `cw`, with the planet (radius `r`) at height `cy`, flown from the parting until it is in its orbit. The ship is seen
 * once a frame, after the frame's four steps and the walls of the window (clampChase), so its speed is taken there. `move` puts the planet elsewhere mid-flight.
 * The pad, the planet and the canvas the ship is drawn in are where the demo page has them (measured in a browser at 1440 by 900 and at 2560 by 1440).
 */
function fly(vh: number, cw: number, cy: number, r: number, move?: { at: number; cy: number }) {
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock: 0 };
  world.dims.pad = { x: cw - 40, y: vh - 67, g: 20, ok: true };
  const sky = { on: true, left: cw - 40, y: cy, moonN: 0, glLeft: cw - 300, pos: { cx: cw + 1 + r / 5, cy, r }, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const seq = { s: { stacked: true, booster: true }, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => seq.s.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  const yMin = geo.bodyHalf() + 2, yMax = vh - geo.bodyHalf() - 2, T = world.tune.stageAt / 1000;
  let n = 0, part = 0, partT = -1, join = -1, px = ship.x, py = ship.y, pv = 0, top = 0, jump = 0, held = 0, slow = 0, arrive = 0;
  for (let s = 0; s < 30 && join < 0; s += H) {
    if (seq.s.stacked && s >= T - 1e-9) { seq.s.stacked = false; part = Math.hypot(ship.vx, ship.vy); partT = s; }
    if (move && partT >= 0 && s - partT >= move.at) (sky as unknown as { pos: { cy: number } }).pos.cy = move.cy;
    time.clock += H * 1000; phys.stepChase(H);
    if (++n % 4) continue;
    const bx = ship.x; phys.clampChase(yMin, yMax);
    const v = Math.hypot(ship.x - px, ship.y - py) / (4 * H), el = s + H - partT; px = ship.x; py = ship.y;
    if (partT >= 0) {
      top = Math.max(top, v); if (bx !== ship.x) held++;
      if (el > 0.03) { jump = Math.max(jump, Math.abs(v - pv)); if (v < 30) slow += 4 * H; }
      if (ship.orbit.on) { join = el; arrive = v; }
    }
    pv = v;
  }
  return { part, top, jump, held, slow, join, arrive, out: ship.arc.out, bow: world.tune.bow };
}
const WINDOWS = [[600, 1024], [720, 1280], [800, 1280], [900, 1440], [1080, 1920], [1440, 2560]];
/** The planet's heights in a window `vh` high: from the top of the page (small) to the end of it (big, as low as it sits). */
const heights = (vh: number, r: number, n: number) => Array.from({ length: n }, (_, i) => 66 + r + ((vh - 189 - 2 * r) * i) / (n - 1));

describe('the speed of the ship from the parting to its orbit', () => {
  it('is never over 1.25 times the speed it parted at, at any planet height in any window', () => {
    let worst = 0, flown = 0;
    for (const [vh, cw] of WINDOWS) for (const r of [46, 62, 78]) for (const cy of heights(vh, r, 9)) {
      const f = fly(vh, cw, cy, r); flown++; worst = Math.max(worst, f.top / f.part);
      expect(f.part, `${vh}x${cw} planet at ${cy} r ${r}: parting speed`).toBeGreaterThan(160);
      expect(f.top / f.part, `${vh}x${cw} planet at ${cy} r ${r}: top speed over parting speed`).toBeLessThanOrEqual(1.25);
      // It gets there (no stall), the edge of its canvas never holds it, and its speed has no step in it from one frame to the next (the most was 24 px/s, a kick
      // just after the parting; what is left is the braking over the top of a short way).
      expect(f.join, `${vh}x${cw} planet at ${cy} r ${r}: in orbit`).toBeGreaterThan(1); expect(f.join).toBeLessThan(8);
      expect(f.held, `${vh}x${cw} planet at ${cy} r ${r}: frames held by the canvas edge`).toBe(0);
      expect(f.jump, `${vh}x${cw} planet at ${cy} r ${r}: change of speed in a frame`).toBeLessThan(20);
      // Into its orbit it still comes at speed: the braking is the orbit's, not the way's.
      expect(f.arrive, `${vh}x${cw} planet at ${cy} r ${r}: speed into orbit`).toBeGreaterThan(40);
    }
    expect(flown).toBe(162);
    // The bound is used, not just met: the fast stretches fly at the top speed, not far under it.
    expect(worst).toBeGreaterThan(1.2);
  });

  it('holds with the planet moved to another place mid-flight, a scroll during the trip', () => {
    for (const [at, from, to] of [[0.5, 150, 600], [1.5, 150, 600], [1.5, 600, 150], [3, 400, 150], [3, 200, 620], [0.3, 300, 620], [1, 500, 130]]) {
      const f = fly(900, 1440, from, 60, { at, cy: to });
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
    for (const cy of heights(900, 62, 5)) { const f = fly(900, 1440, cy, 62); expect(f.out).toBeGreaterThanOrEqual(f.bow); }
    // (2560 by 1440 with the planet low: the full bow ran the ship along the canvas edge, where it stood still for half a second)
    const tall = fly(1440, 2560, 1133, 73);
    expect(tall.out).toBeLessThan(tall.bow * 0.5); expect(tall.held).toBe(0); expect(tall.slow).toBeLessThan(0.1);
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
    for (const early of [0, 0.5, 1]) for (const wall of [1200, 1300, 1340]) {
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
