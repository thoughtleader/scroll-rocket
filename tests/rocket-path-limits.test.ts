import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { clamp, wrap } from '../src/core/math';
import { HOME_ROOM, HOME_WAIT, flipRoom, orbitLeaves, orbitLeavesOver } from '../src/core/orbit';
import { DEORBIT, PUSH_LEAST, createPhysics, fallSpeed, pushLimit, swayAt } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';

/** One frame at 60 a second: four physics steps. */
const H = 1 / 240, F = 4 * H;
const smooth = (q: number) => { const c = clamp(q, 0, 1); return c * c * (3 - 2 * c); };
type Row = { s: number; x: number; y: number; vx: number; vy: number; ang: number; ph: string; orbit: boolean; z: number; cy: number; r: number };
type Tune = Record<string, number>;
type Sight = { vh?: number; cw?: number; cy?: number; r?: number; seed?: number; tune?: Tune };

/**
 * A whole flight with the page at its end (the planet low at the window's right edge), frame by frame as the flight's own frameChase and frameLand run the
 * physics: launched on its booster, into orbit, called home, and called off again by a scroll. The orbit's draws of chance are the same on every run.
 */
function flight({ vh = 900, cw = 1440, cy = 660, r = 77.6, seed = 1, tune = {} as Record<string, number> } = {}) {
  let draw = seed * 2654435761 >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => { draw = (Math.imul(draw, 1664525) + 1013904223) >>> 0; return draw / 4294967296; });
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock: 0 };
  Object.assign(world.tune, tune);
  world.dims.pad = { x: cw - 40, y: vh - 67, g: 20, ok: true };
  const pos = { cx: cw + 1 + r / 5, cy, r };
  const sky = { on: true, shown: true, get left() { return pos.cx - pos.r + 1; }, get y() { return pos.cy + 0.45 * pos.r; }, moonN: 0, glLeft: cw - 300, pos, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as never;
  const pad = { stacked: true, booster: true, tower: 'open' };
  const seq = { s: pad, send: () => true } as never;
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => pad.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  let sec = 0, n = 0;
  const T = world.tune.stageAt / 1000, part = (3 * world.tune.stageUp) / T;
  const rows: Row[] = [];
  let tyF = 0, tyFL = Number.NaN, land = false, wanted = false, askT = -1;
  const yMin = geo.bodyHalf() + 2, yMax = vh - geo.bodyHalf() - 2;
  const row = () => { const o = ship.orbit; rows.push({ s: sec, x: ship.x, y: ship.y, vx: ship.vx, vy: ship.vy, ang: ship.ang, ph: land ? ship.stage : 'chase', orbit: !land && o.on, z: o.z, cy: pos.cy, r: pos.r }); };
  const steps = () => { for (let i = 0; i < 4; i++) { if (pad.stacked && sec >= T - 1e-9) pad.stacked = false; time.clock += H * 1000; sec += H; if (land) phys.stepLand(H); else phys.stepChase(H); } };
  const beginLand = () => {
    const landY = geo.landY(), round = ship.orbit.on;
    const over = round && world.tune.homeOver > 0 && orbitLeavesOver(ship.orbit, ship.x, ship.y, ship.vx, pos.r, cw);
    if (round && !over && (!orbitLeaves(ship.orbit, ship.x, pos.r, cw) || (ship.y > geo.catchY() - HOME_ROOM && sec - askT < HOME_WAIT))) return false;
    ship.landQuick = false; ship.phase = 'land'; ship.arc.s = 1; ship.orbit.on = false; ship.thrNow = 0; ship.acc = 0; ship.man = null; ship.xf.ph = 0; wanted = false; ship.landWanted = false; ship.goAround = false;
    ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = pos.cy + 0.45 * pos.r; ship.landT = time.clock;
    ship.yFlip = landY - world.tune.flipH;
    if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY - flipRoom(landY - ship.y));
    ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
    ship.vTerm = fallSpeed(Math.max(60, ship.yFlip - ship.y), Math.max(0.5, world.tune.fallT), world.tune.grav);
    ship.landRound = round;
    if (world.tune.deorbit > 0 && round && ship.stage === 'flop') { ship.vx = phys.went.vx; ship.vy = phys.went.vy; } else if (round || !(world.tune.deorbit > 0)) ship.vy = Math.max(ship.vy, 80);
    land = true; return true;
  };
  /** One frame as flight.ts frameChase / frameLand have it. */
  const frame = () => {
    if (land) { steps(); row(); return; }
    const Tn = pos.cy + 0.45 * pos.r, lt = (time.clock - ship.launchT) / 1000;
    ship.ctl.thumb = Tn;
    if (tyFL !== ship.launchT) { tyFL = ship.launchT; tyF = Tn; ship.xf.ph = 0; ship.xf.th = 0; ship.xf.endT = -1e9; ship.orbK = ship.orbKT = 0; ship.orb.ox = ship.orb.oy = ship.orb.vx = ship.orb.vy = 0; for (const A of [ship.bAx, ship.bAy]) { A.m = 0; A.a = 0; A.endT = -1e9; } }
    tyF += (Tn - tyF) * Math.min(1, F / 0.25);
    ship.ctl.ty0 = clamp(tyF, yMin, yMax);
    ship.ctl.tx = world.dims.pad.x + (geo.gx() - world.dims.pad.x) * smooth((lt - 0.9) / 1.6);
    ship.ctl.ty = ship.ctl.ty0; ship.ctl.tyRaw = clamp(Tn, yMin, yMax);
    ship.landWanted = wanted;
    if (!wanted) ship.orbit.hurry = false;
    if (wanted) { if (ship.orbit.on && !ship.orbit.hurry) askT = sec; ship.orbit.hurry = ship.orbit.on; if (sec >= readyAt && beginLand()) { steps(); row(); return; } }
    steps(); phys.clampChase(yMin, yMax); row();
  };
  let readyAt = 0;
  const run = (secs: number) => { for (let i = 0, m = Math.round(secs / F); i < m; i++) frame(); };
  const until = (test: () => boolean, max = 60) => { const end = sec + max; while (sec < end && !test()) frame(); };
  /** Call home: the landing begins once the arms are ready (`ready` s after launch) and, from an orbit, once it may leave. */
  const call = (ready = 8.4) => { wanted = true; readyAt = ready; askT = sec; };
  const relight = () => { ship.goAround = ship.stage === 'flip'; ship.bAy.m = 0; ship.ang = wrap(ship.ang + swayAt(ship, world.tune.deorbit, time.clock)); ship.phase = 'chase'; ship.rising = true; ship.inLane = false; ship.launchT = -1e9; ship.touched = false; ship.acc = 0; ship.plasmaCur = 0; land = false; };
  return { ship, world, pos, phys, geo, rows, part, cw, frame, run, until, call, relight, sec: () => sec, isLand: () => land };
}
type Flown = ReturnType<typeof flight>;

/**
 * What is seen over the frames from `from`: the top speed against the speed it parted from its booster at, the most its velocity changed from one frame to the
 * next (px/s) and its nose's quickest swing (deg/s). Past the window's edge nothing is seen, and behind the planet neither its speed nor its step.
 */
function seen(g: Flown, from: number) {
  const out = { top: 0, step: 0, turn: 0 };
  for (let i = Math.max(2, from); i < g.rows.length; i++) {
    const p = g.rows[i - 2], a = g.rows[i - 1], q = g.rows[i];
    if (q.x >= g.cw) continue;
    out.turn = Math.max(out.turn, Math.abs(wrap(q.ang - a.ang)) / F);
    if (q.orbit && q.z < 0 && Math.hypot(q.x - (g.cw + 1 + q.r / 5), q.y - q.cy) < q.r) continue;
    const vx = (q.x - a.x) / F, vy = (q.y - a.y) / F;
    out.top = Math.max(out.top, Math.hypot(vx, vy) / g.part);
    out.step = Math.max(out.step, Math.hypot(vx - (a.x - p.x) / F, vy - (a.y - p.y) / F));
  }
  return out;
}

/** Called home from orbit, and the page scrolled when the ship is `above` px over its landing place: the planet moves with the page. */
function goAround(above: number, { vh = 900, cw = 1440, cy = 660, r = 77.6, seed = 1, tune = {} as Tune }: Sight = {}) {
  const g = flight({ vh, cw, cy, r, seed, tune }), fellY = g.geo.landY() - above;
  g.until(() => g.ship.orbit.on); g.run(12); g.call(0); g.until(() => g.isLand(), 30);
  g.until(() => g.ship.y >= fellY || g.ship.stage === 'bounce', 30);
  const at = g.rows.length;
  g.relight();
  for (let i = 1; i <= 4 / F; i++) { const moved = 1 - Math.exp((-i * F) / 0.2); g.pos.cy = cy - 15.6 * moved; g.pos.r = r - 1.5 * moved; g.frame(); }
  return { g, at };
}

const OLD = { goUp: 0, handover: 0, callTurn: 0, seenCap: 0, pushEase: 0 };
const SIGHTS: Sight[] = [{}, { cy: 500, r: 70 }, { vh: 1080, cw: 1920, cy: 850, r: 95 }];

afterEach(() => vi.restoreAllMocks());

describe('the ship\'s limits on its way: speed, nose and no step', () => {
  /** Every go-around from 5 to 120 px over the landing place, from the scroll on. `late`: the nose from a tenth of a second on, the flip it was in braked. */
  function sweep(tune: Tune) {
    const out = { top: 0, step: 0, turn: 0, late: 0 };
    for (const sight of SIGHTS) for (let above = 5; above <= 120; above += 5) {
      const { g, at } = goAround(above, { ...sight, tune }), all = seen(g, at + 1);
      out.top = Math.max(out.top, all.top); out.step = Math.max(out.step, all.step); out.turn = Math.max(out.turn, all.turn);
      out.late = Math.max(out.late, seen(g, at + 7).turn);
    }
    return out;
  }

  it('a go-around just over the arms keeps to the top speed, the nose limit and no step in its velocity', () => {
    const now = sweep({}), old = sweep(OLD);
    expect(now.top).toBeLessThan(1.256);
    expect(now.step).toBeLessThanOrEqual(20);
    expect(now.late).toBeLessThanOrEqual(DEORBIT.turn + 2);
    // (on the scroll's own frames the nose still carries the rate of the flip the landing was in, being braked)
    expect(now.turn).toBeLessThan(220);
    expect(old.top).toBeGreaterThan(1.4);
    expect(old.step).toBeGreaterThan(40);
    expect(old.late).toBeGreaterThan(300);
  }, 60000);

  /** Called home `t` s after liftoff, in the climb and on the first lap: from the frame after the call until a second and a half into the way down. */
  function calls(tune: Tune) {
    const out = { top: 0, turn: 0 };
    for (const sight of [{}, { cy: 560, r: 74 }]) for (const t of [3.6, 4.4, 4.5, 5, 5.2, 6, 6.8, 7.6]) {
      const g = flight({ ...sight, tune }); g.run(t); const at = g.rows.length;
      g.call(8.4); g.until(() => g.isLand(), 30); g.run(1.5);
      const all = seen(g, at + 1);
      out.top = Math.max(out.top, all.top); out.turn = Math.max(out.turn, all.turn);
    }
    return out;
  }

  it('a call home in the climb swings the nose no quicker than its limit, and in view the ship keeps to its top speed', () => {
    const now = calls({}), old = calls(OLD);
    expect(now.turn).toBeLessThanOrEqual(DEORBIT.turn + 2);
    expect(now.top).toBeLessThan(1.256);
    expect(old.turn).toBeGreaterThan(350);
    expect(old.top).toBeGreaterThan(1.4);
  }, 60000);

  it('in view, joining orbit on the far side, the ship keeps to its top speed', () => {
    const join = (tune: Tune, sight: Sight) => { const g = flight({ ...sight, tune }); g.until(() => g.ship.orbit.on); const at = g.rows.length; g.run(12); return seen(g, at - 60).top; };
    for (const sight of [...SIGHTS, { vh: 720, cw: 1280, cy: 500, r: 70 }]) expect(join({}, sight)).toBeLessThan(1.256);
    expect(join(OLD, {})).toBeGreaterThan(1.4);
  });

  /** The climb from the parting to a little past the join: the most the velocity changes in a frame before and after 0.8 s, the slowest and the top. */
  function climb(sight: Sight, tune: Tune) {
    const g = flight({ ...sight, tune }); g.until(() => g.ship.orbit.on, 30); const join = g.sec(); g.run(0.5);
    const out = { early: 0, late: 0, slow: Number.POSITIVE_INFINITY, top: 0, turn: 0, held: 0 };
    for (let i = 2; i < g.rows.length; i++) {
      const p = g.rows[i - 2], a = g.rows[i - 1], q = g.rows[i], since = q.s - 4;
      if (since < 0.02 || q.s > join + 0.4) continue;
      const vx = (q.x - a.x) / F, vy = (q.y - a.y) / F, step = Math.hypot(vx - (a.x - p.x) / F, vy - (a.y - p.y) / F), v = Math.hypot(vx, vy);
      if (since < 0.8) out.early = Math.max(out.early, step); else out.late = Math.max(out.late, step);
      out.slow = Math.min(out.slow, v); out.top = Math.max(out.top, v / g.part); out.turn = Math.max(out.turn, Math.abs(wrap(q.ang - a.ang)) / F);
      if (q.y <= g.geo.bodyHalf() + 2.01) out.held++;
    }
    return out;
  }

  it('the sideways push comes on gently after the parting: well under 20 px/s a frame, even in a frame of five steps', () => {
    for (const sight of [{}, { cy: 760, r: 80 }, { cy: 560, r: 74 }]) {
      const now = climb(sight, {}), old = climb(sight, { pushEase: 0, wideArc: 0 });
      // (a frame that takes five physics steps changes it by a quarter more than one of four)
      expect(now.early * 1.25).toBeLessThan(20);
      expect(old.early).toBeGreaterThan(18);
      expect(now.late).toBeLessThan(20);
      // (no stall: never under half the speed it parted at)
      expect(now.slow).toBeGreaterThan(85);
    }
  });

  it('every --rocket-over-push above none flies: a value under the floor flies as the floor', () => {
    expect(pushLimit(60, 0, 1)).toBe(PUSH_LEAST);
    expect(pushLimit(1140, 1, 0)).toBeGreaterThanOrEqual(PUSH_LEAST);
    expect(pushLimit(0, 1, 0)).toBe(0);
    for (const overPush of [60, 200, 600]) {
      const out = climb({}, { overPush });
      expect(out.held).toBe(0);
      expect(out.slow).toBeGreaterThan(60);
      expect(out.top).toBeLessThan(1.256);
      expect(out.turn).toBeLessThanOrEqual(DEORBIT.turn + 2);
    }
  });

  it('every --rocket-low-arch above none gets home about as quickly as the default', () => {
    const longest = (lowArch: number) => {
      let most = 0;
      for (const cy of [600, 700]) for (const t of [13, 17, 21, 25]) {
        const g = flight({ cy, r: 55, tune: { lowArch } }); g.until(() => g.ship.orbit.on); g.run(t); g.call(0);
        g.until(() => g.isLand(), 30); const at = g.sec();
        g.until(() => g.ship.stage === 'bounce', 60);
        expect(g.ship.stage).toBe('bounce');
        most = Math.max(most, g.sec() - at);
      }
      return most;
    };
    const usual = longest(140);
    for (const lowArch of [1, 10, 60, 100]) expect(longest(lowArch)).toBeLessThan(usual + 0.5);
  }, 60000);
});

/** Places the demo can put the planet in a window `vh` high: every height down the page, small to large. */
const places = (vh: number): Sight[] => [46, 60, 78, 95, 110].flatMap((r) => Array.from({ length: Math.round((vh - 360) / 15) }, (_, k) => ({ vh, cw: vh > 1200 ? 2560 : vh > 900 ? 1920 : 1440, cy: 130 + 15 * k, r })));
/** The page at its end (the planet low) in windows of three heights. */
const PAGE_END: Sight[] = [{}, { vh: 1080, cw: 1920, cy: 840, r: 78 }, { vh: 1440, cw: 2560, cy: 1200, r: 78 }];

/** The climb from the booster into orbit: its slowest once clear of the parting, and what is seen of it (seen). */
function up(sight: Sight, tune: Tune = {}) {
  const g = flight({ ...sight, tune }); g.until(() => g.ship.orbit.on, 30); const join = g.rows.length; g.run(0.4);
  let slow = Number.POSITIVE_INFINITY;
  for (let i = 1; i < join - 1; i++) if (g.rows[i].s >= 4.3) slow = Math.min(slow, Math.hypot(g.rows[i].x - g.rows[i - 1].x, g.rows[i].y - g.rows[i - 1].y) / F);
  return { slow, ...seen(g, Math.round(4 / F) + 2) };
}

describe('the way up in a tall window (--rocket-top-most)', () => {
  it('stalls nowhere: no climb falls under half the speed it parted at, within the top speed, the nose limit and no step', () => {
    const out = { slow: Number.POSITIVE_INFINITY, top: 0, step: 0, turn: 0 };
    for (const sight of [1080, 1200, 1300, 1440].flatMap(places)) {
      const u = up(sight);
      out.slow = Math.min(out.slow, u.slow); out.top = Math.max(out.top, u.top); out.step = Math.max(out.step, u.step); out.turn = Math.max(out.turn, u.turn);
    }
    expect(out.slow).toBeGreaterThan(84);
    expect(out.top).toBeLessThan(1.256);
    expect(out.step).toBeLessThanOrEqual(20);
    expect(out.turn).toBeLessThanOrEqual(DEORBIT.turn + 2);
    // (with no limit on the top it went to the top of the window and all but stopped there)
    expect(up(PAGE_END[1], { topMost: 0, wideArc: 0 }).slow).toBeLessThan(50);
  }, 120000);

  it('leaves every flight in a window up to 900 high as it was, bit for bit: its path all the way, and its nose too from 1.2 s after the parting', () => {
    const path = (sight: Sight, tune: Tune) => { const g = flight({ ...sight, tune }); g.until(() => g.ship.orbit.on, 30); g.run(1.5); return g.rows.map((q) => [q.x, q.y, q.vx, q.vy, q.s >= 5.2 - 1e-6 ? q.ang : 0]); };
    for (const sight of [...SIGHTS.slice(0, 2), ...places(720), ...places(900)]) expect(path(sight, {}), JSON.stringify(sight)).toEqual(path(sight, { topMost: 0, leanMost: 0 }));
  }, 120000);
});

describe('the lean right after the parting (--rocket-lean-most)', () => {
  /** The nose from the parting on: the most it leans away from the planet in 1.2 s, its quickest swing and the most that changes in a frame. */
  function nose(sight: Sight, tune: Tune) {
    const g = flight({ ...sight, tune }); g.until(() => g.ship.orbit.on, 30); g.run(1);
    const out = { peak: 0, turn: 0, jolt: 0, rows: g.rows };
    for (let i = Math.round(4 / F) + 2; i < g.rows.length && g.rows[i].s < 5.4; i++) {
      const was = wrap(g.rows[i - 1].ang - g.rows[i - 2].ang) / F, now = wrap(g.rows[i].ang - g.rows[i - 1].ang) / F;
      if (g.rows[i].s <= 5.2) out.peak = Math.max(out.peak, -g.rows[i].ang);
      out.turn = Math.max(out.turn, Math.abs(now)); out.jolt = Math.max(out.jolt, Math.abs(now - was));
    }
    return out;
  }

  it('is held near the limit on the rising part, handed back with no step, and from 1.2 s on the flight is the one it was', () => {
    for (const sight of PAGE_END) {
      // (with the wide way to a low planet off, --rocket-wide-arc: it leans no more than 37 deg here even unheld, and holds a limit of its own)
      const held = nose(sight, { wideArc: 0 }), free = nose(sight, { leanMost: 0, wideArc: 0 });
      expect(held.peak).toBeGreaterThan(42);
      expect(held.peak).toBeLessThan(45);
      expect(free.peak).toBeGreaterThan(54);
      expect(held.turn).toBeLessThanOrEqual(DEORBIT.turn + 2);
      expect(held.jolt).toBeLessThanOrEqual(free.jolt + 5);
      const from = (q: Row) => q.s >= 5.2 - 1e-6;
      expect(held.rows.filter(from)).toEqual(free.rows.filter(from));
    }
  });
});
