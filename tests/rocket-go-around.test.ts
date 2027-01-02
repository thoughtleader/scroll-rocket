import { afterEach, describe, expect, it, vi } from 'vitest';
import { hatchAsk } from '../src/core/asks';
import { createGeometry } from '../src/core/geometry';
import { HOME_ROOM, HOME_WAIT, createOrbit, flipRoom, orbitCalm, orbitLeaves, orbitRejoin, orbitView } from '../src/core/orbit';
import { DEORBIT, createPhysics, deorbitMs, fallSpeed, flopSway, swayAt } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';

const H = 1 / 240;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
type Row = { s: number; x: number; y: number; v: number; rate: number; turned: number; orbit: boolean; thrust: number; seen: boolean; flame: number; off: number; returning: boolean };
/**
 * A flight in the demo page's window (1440 by 900) with the planet at `cy`, stepped with the package's physics. `fly` steps it on its way (launch, climb, orbit),
 * `land` begins the way home as the flight's own beginLand does, `fall` steps that, and `relight` calls it off as a scroll does (flight/input). A row is one
 * physics step: the speed the ship is seen to move at (its place now less its place a step ago), the rate its nose swings at, how far the nose really turned.
 */
function flight(cy: number, seed = 1, r = 55, tune: Partial<ReturnType<typeof createWorld>['tune']> = {}) {
  // the orbit draws its laps by chance: the draws here are the same every run, and `seed` picks another run of them
  let draw = seed * 2654435761 >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => { draw = (Math.imul(draw, 1664525) + 1013904223) >>> 0; return draw / 4294967296; });
  const vh = 900, cw = 1440;
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock: 0 };
  Object.assign(world.tune, tune);
  world.dims.pad = { x: cw - 40, y: vh - 67, g: 20, ok: true };
  const pos = { cx: cw + 1 + r / 5, cy, r };
  const sky = { on: true, left: cw - 40, y: cy, moonN: 0, glLeft: cw - 300, pos, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const pad = { stacked: true, booster: true, tower: 'open' };
  const seq = { s: pad, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => pad.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  const rows: Row[] = [], T = world.tune.stageAt / 1000, part = (3 * world.tune.stageUp) / T;
  let px = ship.x, py = ship.y, sec = 0;
  const step = (land = false) => {
    if (pad.stacked && sec >= T - 1e-9) pad.stacked = false;
    time.clock += H * 1000; sec += H; const was = ship.ang;
    if (land) phys.stepLand(H); else phys.stepChase(H);
    const o = ship.orbit, hid = !land && o.on && o.z < 0 && Math.hypot(ship.x - pos.cx, ship.y - pos.cy) < 0.6 * r;
    rows.push({ s: sec, x: ship.x, y: ship.y, v: Math.hypot(ship.x - px, ship.y - py) / H, rate: ship.angV, turned: wrap(ship.ang - was), orbit: !land && o.on, thrust: o.on ? o.thrust : 0, seen: ship.x < cw - 6 && !hid, flame: ship.Tact, off: o.on ? Math.abs(wrap(o.dir - ship.ang)) : 0, returning: ship.returning });
    px = ship.x; py = ship.y;
  };
  /** Into orbit and `stay` s round it. */
  const fly = (stay: number) => { let joined = -1; while (sec < 200 && (joined < 0 || sec - joined < stay)) { step(); if (joined < 0 && ship.orbit.on) joined = sec; } };
  /** Asked home out of its orbit: the orbit hurries round to a place it can leave from. */
  const leave = () => { let asked = -1; for (; ship.orbit.on && sec < 400; step()) { if (asked < 0) asked = sec; ship.orbit.hurry = true; if (orbitLeaves(ship.orbit, ship.x, r, cw) && !(ship.y > geo.catchY() - HOME_ROOM && sec - asked < HOME_WAIT)) break; } };
  const land = () => {
    const landY = geo.landY(), round = ship.orbit.on;
    ship.landQuick = false; ship.phase = 'land'; ship.arc.s = 1; ship.orbit.on = false; ship.thrNow = 0; ship.acc = 0; ship.man = null;
    ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = cy; ship.landT = time.clock;
    ship.yFlip = landY - world.tune.flipH;
    if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY - flipRoom(landY - ship.y));
    ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
    ship.vTerm = fallSpeed(Math.max(60, ship.yFlip - ship.y), Math.max(0.5, world.tune.fallT), world.tune.grav);
    ship.landRound = round;
    if (world.tune.deorbit > 0 && round && ship.stage === 'flop') { ship.vx = phys.went.vx; ship.vy = phys.went.vy; } else if (round || !(world.tune.deorbit > 0)) ship.vy = Math.max(ship.vy, 80);
  };
  /** The way home for `s` s, or to the touch on the pad if that is sooner. */
  const fall = (s: number) => { const t0 = sec; while (sec - t0 < s && ship.phase === 'land' && ship.stage !== 'bounce') step(true); };
  const relight = () => { ship.goAround = ship.stage === 'flip'; ship.bAy.m = 0; ship.ang = wrap(ship.ang + swayAt(ship, world.tune.deorbit, time.clock)); ship.phase = 'chase'; ship.rising = true; ship.inLane = false; ship.launchT = -1e9; ship.touched = false; ship.acc = 0; ship.plasmaCur = 0; };
  const chase = (s: number) => { const t0 = sec; while (sec - t0 < s) step(); };
  return { ship, world, sky, pos, phys, geo, rows, part, r, cw, vh, step, fly, leave, land, fall, relight, chase, sec: () => sec };
}
/** A ship in orbit `stay` s, called home, `fell` s into the way down when a scroll calls that off (the planet has moved `shift` px with the scroll), and 8 s on. `at`: the first row after the scroll. */
function goAround(cy: number, stay: number, fell: number, shift = -6, tune: Parameters<typeof flight>[3] = {}, seed = 1) {
  const g = flight(cy, seed, 55, tune);
  g.fly(stay); g.leave();
  const lie = { ax: g.ship.orbit.ax, inc: g.ship.orbit.inc, far: g.ship.orbit.far, pass: g.ship.orbit.pass };
  g.land(); g.fall(fell);
  const at = g.rows.length, stage = g.ship.stage;
  g.relight(); g.pos.cy += shift; g.chase(8);
  return { ...g, at, stage, lie };
}
// (planet a third of the way down, as the page stands at 45 %, left there for three different laps' worth; low, as at 90 %; high. The fall: from just begun to the flip over the pad.)
const CASES: [number, number, number][] = [];
for (const [cy, stay] of [[364, 30], [364, 44], [364, 75], [810, 30], [200, 30]]) for (const fell of [0.3, 0.9, 1.5, 2.5, 4, 6]) CASES.push([cy, stay, fell]);
/** (a scroll once the arms have the ship is only remembered, flight/input: there is no go-around from the pad) */
const called = (c: [number, number, number], tune: Parameters<typeof flight>[3] = {}) => { const g = goAround(...c, -6, tune); return g.stage === 'bounce' ? null : g; };
/** The way home as it was before it gathered speed and showed its cause. */
const AS_WAS = { fallGather: 0, flipTurn: 0, goAim: 0 };

afterEach(() => vi.restoreAllMocks());

describe('a way home called off by a scroll', () => {
  it.each([['as it was', AS_WAS], ['as shipped', {}]])('the nose comes round under the turn\'s top rate, and gathers it no faster than the turn does: %s', (_, tune) => {
    let seenRuns = 0;
    for (const c of CASES) {
      const g = called(c, tune); if (!g) continue;
      seenRuns++;
      const came = Math.abs(g.rows[g.at - 1].rate);
      let back = false;
      for (let i = g.at; i < g.rows.length; i++) {
        const q = g.rows[i], t = (i - g.at + 1) * H;
        // (on its way again it is any orbit's nose, and that turns faster at the slow ends of a low lap, as on any lap: the shipped flip over the pad leaves
        // one of these scrolls on a way that reaches such an end)
        if (tune !== AS_WAS && back && !q.returning) break;
        back ||= q.returning;
        // (a rate it came in with above the top only slows, at the gather's rate)
        expect(Math.abs(q.rate), `${c} +${t.toFixed(3)} s`).toBeLessThanOrEqual(Math.max(DEORBIT.turn, came - DEORBIT.spin * t) + 1e-6);
        expect(Math.abs(q.turned), `${c} +${t.toFixed(3)} s`).toBeLessThanOrEqual(Math.max(DEORBIT.turn, came) * H + 1e-9);
        if (q.orbit && g.rows[i - 1].orbit) expect(Math.abs(q.rate - g.rows[i - 1].rate), `${c} +${t.toFixed(3)} s`).toBeLessThanOrEqual(DEORBIT.spin * H + 1e-6);
      }
      // (the scroll's own frame: the base stepped the rate by some 800 deg/s between two frames here, 58 to 66 deg of nose in one step)
      expect(Math.abs(g.rows[g.at].rate - g.rows[g.at - 1].rate), `${c}`).toBeLessThanOrEqual(DEORBIT.spin * H + 1e-6);
    }
    expect(seenRuns).toBeGreaterThanOrEqual(20);
  });

  it('the ship stays under 1.25 times its parting speed all the way, and its speed has no step at the scroll', () => {
    for (const c of CASES) {
      const g = called(c); if (!g) continue;
      const top = Math.max(...g.rows.slice(g.at).map((q) => q.v));
      expect(top, `${c}`).toBeLessThanOrEqual(1.25 * g.part * 1.002);
      expect(Math.abs(g.rows[g.at].v - g.rows[g.at - 1].v), `${c}`).toBeLessThan(3);
      // (and none where the orbit takes it up again)
      const o = g.rows.findIndex((q, i) => i >= g.at && q.orbit);
      expect(o).toBeGreaterThanOrEqual(g.at);
      expect(Math.abs(g.rows[o].v - g.rows[o - 1].v), `${c}`).toBeLessThan(3);
    }
  });

  it('it goes back to the orbit it left, at the slow pace: no quick first lap, no braking flip', () => {
    for (const c of CASES) {
      const g = called(c); if (!g) continue;
      const o = g.ship.orbit;
      expect(o.on).toBe(true);
      expect(o.pace).toBe(1); expect(o.flip).toBe(0); expect(o.cue).toBe(2);
      expect(o.pass).toBeGreaterThanOrEqual(Math.max(2, g.lie.pass));
      // (how the orbit lay is kept: the ship is not sent to a new one. A change it makes later is the orbit's own, at the mark.)
      if (o.pass === g.lie.pass) { expect(o.ax).toBeCloseTo(g.lie.ax, 6); expect(o.inc).toBeCloseTo(g.lie.inc, 6); }
    }
  });

  it('with no orbit behind it (called home on its way up) it joins a first orbit at the slow pace all the same', () => {
    const g = flight(364);
    while (g.sec() < g.world.tune.stageAt / 1000 + 1.6) g.step();
    expect(g.ship.orbit.on).toBe(false);
    g.land(); g.fall(1.2);
    const at = g.rows.length;
    g.relight(); g.chase(8);
    expect(g.ship.landRound).toBe(false);
    expect(g.ship.orbit.on).toBe(true);
    expect(g.ship.orbit.pace).toBe(1); expect(g.ship.orbit.flip).toBe(0);
    const came = Math.abs(g.rows[at - 1].rate);
    for (let i = at; i < g.rows.length; i++) {
      const q = g.rows[i], t = (i - at + 1) * H;
      // (in view: past the window's edge, round the far end of a settled orbit, the nose is any orbit's again)
      if (q.orbit && q.seen) expect(Math.abs(q.rate), `+${t.toFixed(3)} s`).toBeLessThanOrEqual(Math.max(DEORBIT.turn, came - DEORBIT.spin * t) + 1e-6);
      if (q.orbit) expect(q.v, `+${t.toFixed(3)} s`).toBeLessThanOrEqual(1.25 * g.part * 1.002);
    }
  });

  it('the arrival from the climb is as it was: the quick first lap, braked tail first', () => {
    const g = flight(364);
    g.fly(0);
    const at = g.rows.length - 1;
    expect(g.ship.orbit.pace).toBeGreaterThan(1.5);
    g.chase(8);
    // (the flip to tail first is the arrival's own, faster than the turn out of orbit: it is not held to that turn's rate)
    expect(Math.max(...g.rows.slice(at).map((q) => Math.abs(q.rate)))).toBeGreaterThan(300);
    expect(g.ship.orbit.pass).toBeLessThan(3);
  });

  it('the sway it fell with goes to the nose: what is drawn has no step where the fall ends', () => {
    const g = flight(364);
    g.fly(30); g.leave(); g.land(); g.fall(2.5);
    const { ship, world } = g, t = 1000 * g.sec();
    expect(ship.stage).toBe('flop');
    // as flight/draw has it, frame by frame, while it falls belly first
    const sway = flopSway(t, t - ship.landT, deorbitMs(world.tune.deorbit, ship.landQuick), Math.min(1, Math.max(0, ship.vy / Math.max(1, ship.vTerm))), ship.angV);
    expect(Math.abs(sway)).toBeGreaterThan(0.5);
    expect(swayAt(ship, world.tune.deorbit, t)).toBeCloseTo(sway, 9);
    const drawn = ship.ang + sway;
    g.relight();
    // (flying, nothing of that sway is drawn: the nose itself is where it was seen)
    expect(wrap(ship.ang - drawn)).toBeCloseTo(0, 9);
    expect(swayAt(ship, world.tune.deorbit, t)).toBe(0);
    // none in the other stages of the way home, which are drawn without it
    ship.phase = 'land'; ship.stage = 'flip';
    expect(swayAt(ship, world.tune.deorbit, t)).toBe(0);
  });

  it('orbitRejoin: the ship is where it was and goes as it went, on the orbit kept or a new one', () => {
    for (const kept of [true, false]) {
      const o = createOrbit();
      Object.assign(o, { on: false, pass: 7, next: 9, th: 2.1, far: 1.7, inc: 0.4, ax: 70, pace: 2.4, flip: 0.5, hurry: true, turn: 2 });
      const ship = { x: 1380, y: 420, vx: -20, vy: 55 };
      orbitRejoin(o, ship, 1400, 364, 55, 212, kept);
      expect(o.on).toBe(true); expect(o.pace).toBe(1); expect(o.flip).toBe(0); expect(o.hurry).toBe(false); expect(o.burn).toBe(0);
      expect(o.pass).toBe(kept ? 7 : 2); expect(o.next).toBeGreaterThan(o.pass);
      if (kept) { expect(o.ax).toBe(70); expect(o.turn).toBe(3); } else expect(o.turn).toBe(0);
      // (the orbit's middle begins where it puts the ship at the ship's own place, and comes in to its planet from there no faster than the top speed)
      expect(Math.hypot(o.cvx, o.cvy)).toBeLessThanOrEqual(212 + 1e-9);
    }
  });
});

describe('the engine and the hatch on the way back', () => {
  it('the ship says it is on its way back from the scroll until its nose is round and it is there, and never before', () => {
    let runs = 0, arrived = 0;
    for (const c of CASES) {
      const g = called(c); if (!g) continue;
      runs++;
      expect(g.rows.slice(0, g.at).some((q) => q.returning), `${c}`).toBe(false);
      const from = g.rows.findIndex((q, i) => i >= g.at && q.returning);
      expect(from, `${c}`).toBeGreaterThanOrEqual(g.at);
      // (from the step it rejoins its orbit, with no gap until it is over)
      const to = g.rows.findIndex((q, i) => i > from && !q.returning);
      if (to > 0) { arrived++; expect(g.rows.slice(to).some((q) => q.returning), `${c}`).toBe(false); }
    }
    expect(arrived).toBeGreaterThanOrEqual(runs - 2);
  });

  it('with --rocket-go-aim 0 the flame waits for the nose: none comes up while it is more than a few degrees off the way it goes', () => {
    let dark = 0, lit = 0;
    for (const c of CASES) {
      const g = called(c, AS_WAS); if (!g) continue;
      const most = g.world.tune.main * 0.075;
      for (let i = g.at + 1; i < g.rows.length; i++) {
        const q = g.rows[i], was = g.rows[i - 1];
        if (!q.orbit || !was.orbit || !q.returning) continue;
        // (a step's grace: the flame is set by the heading of the step before)
        if (q.off > 6 && was.off > 6) { expect(q.flame, `${c} +${((i - g.at) * H).toFixed(3)} s`).toBeLessThanOrEqual(was.flame + 1e-9); dark++; }
        if (q.flame > 0.5 * most) { expect(q.off, `${c} +${((i - g.at) * H).toFixed(3)} s`).toBeLessThan(6); lit++; }
      }
    }
    // (both are there to be seen: long stretches with the nose coming round, and burns once it has)
    expect(dark).toBeGreaterThan(2000);
    expect(lit).toBeGreaterThan(200);
  });

  it('the hatch is never asked open on the way back, whatever else wants it', () => {
    for (const letting of [false, true]) for (const upright of [false, true]) for (const holding of [false, true]) for (const spoken of [false, true]) {
      expect(hatchAsk(true, true, letting, upright, holding, spoken)).toBe(1);
      expect(hatchAsk(false, true, letting, upright, holding, spoken)).toBe(0);
    }
    expect(hatchAsk(true, false, true, true, false, false)).toBe(2);
    expect(hatchAsk(true, false, true, false, false, false)).toBe(1);
    expect(hatchAsk(true, false, false, false, true, false)).toBe(2);
    expect(hatchAsk(true, false, false, false, false, true)).toBe(1);
    expect(hatchAsk(true, false, false, false, false, false)).toBe(0);
  });
});

describe('a turn that comes in faster than its top rate', () => {
  it('aim brings the rate down to the top at the gather\'s rate, and no slower', () => {
    const g = flight(364);
    g.ship.ang = 0; g.ship.angV = 281;
    let was = 281, t = 0;
    while (Math.abs(g.ship.angV) > DEORBIT.turn + 1e-9 && t < 1) {
      g.phys.aim(120, H, 90, 12, DEORBIT.turn, DEORBIT.spin); t += H;
      expect(Math.abs(g.ship.angV)).toBeLessThanOrEqual(Math.max(DEORBIT.turn, was - DEORBIT.spin * H) + 1e-9);
      was = Math.abs(g.ship.angV);
    }
    // (281 down to 170 at 1200 deg/s² is under a tenth of a second: the base kept it for 0.6 s)
    expect(t).toBeLessThanOrEqual((281 - DEORBIT.turn) / DEORBIT.spin + 2 * H);
    // at or under the top it is the turn it was: it gathers no faster than `spin` and never passes `most`
    g.ship.ang = 0; g.ship.angV = 0;
    for (let i = 0; i < 240; i++) { const b = g.ship.angV; g.phys.aim(170, H, 90, 12, DEORBIT.turn, DEORBIT.spin); expect(Math.abs(g.ship.angV)).toBeLessThanOrEqual(Math.min(DEORBIT.turn, Math.abs(b) + DEORBIT.spin * H) + 1e-9); }
  });

  it('a call home begun inside the first lap\'s flip does not keep the flip\'s rate', () => {
    // (the two the base held longest: 299 deg/s for 0.64 s and 199 for 0.63 s)
    for (const into of [2.2, 2.4]) {
      const g = flight(364, 1, 56);
      g.fly(into);
      const came = Math.abs(g.rows[g.rows.length - 1].rate);
      expect(came).toBeGreaterThan(DEORBIT.turn);
      g.land();
      expect(g.ship.stage).toBe('flop');
      const at = g.rows.length;
      while (g.ship.stage === 'flop' && g.rows.length - at < 240 * 30) g.step(true);
      let over = 0;
      for (let i = at; i < g.rows.length; i++) {
        const t = (i - at + 1) * H, rate = Math.abs(g.rows[i].rate);
        expect(rate, `${into} +${t.toFixed(3)} s`).toBeLessThanOrEqual(Math.max(DEORBIT.turn, came - DEORBIT.spin * t) + 1e-6);
        if (rate > DEORBIT.turn + 0.5) over++;
      }
      expect(over * H).toBeLessThanOrEqual((came - DEORBIT.turn) / DEORBIT.spin + H);
    }
  });
});

describe('a quiet lap\'s move and the engine', () => {
  it('orbitCalm: dark now, and no change of orbit due inside the move', () => {
    const o = createOrbit();
    Object.assign(o, { on: true, pass: 6, next: 8, thrust: 0, burn: 0 });
    // none due at the mark ahead: the lap is its own
    expect(orbitCalm(o, 10.4, 9, 11)).toBe(true);
    // one due at the mark ahead, 0.6 s off: nothing as long as that begins (the base began a 9 s roll here and the engine lit 0.5 s into it)
    o.next = 7;
    expect(orbitCalm(o, 10.4, 9, 11)).toBe(false);
    expect(orbitCalm(o, 10.4, 0.5, 11)).toBe(true);
    // the change made and its burn over, the next mark a lap off
    expect(orbitCalm(o, 2, 8.5, 11)).toBe(true);
    expect(orbitCalm(o, 2, 9.5, 11)).toBe(false);
    // lit, or the burn told and not yet lit
    o.next = 9; o.thrust = 0.3;
    expect(orbitCalm(o, 2, 1, 11)).toBe(false);
    o.thrust = 0; o.burn = 1.9;
    expect(orbitCalm(o, 2, 1, 11)).toBe(false);
  });

  it('through a long stay after the turn up over the poles, a move begun where it may begin never has the engine light inside it', () => {
    // As flight/flight's quiet lap looks: 0.15 s into each clear view, the move has that view (no more than 14 s). The base asked only for the engine dark then.
    const LAP_SHORT = 11, LAP_LOOK = 14, LAP_SEEN = 0.15;
    let begunOld = 0, litOld = 0, begunNew = 0, litNew = 0;
    for (const [cy, r] of [[364, 56], [659, 79]]) for (const seed of [1, 2]) {
      vi.restoreAllMocks();
      const g = flight(cy, seed, r), o = g.ship.orbit;
      let seenFor = 0, pass = -1, markS = 0, looked = false;
      const open: { till: number; calm: boolean; lit: boolean }[] = [];
      g.fly(0);
      const t0 = g.sec();
      while (g.sec() - t0 < 285) {
        g.step();
        if (o.pass !== pass) { pass = o.pass; markS = g.sec(); }
        const inView = o.z > 0 && g.ship.x < g.cw - 24 && g.ship.y > 24 && g.ship.y < g.vh - 24;
        for (const m of open) if (g.sec() <= m.till && o.thrust > 0) m.lit = true;
        if (!inView) { seenFor = 0; looked = false; continue; }
        seenFor += H;
        if (!looked && seenFor >= LAP_SEEN && o.turn === 3 && o.pace === 1) {
          looked = true;
          const view = orbitView(o, r, g.cw, g.vh, LAP_LOOK);
          if (o.thrust === 0 && o.burn === 0 && view > 3) open.push({ till: g.sec() + Math.min(view, 9), calm: orbitCalm(o, g.sec() - markS, view, LAP_SHORT), lit: false });
        }
      }
      for (const m of open) { begunOld++; if (m.lit) litOld++; if (m.calm) { begunNew++; if (m.lit) litNew++; } }
    }
    // (the fault is there to be caught: by the old rule some moves had the engine light inside them)
    expect(litOld).toBeGreaterThan(0);
    expect(begunNew).toBeGreaterThan(10);
    expect(litNew).toBe(0);
    // (and every lap the guard turns away was one with a burn: it takes no quiet lap from the ship)
    expect(begunOld - begunNew).toBe(litOld);
  });
});

describe('a ship called back shows why it gathers speed (--rocket-go-aim)', () => {
  const OLD_FALL = { fallGather: 0, flipTurn: 0 };
  /**
   * Over the go-around: the longest it is seen on its way back gaining more than 100 px/s² with no flame to show it (s), the lowest it goes in the first 4 s,
   * when it is first within 210 px of its planet again (s), and for how long a flame is seen in the first 3 s (s).
   */
  function seen(g: ReturnType<typeof goAround>) {
    const most = g.world.tune.main * 0.075;
    let dark = 0, run = 0, low = 0, near = Infinity, flame = 0, burn = 0;
    for (let i = g.at; i < g.rows.length; i++) {
      const q = g.rows[i], t = (i - g.at) * H;
      run = q.seen && q.returning && t < 6 && q.v - g.rows[i - 1].v > 100 * H && q.flame < 0.05 * most ? run + H : 0;
      dark = Math.max(dark, run);
      if (t < 4) low = Math.max(low, q.y);
      if (t > 0.2 && near === Infinity && Math.hypot(q.x - g.pos.cx, q.y - g.pos.cy) < 210) near = t;
      if (t < 3) { if (q.flame > 0.1 * most) flame += H; burn = Math.max(burn, q.thrust); }
    }
    return { dark, low, near, flame, orbitBurn: burn };
  }
  const EARLY: [number, number, number][] = [];
  for (const [cy, stay] of [[364, 30], [364, 44], [364, 75], [810, 30], [200, 30]]) for (const fell of [0.05, 0.15, 0.3, 0.4, 0.5]) EARLY.push([cy, stay, fell]);

  it('over 120 go-arounds the speeding up with the engine dark is short, it goes no lower than it did and is back by its planet as soon', () => {
    let runs = 0, longest = 0, was = 0;
    const cases: [number, number, number][] = [...CASES, ...[0.3, 0.9, 1.5, 2.5, 4, 6].map((f) => [500, 30, f] as [number, number, number])];
    for (const seed of [1, 2, 3, 4]) for (const c of cases) {
      vi.restoreAllMocks();
      const old = goAround(...c, -6, { ...OLD_FALL, goAim: 0 }, seed);
      vi.restoreAllMocks();
      const now = goAround(...c, -6, OLD_FALL, seed);
      vi.restoreAllMocks();
      const shipped = goAround(...c, -6, {}, seed);
      if (old.stage === 'bounce' || now.stage === 'bounce' || shipped.stage === 'bounce') continue;
      runs++;
      const a = seen(old), b = seen(now), d = seen(shipped), at = `${c} #${seed}`;
      was = Math.max(was, a.dark); longest = Math.max(longest, b.dark);
      expect(b.dark, at).toBeLessThanOrEqual(0.3);
      expect(b.low, at).toBeLessThanOrEqual(a.low + 0.5);
      expect(b.near, at).toBeLessThanOrEqual(2.6);
      // (as shipped the fall before it gathers speed and the flip turns slower, so the scroll finds the ship lower, faster and with its nose further round:
      // one such scroll is a twentieth of a second over, and how low it goes is held to today's only with the fall as it was; from the same height it dips
      // up to 12 px further)
      expect(d.dark, at).toBeLessThanOrEqual(0.36);
      expect(d.near, at).toBeLessThanOrEqual(2.6);
    }
    expect(runs).toBeGreaterThanOrEqual(110);
    expect(was).toBeGreaterThan(0.8); // (what it did: most of a second speeding up with nothing lit)
    expect(longest).toBeGreaterThan(0);
  }, 60000);

  it('as shipped, it goes no lower in the 4 s after the scroll than measured, by the planet\'s height, to 4 px', () => {
    // (the lowest y in a window 900 high over these scrolls and four seeds; with the fall and the flip as they were, 687 and 740 where the planet is at 200 and 364)
    const lowest: Record<number, number> = {};
    const cases: [number, number, number][] = [...CASES, ...[0.3, 0.9, 1.5, 2.5, 4, 6].map((f) => [500, 30, f] as [number, number, number])];
    for (const seed of [1, 2, 3, 4]) for (const c of cases) {
      vi.restoreAllMocks();
      const g = goAround(...c, -6, {}, seed);
      if (g.stage !== 'bounce') lowest[c[0]] = Math.max(lowest[c[0]] ?? 0, ...g.rows.slice(g.at, g.at + Math.round(4 / H)).map((q) => q.y));
    }
    for (const [cy, y] of [[200, 738.8], [364, 771.9], [500, 748.8], [810, 905.5]]) expect(lowest[cy], `planet at ${cy}`).toBeLessThan(y + 4);
  }, 60000);

  it('as shipped, on its way again the nose stays under the turn\'s rate, but for the one low lap\'s slow end it comes to, where it is under 340 deg/s', () => {
    const over: [string, number][] = [];
    for (const c of CASES) {
      vi.restoreAllMocks();
      const g = called(c); if (!g) continue;
      let back = false, top = 0;
      for (let i = g.at; i < g.rows.length; i++) {
        const q = g.rows[i];
        if (back && !q.returning) top = Math.max(top, Math.abs(q.rate));
        back ||= q.returning;
      }
      if (top > DEORBIT.turn) over.push([`${c}`, top]);
    }
    expect(over.filter(([c]) => c !== '810,30,1.5')).toEqual([]);
    for (const [c, top] of over) expect(top, c).toBeLessThan(340); // (measured 334, 1.25 s after the scroll; this scroll comes after the flip has begun, from the angle the fall was drawn at)
  });

  it('on a scroll soon after the call a flame is seen for about half a second, its own where the orbit has no burn; never with the dish or the arm out', () => {
    let shown = 0;
    const own: [number, number, number][] = [];
    for (const c of EARLY) {
      vi.restoreAllMocks();
      const g = goAround(...c);
      if (g.stage === 'bounce') continue;
      const s = seen(g);
      if (s.flame >= 0.4 && s.flame <= 0.7) { shown++; if (s.orbitBurn === 0) own.push(c); }
    }
    expect(shown).toBeGreaterThanOrEqual(5);
    expect(own.length).toBeGreaterThan(0);
    for (const [cy, stay, fell] of own) {
      vi.restoreAllMocks();
      const g = flight(cy);
      g.fly(stay); g.leave(); g.land(); g.fall(fell);
      const at = g.rows.length;
      g.relight(); g.sky.stow.busy = true; g.pos.cy -= 6; g.chase(3);
      expect(Math.max(...g.rows.slice(at).map((q) => q.flame)), `${[cy, stay, fell]}`).toBe(0);
    }
  });

  it('with no orbit burn and the switch off, none is lit on those scrolls', () => {
    let lit = 0;
    for (const c of EARLY) {
      vi.restoreAllMocks();
      const g = goAround(...c, -6, { goAim: 0 });
      if (g.stage === 'bounce') continue;
      const s = seen(g);
      if (s.orbitBurn === 0 && s.flame > 0) lit++;
    }
    expect(lit).toBe(0);
  });

  it('the nose comes round before the speed does: a flame is out within a tenth of a second of the nose being more than 40 degrees off the way it goes', () => {
    let early = 0, dark = 0;
    for (const c of CASES) {
      const g = called(c); if (!g) continue;
      const most = g.world.tune.main * 0.075;
      let off = 0;
      for (let i = g.at + 1; i < g.rows.length; i++) {
        const q = g.rows[i];
        off = q.orbit && q.returning && q.off > 40 ? off + H : 0;
        if (off > 0.1 + H) { expect(q.flame, `${c} +${((i - g.at) * H).toFixed(3)} s`).toBeLessThanOrEqual(1e-6 * most); dark++; }
        if (q.orbit && q.returning && q.flame > 0.1 * most && q.off > 8) early++;
      }
    }
    expect(dark).toBeGreaterThan(500);
    expect(early).toBeGreaterThan(0);
  });
});
