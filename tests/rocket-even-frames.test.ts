import { describe, expect, it } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { clamp, wrap } from '../src/core/math';
import { STEP, createPhysics } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { leadNone, leadTo, newLead } from '../src/flight/draw';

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
