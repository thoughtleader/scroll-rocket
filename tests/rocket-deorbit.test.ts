import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { clamp } from '../src/core/math';
import { HOME_ROOM, HOME_WAIT, flipRoom, orbitLeaves } from '../src/core/orbit';
import { BELLY, DEORBIT, createPhysics, deorbitMs, flopSway } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';
import { DEFAULTS } from '../src/core/tune';

const H = 1 / 240;
type Row = { s: number; x: number; y: number; vx: number; vy: number; rate: number; ang: number; stage: string };
/**
 * A whole flight in the demo page's window (1440 by 900, the planet of radius 46 where it stands a third of the way down the page): launched on its booster, into
 * orbit, left there `stay` s, then called home as the flight's own beginLand does (the orbit hurries round to a place it can leave from) and stepped to the flip.
 * A row is one physics step, with the speed the ship is seen to move at (its place now less its place a step ago) and the rate its nose swings at; `call` is
 * the first row of the way home. `nose` turns the ship to that heading at the call (a turn of its own choosing would be a small one).
 */
function home({ deorbit = DEFAULTS.deorbit, quick = false, stay = 14, nose = Number.NaN, cy = 336, seed = 1, at = 0 } = {}) {
  // the orbit draws its laps by chance: the draws here are the same every run, and `seed` picks another run of them
  let draw = seed * 2654435761 >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => { draw = (Math.imul(draw, 1664525) + 1013904223) >>> 0; return draw / 4294967296; });
  const vh = 900, cw = 1440, r = 46;
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock: 0 };
  world.tune.deorbit = deorbit;
  world.dims.pad = { x: cw - 40, y: vh - 67, g: 20, ok: true };
  const sky = { on: true, left: cw - 40, y: cy, moonN: 0, glLeft: cw - 300, pos: { cx: cw + 1 + r / 5, cy, r }, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const pad = { stacked: true, booster: true, tower: 'open' };
  const seq = { s: pad, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => pad.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  const rows: Row[] = [], T = world.tune.stageAt / 1000;
  let px = ship.x, py = ship.y, sec = 0, joined = -1, asked = -1, call = -1;
  const step = (land: boolean) => {
    time.clock += H * 1000; sec += H;
    if (land) phys.stepLand(H); else phys.stepChase(H);
    rows.push({ s: sec, x: ship.x, y: ship.y, vx: (ship.x - px) / H, vy: (ship.y - py) / H, rate: ship.angV, ang: ship.ang, stage: land ? ship.stage : 'orbit' });
    px = ship.x; py = ship.y;
  };
  // up, round, and left in orbit a while
  while (sec < 60 && (at > 0 ? sec < at && !ship.orbit.on : joined < 0 || sec - joined < stay)) {
    if (pad.stacked && sec >= T - 1e-9) pad.stacked = false;
    step(false);
    if (joined < 0 && ship.orbit.on) joined = sec;
  }
  // called home: it hurries round until it can leave (flight/flight beginLand)
  ship.landQuick = quick;
  for (; ship.orbit.on && sec < 120; step(false)) {
    if (asked < 0) asked = sec;
    ship.orbit.hurry = true;
    if (orbitLeaves(ship.orbit, ship.x, r, cw) && !(ship.y > geo.catchY() - HOME_ROOM && sec - asked < HOME_WAIT)) break;
  }
  call = rows.length;
  const before = rows[call - 1], landY = geo.landY(), round = ship.orbit.on;
  ship.phase = 'land'; ship.arc.s = 1; ship.orbit.on = false; ship.thrNow = 0; ship.acc = 0; ship.man = null;
  ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = cy; ship.landT = time.clock;
  if (!Number.isNaN(nose)) ship.ang = nose;
  ship.yFlip = landY - world.tune.flipH;
  if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY - flipRoom(landY - ship.y));
  ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
  const dist = Math.max(60, ship.yFlip - ship.y), a = 0.8 * world.tune.grav, fall = Math.max(0.5, world.tune.fallT) * (quick ? 0.7 : 1);
  ship.vTerm = clamp(a * (fall - Math.sqrt(Math.max(0, fall * fall - (2 * dist) / a))), 60, 2600);
  const told = { vx: ship.vx, vy: ship.vy };
  if (world.tune.deorbit > 0 && ship.stage === 'flop') { if (round) { ship.vx = phys.went.vx; ship.vy = phys.went.vy; } } else ship.vy = Math.max(ship.vy, 80);
  const t0 = sec;
  while ((ship.stage as string) === 'flop' && sec - t0 < 30) step(true);
  return { rows, call, before, told, went: { ...phys.went }, t0, fell: sec - t0, fall: ship.vTerm, stage: ship.stage as string, cw, turn: deorbitMs(deorbit, quick) / 1000 };
}
/** The biggest change of the seen speed from one step to the next over rows `from` to `to`, px/s, and of the nose's rate, deg/s. */
const steps = (rows: Row[], from: number, to: number) => {
  let v = 0, rate = 0;
  for (let k = Math.max(1, from); k < Math.min(rows.length, to); k++) {
    v = Math.max(v, Math.hypot(rows[k].vx - rows[k - 1].vx, rows[k].vy - rows[k - 1].vy));
    rate = Math.max(rate, Math.abs(rows[k].rate - rows[k - 1].rate));
  }
  return { v, rate };
};

/** The fastest the nose swings on the way down, deg/s. */
const topRate = (f: ReturnType<typeof home>) => Math.max(...f.rows.slice(f.call).map((q) => Math.abs(q.rate)));
// one physics step may change the seen speed by this much, px/s (a push of 1200 px/s², about the landing burn's): the turn stays well under it, the old cut was 25 times it
const SMOOTH = 5;
// and the nose's rate by this much, deg/s (2400 deg/s²): a half turn begun at once, as the cut began it, changes it by 67
const TURN_ON = 10;

afterEach(() => { vi.restoreAllMocks(); });

describe('the turn out of orbit', () => {
  it('is a beat of 700 ms, 450 on a pointer call, and none at 0', () => {
    expect(DEFAULTS.deorbit).toBe(700);
    expect(deorbitMs(700, false)).toBe(700);
    expect(deorbitMs(700, true)).toBeCloseTo(450, 6);
    expect(deorbitMs(0, true)).toBe(0);
    expect(DEORBIT.puff * 700).toBeCloseTo(250, 6); expect(DEORBIT.bend * 700).toBeCloseTo(600, 6);
    expect(DEORBIT.glow * 700).toBeCloseTo(400, 6); expect(DEORBIT.glowUp * 700).toBeCloseTo(900, 6);
  });

  it('keeps the speed it came round at across the call: no step in what the ship is seen to do', () => {
    for (const how of [{}, { quick: true }, { stay: 20 }, { stay: 30 }, { cy: 150 }, { cy: 600 }]) {
      const f = home(how), { rows, call } = f, first = rows[call], last = rows[call - 1];
      expect(f.stage, JSON.stringify(how)).toBe('flip');
      // the first step home goes on as the last step of the orbit did
      expect(Math.hypot(first.vx - last.vx, first.vy - last.vy), JSON.stringify(how)).toBeLessThan(1);
      expect(Math.abs(first.rate - last.rate), JSON.stringify(how)).toBeLessThan(1);
      // and nothing steps after it, all the way to the flip
      expect(steps(rows, call, rows.length).v, JSON.stringify(how)).toBeLessThan(SMOOTH);
    }
  });

  it('hands over the speed the ship really had, which a hurried orbit tells short', () => {
    const f = home();
    const seen = Math.hypot(f.before.vx, f.before.vy), told = Math.hypot(f.told.vx, f.told.vy);
    expect(seen).toBeGreaterThan(2 * told); // called home on the far side it hurries round, and tells the pace it would have had unhurried
    expect(Math.hypot(f.went.vx - f.before.vx, f.went.vy - f.before.vy)).toBeLessThan(0.5);
  });

  it('with the turn tuned to 0 it is cut as it was: a step of over 100 px/s in one frame', () => {
    const f = home({ deorbit: 0 }), { rows, call } = f;
    expect(steps(rows, call, call + 1).v).toBeGreaterThan(100);
    expect(rows[call].vy).toBeGreaterThan(70); // the old kick downward
    expect(f.stage).toBe('flip');
  });

  it('bends that speed into the fall inside the beat, and is falling at its terminal speed well before the flip', () => {
    for (const how of [{}, { quick: true }, { cy: 150 }]) {
      const f = home(how), { rows, call } = f, at = (sec: number) => rows[Math.min(rows.length - 1, call + Math.round(sec / H))];
      const mid = at(f.turn * DEORBIT.puff), done = at(f.turn * DEORBIT.bend + 0.05);
      expect(Math.hypot(mid.vx, mid.vy), JSON.stringify(how)).toBeGreaterThan(40); // through the retro puff it still carries most of what it came with
      expect(Math.abs(done.vy - f.fall), JSON.stringify(how)).toBeLessThan(2);
      expect(Math.abs(done.vx), JSON.stringify(how)).toBeLessThan(12);
      expect(f.fell, JSON.stringify(how)).toBeGreaterThan(f.turn + 0.5);
    }
    // the beat costs the way down about half a second, no more
    expect(home().fell - home({ deorbit: 0 }).fell).toBeLessThan(0.6);
  });

  it('turns belly first at a deliberate rate, well under the landing flip\'s, however far round the nose has to come', () => {
    expect(DEORBIT.turn).toBe(170); expect(DEORBIT.spin * H).toBe(5);
    for (const how of [{}, { quick: true }, { stay: 20 }, { stay: 30 }, { nose: 90 }, { nose: 60, quick: true }]) {
      const f = home(how);
      expect(topRate(f), JSON.stringify(how)).toBeLessThanOrEqual(DEORBIT.turn + 1e-6);
      expect(Math.abs(f.rows[f.rows.length - 1].ang - BELLY), JSON.stringify(how)).toBeLessThan(6); // and is belly first by the flip
      // the turn comes on over the puff's stretch and gathers its rate, so the rate never steps, even on a half turn
      expect(steps(f.rows, f.call, f.rows.length).rate, JSON.stringify(how)).toBeLessThan(TURN_ON);
    }
    // the common call, on the far side with the nose already near the fall's: a slow swing, nowhere near the cap
    expect(topRate(home())).toBeLessThan(100);
    // a half turn does reach the cap, where with no turn it would spin far faster
    expect(topRate(home({ nose: 90 }))).toBeGreaterThan(165);
    expect(topRate(home({ nose: 90, deorbit: 0 }))).toBeGreaterThan(300);
  });

  it('wherever round the orbit it is called from: nothing steps, it stays inside the edge it may leave from, and climbs no more than the speed it came with carries it', () => {
    let seen = 0, right = 0;
    for (const seed of [1, 2, 3]) for (const stay of [14, 17, 20, 23, 26, 30, 34, 40]) for (const quick of [false, true]) {
      const how = { seed, stay, quick }, f = home(how), land = f.rows.slice(f.call), j = steps(f.rows, f.call, f.rows.length);
      expect(f.stage, JSON.stringify(how)).toBe('flip');
      expect(j.v, JSON.stringify(how)).toBeLessThan(SMOOTH);
      expect(j.rate, JSON.stringify(how)).toBeLessThan(TURN_ON);
      expect(topRate(f), JSON.stringify(how)).toBeLessThanOrEqual(DEORBIT.turn + 1e-6);
      expect(Math.max(...land.map((q) => q.x)), JSON.stringify(how)).toBeLessThanOrEqual(f.cw - 24);
      expect(f.before.y - Math.min(...land.map((q) => q.y)), JSON.stringify(how)).toBeLessThan(16);
      seen++; if (f.before.vx > 0) right++;
    }
    expect(seen).toBe(48);
    expect(right).toBeGreaterThan(0); // some of these leave heading for the window's edge
  });

  it('called home in mid-flight, not in orbit, it is the same turn: the climb is bent over, where the cut stopped it dead and spun the nose', () => {
    let flew = 0;
    for (const cy of [70, 110, 336, 600]) for (const at of [3, 4, 5, 6, 7, 8]) for (const quick of [false, true]) {
      const how = { cy, at, quick }, f = home(how), land = f.rows.slice(f.call);
      if (!land.length) continue; // too low for a belly-first fall: it goes straight to the flip, as it did
      const j = steps(f.rows, f.call, f.rows.length), first = f.rows[f.call], last = f.rows[f.call - 1];
      expect(Math.hypot(first.vx - last.vx, first.vy - last.vy), JSON.stringify(how)).toBeLessThan(1);
      expect(j.v, JSON.stringify(how)).toBeLessThan(8); // (a climb of 180 px/s turned over in 0.39 s on a pointer's call is a harder push than any orbit's)
      expect(j.rate, JSON.stringify(how)).toBeLessThan(30); // (the chase can hand it over spinning: that is braked, not stepped)
      expect(topRate(f), JSON.stringify(how)).toBeLessThanOrEqual(Math.max(DEORBIT.turn, Math.abs(last.rate)) + 1e-6);
      expect(Math.abs(f.rows[f.rows.length - 1].ang - BELLY), JSON.stringify(how)).toBeLessThan(6);
      expect(Math.max(...land.map((q) => q.x)), JSON.stringify(how)).toBeLessThanOrEqual(f.cw - 24);
      // it climbs on a little, never to the window's top (a ship already nearer than 24 px goes no nearer than a pixel or two)
      expect(Math.min(...land.map((q) => q.y)), JSON.stringify(how)).toBeGreaterThan(Math.min(24, f.before.y - 2));
      flew++;
    }
    expect(flew).toBeGreaterThan(30);
    const cut = home({ at: 4, deorbit: 0 });
    expect(steps(cut.rows, cut.call, cut.call + 1).v).toBeGreaterThan(200);
    expect(topRate(cut)).toBeGreaterThan(300);
  });
});

describe('the sway the drawing adds to the nose in the fall comes on over the turn out of orbit', () => {
  /** The sway as it was drawn before there was a turn: all of it from the frame of the call. */
  const old = (t: number, fall: number) => Math.sin(t / 210) * 5 * fall + Math.sin(t / 95) * 1.6;

  it('is nothing on the frame of the call, whenever that is, and all of it once the turn is over', () => {
    for (const quick of [false, true]) {
      const turn = deorbitMs(DEFAULTS.deorbit, quick);
      for (let t = 0; t < 4000; t += 37) for (const fall of [0, 0.3, 1]) {
        expect(Math.abs(flopSway(t, 0, turn, fall))).toBe(0);
        expect(flopSway(t + turn, turn, turn, fall)).toBe(old(t + turn, fall));
        expect(flopSway(t + 3 * turn, 3 * turn, turn, fall)).toBe(old(t + 3 * turn, fall));
      }
    }
  });

  it('has no step in it: from one frame to the next it moves no more than the old sway did at its quickest, and a little for coming on', () => {
    // the old sway turned the nose at up to 5 / 210 + 1.6 / 95 deg a ms (41 deg/s), and at the call it was there at once: up to 6.6 deg in one frame
    const turn = deorbitMs(DEFAULTS.deorbit, false), frame = 1000 / 60;
    let most = 0, first = 0, wasFirst = 0;
    for (let call = 0; call < 3000; call += 13) {
      let was = 0; // (in orbit there is none)
      for (let since = 0; since <= turn + 200; since += frame) {
        const now = flopSway(call + since, since, turn, 1);
        most = Math.max(most, Math.abs(now - was));
        if (since === frame) first = Math.max(first, Math.abs(now));
        was = now;
      }
      wasFirst = Math.max(wasFirst, Math.abs(old(call, 1)));
    }
    expect(wasFirst).toBeGreaterThan(6);   // (what the call's own frame showed before: a step of up to 6.6 deg)
    expect(first).toBeLessThan(0.02);      // (and the frame after it now)
    expect(most).toBeLessThan(0.95);       // (0.68 a frame is the old sway's own quickest; the rest is its coming on)
  });

  it('is as it was with the turn tuned off: all there from the call', () => {
    for (let t = 0; t < 2000; t += 41) for (const since of [0, 10, 500]) expect(flopSway(t, since, 0, 0.7)).toBe(old(t, 0.7));
  });

  it('gives way while the nose swings fast, so a half turn is never drawn faster than about 180 deg/s, and is still over in good time', () => {
    // all of the sway under four tenths of the turn's top rate, none of it from nine tenths up; with the turn tuned off it never gives way
    const turn = deorbitMs(DEFAULTS.deorbit, false);
    for (let t = 0; t < 2000; t += 41) {
      expect(flopSway(t, 2 * turn, turn, 0.7, 0.4 * DEORBIT.turn)).toBe(old(t, 0.7));
      expect(Math.abs(flopSway(t, 2 * turn, turn, 0.7, -0.9 * DEORBIT.turn))).toBe(0);
      expect(flopSway(t, 500, 0, 0.7, 900)).toBe(old(t, 0.7));
    }
    // a whole flight called home with the nose half a turn from the fall's: drawn every fourth step (60 frames a second) with the sway on the frame's own time
    for (const how of [{ nose: 90 }, { nose: 60, quick: true }, { stay: 20 }]) {
      const f = home(how), land = f.rows.slice(f.call);
      let drawn = 0, was = Number.NaN, belly = -1;
      for (let k = 0; k < land.length; k++) {
        const q = land[k];
        if (belly < 0 && Math.abs(q.ang - BELLY) < 5 && Math.abs(q.rate) < 20) belly = k * H;
        if (k % 4) continue;
        const ms = k * H * 1000, a = q.ang + flopSway(5000 + ms, ms, f.turn * 1000, clamp(q.vy / f.fall, 0, 1), q.rate);
        if (was === was) drawn = Math.max(drawn, Math.abs(((a - was + 540) % 360) - 180) * 60);
        was = a;
      }
      // (at the landing flip's rate with the sway on top it was drawn at up to 274 deg/s, and was belly first after about 1 s)
      expect(topRate(f), JSON.stringify(how)).toBeGreaterThan(165);
      expect(drawn, JSON.stringify(how)).toBeLessThan(180);
      expect(belly, JSON.stringify(how)).toBeGreaterThan(0); expect(belly, JSON.stringify(how)).toBeLessThan(1.4);
    }
  });
});
