import { describe, expect, it } from 'vitest';
import { arcPlanet } from '../src/core/arc';
import { createGeometry } from '../src/core/geometry';
import { clamp, wrap } from '../src/core/math';
import { STEP, createPhysics, cruiseFrom } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { arcLead, leadNone, leadTo, newArcLead, newLead } from '../src/flight/draw';

/**
 * One frame every 1/60 s; its clock is read `late` ms after the frame's own time, a different wait each frame (0.3 to 3 ms), as on a busy page. The frames' own
 * times fall `PHASE` ms after a step is due, so those waits come to either side of the next one: a frame owes three steps, four or five.
 */
const FRAME = 1000 / 60, PHASE = 2.5;
const lateAt = (k: number) => { const s = Math.sin(k * 12.9898) * 43758.5453; return 0.3 + 2.7 * (s - Math.floor(s)); };

/**
 * The belly-first fall home from 700 px above the arms, set up as the flight's own beginLand does and run as the flight's own frame does: the clock is read,
 * the whole steps it owes are taken, and the ship is drawn. Each row is one frame of the steady part of the fall: the steps it took, how far the ship moved
 * since the frame before as its steps have it and as it is drawn, and how far a ship at that speed goes in a frame.
 */
function fall(smooth: boolean) {
  const ship = createShip(), world = createWorld(900, 1440, 4000), time = { clock: 10000 };
  world.dims.pad = { x: 1408, y: 790, g: 20, ok: true };
  const sky = { on: false, left: 1440, y: 100, moonN: 0, stow: { busy: false, req: false } } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => false });
  const seq = { s: { tower: 'open', booster: true, stacked: false }, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  const landY = geo.landY();
  Object.assign(ship, { phase: 'land', x: 1320, y: landY - 700, vx: 0, vy: 80, ang: -20, angV: 0, Tact: 0, stage: 'flop' });
  ship.arc.s = 1; ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = 100; ship.landT = time.clock; ship.yFlip = landY - world.tune.flipH;
  const a = 0.8 * world.tune.grav, T = world.tune.fallT;
  ship.vTerm = clamp(a * (T - Math.sqrt(Math.max(0, T * T - (2 * (ship.yFlip - ship.y)) / a))), 60, 2600);
  const L = newLead(), rows: { n: number; stepped: number; drawn: number; due: number }[] = [];
  let read = time.clock, wasY = ship.y, wasDrawn = ship.y, stepped = 0;
  for (let k = 1; k < 400 && (ship.stage as string) === 'flop'; k++) {
    const late = lateAt(k);
    time.clock = 10000 + PHASE + k * FRAME + late;
    ship.acc += (time.clock - read) / 1000; read = time.clock;
    let n = 0, x0 = ship.x, y0 = ship.y, a0 = ship.ang;
    while (ship.acc >= STEP && n < 16) { x0 = ship.x; y0 = ship.y; a0 = ship.ang; phys.stepLand(STEP); ship.acc -= STEP; n++; stepped++; }
    if (smooth) leadTo(L, n, ship.x - x0, ship.y - y0, wrap(ship.ang - a0), ship.acc, late / 1000); else leadNone(L);
    const drawn = ship.y + L.y;
    if (k > 90 && (ship.stage as string) === 'flop') rows.push({ n, stepped: ship.y - wasY, drawn: drawn - wasDrawn, due: (ship.vy * FRAME) / 1000 });
    wasY = ship.y; wasDrawn = drawn;
  }
  return { rows, stepped, y: ship.y, vy: ship.vy, ang: ship.ang, fell: ship.vTerm };
}

describe('even frames: the ship is drawn between its physics steps', () => {
  it('a steady fall moves the same in every frame, whether the frame took three steps, four or five', () => {
    const { rows, fell } = fall(true);
    expect(rows.length).toBeGreaterThan(150);
    expect(new Set(rows.map((r) => r.n))).toEqual(new Set([3, 4, 5]));
    // As its steps have it, frames differ by a quarter; as it is drawn, by under a hundredth.
    expect(rows.filter((r) => Math.abs(r.stepped / r.due - 1) > 0.2).length).toBeGreaterThan(rows.length / 5);
    for (const r of rows) expect(Math.abs(r.drawn / r.due - 1)).toBeLessThan(0.01);
    expect(rows[0].due).toBeGreaterThan((0.9 * fell * FRAME) / 1000); // (the fall is at its steady speed there)
  });

  it('the drawing changes nothing the physics steps on: the same steps, to the same place, with it and without', () => {
    const on = fall(true), off = fall(false);
    expect([on.stepped, on.y, on.vy, on.ang]).toEqual([off.stepped, off.y, off.vy, off.ang]);
    for (const r of off.rows) expect(r.drawn).toBe(r.stepped);
  });

  it('a frame with no step goes further along the last movement, and a late frame is drawn back along it', () => {
    const L = newLead();
    leadTo(L, 1, 0, 0.25, 0.5, 0.25 * STEP, 0);
    expect([L.f, L.y, L.a]).toEqual([0.25, 0.0625, 0.125]);
    leadTo(L, 0, 9, 9, 9, 0.75 * STEP, 0); // (no step: what is passed as its movement is not read)
    expect([L.f, L.x, L.y]).toEqual([0.75, 0, 0.1875]);
    leadTo(L, 4, 0, 0.25, 0, 0.5 * STEP, 2 * STEP); // (the clock was read two steps after the frame's time)
    expect(L.f).toBeCloseTo(-1.5, 9);
    expect(L.y).toBeCloseTo(-0.375, 9);
  });

  it('is never drawn at an earlier moment than the frame before, and never on from a jump', () => {
    const L = newLead();
    leadTo(L, 4, 0, 0.25, 0, 0.9 * STEP, 0);
    // One step later the clock is read very late: the frame's own time would be before the last drawing's.
    leadTo(L, 1, 0, 0.25, 0, 0.9 * STEP, 0.05);
    expect(L.f).toBeCloseTo(-0.1, 9);
    // Put somewhere else in one step (40 px, a quarter turn): the ship is drawn at that step.
    leadTo(L, 3, 40, 0.25, 90, 0.5 * STEP, 0);
    expect([L.x, L.y, L.a]).toEqual([0, 0, 0]);
    leadTo(L, 3, 0.2, 0.25, 1, 0.5 * STEP, 0);
    leadNone(L);
    expect(L).toEqual(newLead());
  });

  it('--rocket-smooth is a switch, on as shipped', () => {
    const world = { tune: { ...DEFAULTS } } as Tuned;
    readTune((_n, d) => d, world);
    expect(world.tune.smooth).toBe(1);
    readTune((n, d) => (n === '--rocket-smooth' ? 0 : d), world);
    expect(world.tune.smooth).toBe(0);
  });
});

/**
 * The arc on the planet's way in, run as the flight's frame does it: the way's own clock goes on a step at a time, the arc is read from where the clock stood
 * before the step (core/physics `stepChase`), and the frame hands on what `arcLead` says. `way`: seconds the way takes from the parting. Each row is one frame
 * with the way not over: the arc as stepped, as handed on, and what a frame should add to it there.
 */
function wayIn(on: boolean, way = 3, from = 0.42) {
  const A = newArcLead(0), rows: { n: number; stepped: number; handed: number; due: number; over: boolean }[] = [];
  let acc = 0, read = 0, q = 0, s = from, steps = 0;
  for (let k = 1; k < 1000 && s < 1; k++) {
    const late = lateAt(k), clock = PHASE + k * FRAME + late;
    acc += (clock - read) / 1000; read = clock;
    let n = 0;
    while (acc >= STEP && n < 16) {
      if ((1 - q) * way > 0.12) { s = Math.min(0.9999, cruiseFrom(q, from)); q += STEP / way; } else s = 1;
      acc -= STEP; n++; steps++;
    }
    const handed = arcLead(A, on, k === 1, s, n, acc, late / 1000);
    rows.push({ n, stepped: s, handed, due: cruiseFrom(q + FRAME / 1000 / way, from) - cruiseFrom(q, from), over: s >= 1 });
  }
  return { rows, steps };
}
/** How far each frame moved against what is due there, over the frames with the planet in sight and the way far from its end. */
const moves = (rows: ReturnType<typeof wayIn>['rows'], of: 'stepped' | 'handed') =>
  rows.flatMap((r, i) => (i > 0 && arcPlanet(rows[i - 1].stepped) > 0 && r.stepped < 0.97 ? [(r[of] - rows[i - 1][of]) / r.due] : []));

describe('even frames: the planet\'s way in is read between the flight\'s steps', () => {
  it('comes on the same in every frame, whether the frame took three steps, four or five', () => {
    const { rows } = wayIn(true), as = moves(rows, 'stepped'), lead = moves(rows, 'handed');
    expect(lead.length).toBeGreaterThan(60);
    expect(new Set(rows.map((r) => r.n))).toEqual(new Set([3, 4, 5]));
    expect(as.filter((m) => Math.abs(m - 1) > 0.15).length).toBeGreaterThan(as.length / 5);
    expect(lead.filter((m) => Math.abs(m - 1) > 0.15)).toEqual([]);
  });

  it('never goes back, never says the way is over before the arc is, and changes nothing the flight steps on', () => {
    const on = wayIn(true), off = wayIn(false);
    expect(on.steps).toBe(off.steps);
    expect(on.rows.map((r) => r.stepped)).toEqual(off.rows.map((r) => r.stepped));
    on.rows.forEach((r, i) => {
      if (i) expect(r.handed).toBeGreaterThanOrEqual(on.rows[i - 1].handed);
      expect(r.handed < 1).toBe(!r.over);
    });
    expect(on.rows.at(-1)!.handed).toBe(1);
    for (const r of off.rows) expect(r.handed).toBe(r.stepped);
  });

  it('is the arc as it stands where a step put it there, on a new stretch of flight, and when the arc is set back for another', () => {
    const A = newArcLead(0.3);
    expect(arcLead(A, true, true, 0.3, 4, 0.5 * STEP, 0)).toBe(0.3);
    expect(arcLead(A, true, false, 0.308, 4, 0.5 * STEP, 0)).toBeCloseTo(0.309, 9);
    expect(arcLead(A, true, false, 0.42, 4, 0.5 * STEP, 0)).toBe(0.42); // (the parting set it: no step went that far)
    expect(arcLead(A, true, false, 0, 4, 0.5 * STEP, 0)).toBe(0); // (another flight)
    expect(arcLead(A, true, true, 1, 4, 0.5 * STEP, 0)).toBe(1);
  });

  it('--target-even is a switch, on as shipped, and apart from the ship\'s', () => {
    const world = { tune: { ...DEFAULTS } } as Tuned;
    readTune((n, d) => (n === '--rocket-smooth' ? 0 : d), world);
    expect(world.tune.targetEven).toBe(1);
    readTune((n, d) => (n === '--target-even' ? 0 : d), world);
    expect([world.tune.targetEven, world.tune.smooth]).toEqual([0, 1]);
  });
});
