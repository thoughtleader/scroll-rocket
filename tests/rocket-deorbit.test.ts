import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { clamp } from '../src/core/math';
import { HOME_ROOM, HOME_WAIT, flipRoom, orbitLeaves, orbitLeavesOver } from '../src/core/orbit';
import { BELLY, DEORBIT, archTime, coastFall, coastMost, createPhysics, deorbitMs, fallSpeed, fallTime, flopSway } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';
import { DEFAULTS } from '../src/core/tune';

const H = 1 / 240;
type Row = { s: number; x: number; y: number; vx: number; vy: number; rate: number; ang: number; stage: string; thrust: number };
/**
 * A whole flight in the demo page's window (1440 by 900, the planet of radius 46 where it stands a third of the way down the page): launched on its booster, into
 * orbit, left there `stay` s, then called home as the flight's own beginLand does (the orbit hurries round to a place it can leave from) and stepped to the flip.
 * A row is one physics step, with the speed the ship is seen to move at (its place now less its place a step ago) and the rate its nose swings at; `call` is
 * the first row of the way home. `nose` turns the ship to that heading at the call (a turn of its own choosing would be a small one). `at`: called home that many
 * s into the flight instead, before it has an orbit; `asOrbit` then gives that call the orbit's turn all the same (as every call had it once), to measure against.
 * `bare`: the ship flies alone, with no booster under it. `down` is the time from the call to the touch on the pad, s; `tail` the rows from the flip to there.
 */
function home({ deorbit = DEFAULTS.deorbit, quick = false, stay = 14, nose = Number.NaN, cy = 336, seed = 1, at = 0, asOrbit = false, bare = false, r = 46, lowArch = DEFAULTS.lowArch, burnEven = DEFAULTS.burnEven, overTop = DEFAULTS.overTop, archWay = DEFAULTS.archWay, homeOver = DEFAULTS.homeOver, handover = DEFAULTS.handover, callTurn = DEFAULTS.callTurn, seenCap = DEFAULTS.seenCap, leanMost = DEFAULTS.leanMost, fallGather = DEFAULTS.fallGather, flipTurn = DEFAULTS.flipTurn, wideArc = DEFAULTS.wideArc, cx = Number.NaN } = {}) {
  // the orbit draws its laps by chance: the draws here are the same every run, and `seed` picks another run of them
  let draw = seed * 2654435761 >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => { draw = (Math.imul(draw, 1664525) + 1013904223) >>> 0; return draw / 4294967296; });
  const vh = 900, cw = 1440;
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock: 0 };
  world.tune.deorbit = deorbit; world.tune.lowArch = lowArch; world.tune.burnEven = burnEven; world.tune.overTop = overTop; world.tune.archWay = archWay; world.tune.homeOver = homeOver;
  world.tune.handover = handover; world.tune.callTurn = callTurn; world.tune.seenCap = seenCap; world.tune.leanMost = leanMost;
  world.tune.fallGather = fallGather; world.tune.flipTurn = flipTurn; world.tune.wideArc = wideArc;
  world.dims.pad = { x: cw - 40, y: vh - 67, g: 20, ok: true };
  const sky = { on: true, left: cw - 40, y: cy, moonN: 0, glLeft: cw - 300, pos: { cx: Number.isNaN(cx) ? cw + 1 + r / 5 : cx, cy, r }, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const pad = { stacked: !bare, booster: !bare, tower: 'open' };
  const seq = { s: pad, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const geo = createGeometry({ ship, world, sky, booster: () => !bare, stacked: () => pad.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  const rows: Row[] = [], tail: Row[] = [], T = world.tune.stageAt / 1000;
  let px = ship.x, py = ship.y, sec = 0, joined = -1, asked = -1, call = -1;
  const step = (land: boolean, into = rows) => {
    time.clock += H * 1000; sec += H;
    if (land) phys.stepLand(H); else phys.stepChase(H);
    into.push({ s: sec, x: ship.x, y: ship.y, vx: (ship.x - px) / H, vy: (ship.y - py) / H, rate: ship.angV, ang: ship.ang, stage: land ? ship.stage : 'orbit', thrust: ship.Tact });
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
    if (world.tune.homeOver > 0 && orbitLeavesOver(ship.orbit, ship.x, ship.y, ship.vx, r, cw)) break;
    if (orbitLeaves(ship.orbit, ship.x, r, cw) && !(ship.y > geo.catchY() - HOME_ROOM && sec - asked < HOME_WAIT)) break;
  }
  const waited = asked < 0 ? 0 : sec - asked;
  call = rows.length;
  const before = rows[call - 1], landY = geo.landY(), round = ship.orbit.on;
  ship.phase = 'land'; ship.arc.s = 1; ship.orbit.on = false; ship.thrNow = 0; ship.acc = 0; ship.man = null;
  ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = cy; ship.landT = time.clock;
  if (!Number.isNaN(nose)) ship.ang = nose;
  ship.yFlip = landY - world.tune.flipH;
  if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY - flipRoom(landY - ship.y));
  ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
  ship.vTerm = fallSpeed(Math.max(60, ship.yFlip - ship.y), Math.max(0.5, world.tune.fallT) * (quick ? 0.7 : 1), world.tune.grav);
  const told = { vx: ship.vx, vy: ship.vy };
  ship.landRound = round || asOrbit;
  if (world.tune.deorbit > 0 && ship.landRound && ship.stage === 'flop') { if (round) { ship.vx = phys.went.vx; ship.vy = phys.went.vy; } } else if (ship.landRound || !(world.tune.deorbit > 0)) ship.vy = Math.max(ship.vy, 80);
  const t0 = sec;
  while ((ship.stage as string) === 'flop' && sec - t0 < 30) step(true);
  const fell = sec - t0, stage = ship.stage as string;
  // on down through the flip and the burn to the touch (in `tail`: `rows` end at the flip)
  let top = 0;
  while ((ship.stage as string) === 'flip' && sec - t0 < 60) { step(true, tail); top = Math.max(top, Math.hypot(ship.vx, ship.vy)); }
  const down = sec - t0;
  // the fastest a ship on a booster may be seen to go: a quarter over the pace it parted at (core/physics topSpeed)
  const cap = Math.min(world.tune.vmax, (1.25 * 3 * world.tune.stageUp) / (world.tune.stageAt / 1000));
  return { rows, tail, call, waited, pad: world.dims.pad, before, room: geo.catchY() - before.y, told, went: { ...phys.went }, t0, fell, down, top, cap, round, fall: ship.vTerm, stage, cw, turn: deorbitMs(deorbit, quick, ship.landRound) / 1000 };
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
      // (with --rocket-fall-gather the fall has no one speed to be at)
      const f = home({ ...how, fallGather: 0 }), { rows, call } = f, at = (sec: number) => rows[Math.min(rows.length - 1, call + Math.round(sec / H))];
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
      // and is belly first by the flip (`rows` end on the flip's first step, where the nose takes on the sway it was drawn with: the step before it)
      expect(Math.abs(f.rows[f.rows.length - 2].ang - BELLY), JSON.stringify(how)).toBeLessThan(6);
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
      // (the edge it may leave from, as it was: --rocket-home-over leaves from nearer the window's own edge, and has its test below)
      const how = { seed, stay, quick, homeOver: 0 }, f = home(how), land = f.rows.slice(f.call), j = steps(f.rows, f.call, f.rows.length);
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

  it('is an orbit\'s: a call home out of an orbit has the beat, a call anywhere else has none', () => {
    expect(deorbitMs(700, false, true)).toBe(700);
    expect(deorbitMs(700, true, true)).toBeCloseTo(450, 6);
    expect(deorbitMs(700, false, false)).toBe(0);
    expect(deorbitMs(700, true, false)).toBe(0);
    // (asked without saying, it is an orbit's: the drawing's sway comes on over that length whatever the call)
    expect(deorbitMs(700, true)).toBe(deorbitMs(700, true, true));
    const up = home({ at: 4 }), round = home();
    expect(up.round).toBe(false); expect(up.turn).toBe(0);
    expect(round.round).toBe(true); expect(round.turn).toBeCloseTo(0.7, 6);
  });

  it('called home on its way up it keeps the speed it has: it coasts up, slows and falls, with no step in its speed anywhere on the way to the pad', () => {
    // the most one step may change what the ship is seen to do: gravity and the thrusters together, 2900 px/s², so 12.1 px/s a step (48 a frame at 60 Hz)
    const most = coastMost(DEFAULTS.grav, DEFAULTS.rcs) * H;
    expect(most).toBeCloseTo(12.083, 3);
    let flew = 0, saved = 0, worst = 0, cutStep = 0;
    for (const cy of [70, 110, 336, 600]) for (const at of [3, 4, 5, 6, 7, 8]) for (const quick of [false, true]) {
      const how = { cy, at, quick }, f = home(how), cut = home({ ...how, deorbit: 0 }), turned = home({ ...how, asOrbit: true }), land = f.rows.slice(f.call);
      if (f.round || !land.length) continue; // (by then it is going round: that call has the turn; or too low for a belly-first fall: the hop, below)
      // from the last step of the climb to the last before the catch (the touch itself sets it on the seat): no step past that, where the cut stopped it dead
      const way = [...f.rows, ...f.tail.slice(0, -1)], j = steps(way, f.call, way.length);
      expect(j.v, JSON.stringify(how)).toBeLessThanOrEqual(most + 1e-6);
      // (the push comes on from nothing: the first step home goes on as the last of the climb did)
      expect(Math.hypot(f.rows[f.call].vx - f.before.vx, f.rows[f.call].vy - f.before.vy), JSON.stringify(how)).toBeLessThan(1);
      cutStep = Math.max(cutStep, steps(cut.rows, cut.call, cut.call + 1).v);
      worst = Math.max(worst, j.v);
      // climbing, it climbs on a little (a tenth of a second or so of its speed), then falls: later at the flip than a fall begun dead at the call by no
      // more than that coast, and sooner than the orbit's turn brought it, which climbed on through its whole beat
      const up = f.before.y - Math.min(...land.map((q) => q.y));
      if (f.told.vy < -50) {
        expect(up, JSON.stringify(how)).toBeGreaterThan(1);
        expect(up, JSON.stringify(how)).toBeLessThan(-f.told.vy * 0.2);
        expect(f.fell, JSON.stringify(how)).toBeLessThan(turned.fell);
        expect(f.down, JSON.stringify(how)).toBeLessThan(turned.down);
      }
      expect(f.fell - cut.fell, JSON.stringify(how)).toBeLessThan(0.35);
      // (one already on its way down to a low planet lost nothing by the turn, which kept its speed a while longer: it is about a sixth of a second behind that,
      // and from the higher top of the wide way to a planet far down, --rocket-wide-arc, about a quarter)
      expect(f.down, JSON.stringify(how)).toBeLessThan(turned.down + (cy > 500 ? 0.275 : 0.175));
      expect(f.stage, JSON.stringify(how)).toBe('flip');
      saved = Math.max(saved, turned.down - f.down);
      flew++;
    }
    expect(flew).toBeGreaterThan(20);
    expect(worst).toBeGreaterThan(5); // (the limit is used, not idle)
    expect(cutStep).toBeGreaterThan(200); // (what the cut did on the same calls: over 200 px/s in one step)
    expect(saved).toBeGreaterThan(1); // (the best of them: over a second sooner on the pad than with the turn)
    // 4 s into the flight, on a pointer's call: 2.29 s to the flip, where the dead stop took 2.25 s and the turn 3.02 s
    const same = { at: 4, quick: true, fallGather: 0 }; // (these are the times of a fall at one speed)
    const f = home(same), turned = home({ ...same, asOrbit: true }), cut = home({ ...same, deorbit: 0 });
    expect(f.fell).toBeGreaterThan(2.2); expect(f.fell).toBeLessThan(2.4);
    expect(f.fell - cut.fell).toBeLessThan(0.1);
    expect(turned.fell - f.fell).toBeGreaterThan(0.6);
  });

  it('called home 4 s into the flight from a low planet, at the defaults, it is at the flip in 2.05 s and on the pad in 3.5 s, to a tenth of a second', () => {
    // (measured 2.046 and 3.496 s with the planet at 336, 2.054 and 3.504 s at 600; with --rocket-fall-gather 0 it is 2.29 and 3.76 s)
    for (const cy of [336, 600]) {
      const f = home({ cy, at: 4, quick: true });
      expect(Math.abs(f.fell - 2.05), `planet at ${cy}: to the flip`).toBeLessThan(0.1);
      expect(Math.abs(f.down - 3.5), `planet at ${cy}: to the pad`).toBeLessThan(0.1);
    }
  });

  it('where it stops rising the fall is given its speed again, to be at the flip when a fall begun at the call would have been', () => {
    // (the two laws are each other's inverse)
    for (const [dist, secs] of [[300, 2], [400, 5], [700, 3.5]] as const) expect(fallTime(dist, fallSpeed(dist, secs, 1400), 1400)).toBeCloseTo(secs, 9);
    // a short fall is given the slowest speed there is, 60 px/s: 160 px of it take 2.69 s
    expect(fallSpeed(160, 3.5, 1400)).toBe(60);
    expect(fallTime(160, 60, 1400)).toBeCloseTo(2.693, 3);
    // a coast of 0.2 s that carried it 60 px up: the 220 px in the 2.49 s left take 90 px/s
    expect(coastFall(220, 2.494, 60, 441, 1400)).toBeCloseTo(89.65, 1);
    // never slower than it was given; never over a quarter more than that, nor than it went up, whichever is the more
    expect(coastFall(160, 9, 60, 441, 1400)).toBe(60);
    expect(coastFall(220, 0.3, 60, 20, 1400)).toBe(75);
    expect(coastFall(220, 0.3, 60, 120, 1400)).toBe(120);
    // in a flight: the fall after a coast is quicker than the one planned, by no more than that
    const f = home({ at: 4, quick: true }), cut = home({ at: 4, quick: true, deorbit: 0 });
    expect(f.fall).toBeGreaterThan(cut.fall);
    expect(f.fall).toBeLessThanOrEqual(Math.max(-f.told.vy, 1.25 * cut.fall));
  });

  it('called home too low for a belly-first fall it hops: the climb\'s burn goes out, it rises on what speed it has, then drops and lights; it is not kicked down', () => {
    const most = coastMost(DEFAULTS.grav, DEFAULTS.rcs) * H;
    let flew = 0, kick = 0;
    for (const bare of [true, false]) for (const at of [0.5, 1, 1.4, 2]) {
      const how = { at, bare }, f = home(how), kicked = home({ ...how, asOrbit: true });
      if (f.round || f.rows.length > f.call || f.tail.length < 8) continue; // (high enough for the belly-first fall; or still on the pad)
      // against the last step of the climb: no step past what the thrusters and gravity can do, or what its engine was doing already
      const own = steps(f.rows, f.call - 1, f.call).v, way = [f.before, ...f.tail.slice(0, -1)], j = steps(way, 1, way.length);
      expect(j.v, JSON.stringify(how)).toBeLessThanOrEqual(Math.max(most, own) + 1e-6);
      kick = Math.max(kick, steps([kicked.before, ...kicked.tail.slice(0, -1)], 1, 2).v);
      // still rising at the call, it rises a little further; and it is down within half a second of the kicked one
      if (f.told.vy < -30) expect(f.before.y - Math.min(...f.tail.map((q) => q.y)), JSON.stringify(how)).toBeGreaterThan(0.3);
      expect(f.down - kicked.down, JSON.stringify(how)).toBeLessThan(0.5);
      expect(f.down, JSON.stringify(how)).toBeLessThan(3);
      flew++;
    }
    expect(flew).toBeGreaterThanOrEqual(4);
    expect(kick).toBeGreaterThan(100); // (the kick, on the same calls: over 100 px/s in one step)
  });

  it('called home on its way up the nose still comes round unhurried, where the cut spun it: never over the turn\'s rate, its rate never stepped, and nothing goes fast', () => {
    let flew = 0, spun = 0;
    for (const cy of [70, 110, 336, 600]) for (const at of [3, 4, 5, 6, 7, 8]) for (const quick of [false, true]) {
      const how = { cy, at, quick }, f = home(how), land = f.rows.slice(f.call);
      if (f.round || !land.length) continue;
      const j = steps(f.rows, f.call, f.rows.length), last = f.rows[f.call - 1];
      expect(topRate(f), JSON.stringify(how)).toBeLessThanOrEqual(Math.max(DEORBIT.turn, Math.abs(last.rate)) + 1e-6);
      expect(j.rate, JSON.stringify(how)).toBeLessThan(30); // (the chase can hand it over spinning: that is braked, not stepped)
      // belly first by the flip wherever the fall is long enough for a turn at that rate (from low down it leans over as far as it gets, and is righted)
      if (f.fell > 1.2) expect(Math.abs(f.rows[f.rows.length - 2].ang - BELLY), JSON.stringify(how)).toBeLessThan(6);
      // nothing zips: from the call to the pad it is never seen faster than a ship may go, nor faster than it was going at the call or a quarter over the cut's fall
      const cut = home({ ...how, deorbit: 0 }), fast = (g: typeof f) => Math.max(g.top, ...g.rows.slice(g.call).map((q) => Math.hypot(q.vx, q.vy)));
      expect(fast(f), JSON.stringify(how)).toBeLessThanOrEqual(f.cap);
      expect(fast(f), JSON.stringify(how)).toBeLessThanOrEqual(Math.max(Math.hypot(last.vx, last.vy) + 1, 1.25 * fast(cut)));
      expect(Math.max(...land.map((q) => q.x)), JSON.stringify(how)).toBeLessThanOrEqual(f.cw - 24);
      spun = Math.max(spun, topRate(cut));
      flew++;
    }
    expect(flew).toBeGreaterThan(20);
    expect(spun).toBeGreaterThan(300); // (what the cut did to the nose on the same calls)
  });

  it('a call out of an orbit is not touched by that: the same turn, to the step', () => {
    // the whole way down of the common calls, against numbers taken before a call on the way up was told apart (s from the call to the flip and to the pad),
    // with the landing burn as even as it was then
    const was = [[{}, 3.821, 7.462], [{ quick: true }, 3.683, 7.329]] as const;
    for (const [how, flip, pad] of was) {
      const f = home({ ...how, burnEven: 0.7, handover: 0, callTurn: 0, seenCap: 0, fallGather: 0, flipTurn: 0 });
      expect(f.round).toBe(true);
      expect(f.fell, JSON.stringify(how)).toBeCloseTo(flip, 3);
      expect(f.down, JSON.stringify(how)).toBeCloseTo(pad, 3);
    }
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

/**
 * Calls home from low down: the planet low in the demo's window (radius 55; the demo draws it 70 to 78 that far down, which the second of these tests takes), the
 * ship left in orbit 20 to 50 s, then called. The ship is 140 to 330 px over the catch at most of these.
 */
const LOW = [600, 630, 660].flatMap((cy) => [20, 24, 28, 32, 40, 50].flatMap((stay) => [false, true].map((quick) => ({ cy, stay, quick, r: 55 }))));
/** The arch off and the landing burn as even as it was: the way home before either. */
const BEFORE = { lowArch: 0, burnEven: 0.7, archWay: 0, homeOver: 0, handover: 0, callTurn: 0, seenCap: 0, leanMost: 0, fallGather: 0, flipTurn: 0, wideArc: 0 };
/** On the way home, once the first 0.6 s are over: the most it goes sideways, px/s, and the hardest it is pushed that way before the flip, px/s². */
const across = (f: ReturnType<typeof home>) => {
  const way = [...f.rows.slice(f.call), ...f.tail.slice(0, -1)], flop = f.rows.length - f.call;
  let side = 0, push = 0;
  for (let k = Math.round(0.6 / H); k < way.length; k++) {
    side = Math.max(side, Math.abs(way[k].vx));
    if (k < flop) push = Math.max(push, Math.abs(way[k].vx - way[k - 1].vx) / H);
  }
  return { side, push };
};
/** How long after the landing burn lights the ship still goes at 95 % or more of the speed it lit at, s. */
const bites = (f: ReturnType<typeof home>) => {
  const lit = f.tail.findIndex((q) => q.thrust > 0);
  let k = lit;
  while (f.tail[k].vy >= 0.95 * f.tail[lit].vy) k++;
  return (k - lit) * H;
};
const path = (f: ReturnType<typeof home>) => [...f.rows, ...f.tail].map((q) => [q.x, q.y, q.vx, q.vy, q.ang, q.thrust]);

describe('the way home from low down is one arch', () => {
  it('goes across unhurried where it used to dart, comes to the flip over the pad, and is at most 0.8 s longer on the way', () => {
    expect(DEFAULTS.lowArch).toBe(140); expect(DEFAULTS.burnEven).toBe(1);
    let dart = 0;
    for (const how of LOW) {
      // (the arch itself: --rocket-arch-way, which takes it over the top faster and so wider, has its own block below)
      const f = home({ ...how, archWay: 0 }), was = home({ ...how, ...BEFORE }), a = across(f), j = steps(f.rows, f.call, f.rows.length), at = f.rows[f.rows.length - 1];
      expect(f.stage, JSON.stringify(how)).toBe('flip');
      expect(a.side, JSON.stringify(how)).toBeLessThanOrEqual(50);
      expect(a.push, JSON.stringify(how)).toBeLessThan(120);
      expect(j.v, JSON.stringify(how)).toBeLessThan(SMOOTH);
      expect(j.rate, JSON.stringify(how)).toBeLessThan(TURN_ON);
      expect(Math.max(...f.rows.slice(f.call).map((q) => q.x)), JSON.stringify(how)).toBeLessThanOrEqual(f.cw - 24 + 1e-6);
      expect(Math.abs(at.x - (f.cw - 40)), JSON.stringify(how)).toBeLessThan(1);
      expect(f.down - was.down, JSON.stringify(how)).toBeLessThanOrEqual(0.8);
      dart = Math.max(dart, across(was).side);
    }
    expect(dart).toBeGreaterThan(100); // (what the share of the height fallen did to the same calls)
  });

  it('holds for a call made at once, and with the planet as large as the demo draws it that low: over the pad at the flip, inside the window, never much longer', () => {
    for (const [cy, r] of [[580, 70], [600, 72], [630, 75], [660, 78]]) for (const stay of [1, 5, 11, 14, 24, 40]) for (const quick of [false, true]) {
      const how = { cy, r, stay, quick }, f = home(how), was = home({ ...how, ...BEFORE }), at = f.rows[f.rows.length - 1];
      expect(f.stage, JSON.stringify(how)).toBe('flip');
      expect(Math.abs(at.x - (f.cw - 40)), JSON.stringify(how)).toBeLessThan(1);
      expect(Math.max(...f.rows.slice(f.call).map((q) => q.x)), JSON.stringify(how)).toBeLessThanOrEqual(f.cw - 24 + 0.5);
      expect(f.down - was.down, JSON.stringify(how)).toBeLessThanOrEqual(0.8);
      expect(steps(f.rows, f.call, f.rows.length).v, JSON.stringify(how)).toBeLessThan(SMOOTH);
    }
  });

  it('brakes within half a second of the light, on every landing from 255 to 660 px down the window', () => {
    let low = 0, high = 0, held = 0;
    for (const how of [...LOW, ...[20, 24, 28, 32, 40, 50].map((stay) => ({ cy: 364, stay, quick: false, r: 55 }))]) {
      const f = home(how);
      if (f.before.y < 255 || f.before.y > 660) continue;
      expect(bites(f), JSON.stringify(how)).toBeLessThan(0.5);
      held = Math.max(held, bites(home({ ...how, burnEven: 0.7 })));
      if (f.before.y > 450) low++; else high++;
    }
    expect(low).toBeGreaterThan(20); expect(high).toBeGreaterThan(3);
    expect(held).toBeGreaterThan(0.6); // (what 0.7 held on to)
  });

  it('is a low call\'s only: with 380 px of room or more, and with no turn out of orbit, the way home is the same to the step', () => {
    for (const how of [{}, { cy: 150 }, { cy: 364, stay: 20, r: 55 }]) {
      const f = home(how);
      expect(f.room, JSON.stringify(how)).toBeGreaterThan(380);
      expect(path(f), JSON.stringify(how)).toEqual(path(home({ ...how, lowArch: 0 })));
    }
    const cut = { cy: 630, stay: 24, r: 55, deorbit: 0 };
    expect(path(home(cut))).toEqual(path(home({ ...cut, lowArch: 0 })));
  });

  it('comes in over the 80 px under that, with no step in what the ship is seen to do', () => {
    for (const how of [{ cy: 364, stay: 32, r: 55 }, { cy: 364, stay: 24, r: 55 }]) {
      const f = home(how);
      expect(f.room, JSON.stringify(how)).toBeGreaterThan(300); expect(f.room, JSON.stringify(how)).toBeLessThan(380);
      expect(path(f), JSON.stringify(how)).not.toEqual(path(home({ ...how, lowArch: 0 })));
      expect(steps(f.rows, f.call, f.rows.length).v, JSON.stringify(how)).toBeLessThan(SMOOTH);
    }
  });

  it('tuned to 0, with the burn at 0.7, is the landing there was, to the step', () => {
    // from numbers taken before there was an arch, on the way up of that time (`overTop` 0: it decides where in the orbit the call finds the ship): steps flown, s from the call to the flip and to the pad, and the sum of place, speed, heading and thrust
    // (the sums are of the ship as it is now that the turn upright takes the nose on from where the fall's sway had it drawn: the counts and the times did not move)
    const was = [[{ cy: 630, stay: 14 }, 6665, 2.5666667, 4.0541667, 15160582.221917], [{ cy: 660, stay: 50, quick: true }, 15081, 2.2375, 3.725, 33108200.260409], [{ cy: 600, stay: 28 }, 9572, 3.1125, 5.0708333, 21293052.683158]] as const;
    for (const [how, n, flip, pad, sum] of was) {
      const f = home({ ...how, ...BEFORE, r: 55, overTop: 0 });
      expect(path(f).length, JSON.stringify(how)).toBe(n);
      expect(f.fell, JSON.stringify(how)).toBeCloseTo(flip, 6);
      expect(f.down, JSON.stringify(how)).toBeCloseTo(pad, 6);
      expect(path(f).reduce((a, q) => a + q.reduce((b, v) => b + v, 0), 0), JSON.stringify(how)).toBeCloseTo(sum, 3);
    }
  });

  it('knows how long its way down takes: the pull to the fall\'s speed, and that speed from there', () => {
    expect(archTime(100, 0, 140, 60)).toBeCloseTo(60 / 140 + (100 - 3600 / 280) / 60, 9);
    expect(archTime(100, -84, 140, 60)).toBeCloseTo(144 / 140 + (100 + (84 * 84 - 3600) / 280) / 60, 9); // up first, then down past where it was
    expect(archTime(100, 90, 140, 60)).toBeCloseTo(30 / 140 + (100 - 4500 / 280) / 60, 9); // coming down too fast, it eases to it
    expect(archTime(5, 0, 140, 60)).toBeCloseTo(Math.sqrt(10 / 140), 9); // too short to get there
  });
});

/** The slowest the ship is seen to move from the call to the flip, px/s. */
const slowest = (f: ReturnType<typeof home>) => Math.min(...f.rows.slice(f.call).map((q) => Math.hypot(q.vx, q.vy)));

describe('over the top of the low arch with way on (--rocket-arch-way)', () => {
  /** Rising calls from round the orbit: the planet, and the s in orbit before the call. */
  const RISING = [[580, 78, 3], [600, 72, 3], [600, 72, 32], [615, 55, 50], [630, 75, 3], [630, 75, 32], [660, 78, 32], [660, 78, 24]].map(([cy, r, stay]) => ({ cy, r, stay }));

  // (calls made climbing, slowly either way across: one going fast for the pad, or fast from it, is left as it was, and may still be slow at the top)
  it('keeps these eight rising calls at 60 px/s or more from the call to the flip; down, over the pad and braked as before', () => {
    expect(DEFAULTS.archWay).toBe(61);
    let was = Number.POSITIVE_INFINITY;
    for (const how of RISING) {
      const f = home(how), off = home({ ...how, archWay: 0 }), at = f.rows[f.rows.length - 1], j = steps(f.rows, f.call, f.rows.length);
      expect(f.stage, JSON.stringify(how)).toBe('flip');
      expect(slowest(f), JSON.stringify(how)).toBeGreaterThanOrEqual(59);
      expect(j.v, JSON.stringify(how)).toBeLessThan(SMOOTH);
      expect(j.rate, JSON.stringify(how)).toBeLessThan(TURN_ON);
      // across no faster than the arch already went at this size, once the top is past
      expect(across(f).side, JSON.stringify(how)).toBeLessThanOrEqual(62);
      expect(Math.max(...f.rows.slice(f.call).map((q) => q.x)), JSON.stringify(how)).toBeLessThanOrEqual(f.cw - 24 + 0.5);
      expect(Math.abs(at.x - (f.cw - 40)), JSON.stringify(how)).toBeLessThan(1);
      // only the way across differs: the way down, and so the burn, takes what it took
      expect(f.down, JSON.stringify(how)).toBeCloseTo(off.down, 6);
      expect(bites(f), JSON.stringify(how)).toBeLessThan(0.5);
      was = Math.min(was, slowest(off));
    }
    expect(was).toBeLessThan(20); // (without it the ship all but stopped there)
  });

  it('leaves a call made going fast for the pad as it was, and pushes nothing where the pad is straight under the ship', () => {
    for (const how of [{ cy: 580, r: 78, stay: 1 }, { cy: 660, r: 78, stay: 20 }]) {
      const f = home(how);
      expect(path(f), JSON.stringify(how)).toEqual(path(home({ ...how, archWay: 0 })));
    }
  });
});

describe('called home from the far side at the page\'s end (--rocket-home-over)', () => {
  /** The planet of the page's end of the demo, big and low and hard against the window's right edge, and a call `stay` s into the orbit of it. */
  const ask = (stay: number, homeOver: number) => home({ cy: 660, r: 78, cx: 1440 + 1 + 78 / 5, stay, homeOver });

  it('leaves from the edge at once, in sight, where it went round out of sight first, and comes down on the pad', () => {
    let left = 0, off = 0;
    for (let stay = 1; stay <= 60; stay += 0.25) {
      const f = ask(stay, 1), at = `called ${stay} s into the orbit`;
      // (it left from there: at the edge, still going out, at once)
      if (!(f.before.x > f.cw - 40 && f.before.x <= f.cw && f.before.vx > 0 && f.waited < 0.01)) { vi.restoreAllMocks(); continue; }
      const land = [...f.rows.slice(f.call), ...f.tail], end = land[land.length - 1];
      const was = ask(stay, 0);
      if (was.waited < 0.5) { vi.restoreAllMocks(); continue; } // (it could leave from there as it was)
      left++; off = Math.max(off, was.waited);
      expect(Math.max(...land.map((q) => q.x)), `${at}: never wholly out of sight`).toBeLessThan(f.cw + 13.6);
      expect(steps(f.rows, f.call, f.rows.length).v, `${at}: no step`).toBeLessThan(SMOOTH);
      expect(topRate(f), `${at}: nose`).toBeLessThanOrEqual(DEORBIT.turn + 1e-6);
      expect(f.stage, at).toBe('flip');
      expect(Math.abs(end.x - f.pad.x), `${at}: over the pad`).toBeLessThan(1);
      expect(end.vy, `${at}: from above`).toBeGreaterThanOrEqual(0);
      expect(f.down, `${at}: sooner down`).toBeLessThan(was.waited + was.down);
      vi.restoreAllMocks();
    }
    expect(left).toBeGreaterThan(3);
    // (as it was: it went round first, for seconds)
    expect(off).toBeGreaterThan(2);
  });

  it('says so only at the edge, going out, on the far side above the planet', () => {
    const o = { cy: 660, cx: 1456, z: -0.5, th: 0, far: 1, inc: 0, ax: 0, hx: 1400, hy: 833 } as unknown as Parameters<typeof orbitLeavesOver>[0];
    expect(orbitLeavesOver(o, 1420, 520, -10, 78, 1440)).toBe(false); // going in
    expect(orbitLeavesOver(o, 1390, 520, 60, 78, 1440)).toBe(false); // not yet at the edge
    expect(orbitLeavesOver(o, 1450, 520, 60, 78, 1440)).toBe(false); // already past it
    expect(orbitLeavesOver(o, 1420, 640, 60, 78, 1440)).toBe(false); // beside the planet, not over it
    expect(orbitLeavesOver({ ...o, hy: 560 }, 1420, 520, 60, 78, 1440)).toBe(false); // no room under it
  });
});
