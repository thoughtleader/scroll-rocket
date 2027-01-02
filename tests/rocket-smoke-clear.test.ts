import { describe, expect, it } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { clamp } from '../src/core/math';
import { flipRoom } from '../src/core/orbit';
import { createPhysics } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { BURN_PUFF, bankEnd, bankLeft, bankRoom, bankThrow, burnPuffVx, burnPuffVy, columnDrift, columnSize, columnTall, columnTop, smokeThin } from '../src/flight/atmos';
import { SMOKE, burnSoft } from '../src/flight/particles';

/** Smoke that leaves the picture clear: the landing burn's puffs leave with the ship, and what the launch leaves hanging thins once the stack has gone. */

/** The landing burn of a flight home from `up` px above the arms, stepped as the flight steps it: the fall's speed, the height left and the thrust. */
function burn(up: number) {
  const ship = createShip(), world = createWorld(900, 1440, 4000), time = { clock: 10000 };
  world.dims.pad = { x: 1408, y: 790, g: 20, ok: true };
  const sky = { on: false, left: 1440, y: 100, moonN: 0, stow: { busy: false, req: false } } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => false });
  const pad = { tower: 'open', booster: true, stacked: false };
  const seq = { s: pad, send: (e: { type: string }) => { if (e.type === 'armsReach') pad.tower = 'closing'; return true; } } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  const landY = geo.landY();
  Object.assign(ship, { phase: 'land', x: 1320, y: landY - up, vx: 0, vy: 0, ang: -20, angV: 0 });
  ship.arc.s = 1; ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = 100; ship.landT = time.clock;
  ship.yFlip = landY - world.tune.flipH;
  if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY - flipRoom(landY - ship.y));
  ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
  const dist = Math.max(60, ship.yFlip - ship.y), a = 0.8 * world.tune.grav, T = Math.max(0.5, world.tune.fallT);
  ship.vTerm = clamp(a * (T - Math.sqrt(Math.max(0, T * T - (2 * dist) / a))), 60, 2600);
  ship.vy = Math.max(ship.vy, 80);
  const rows: { s: number; v: number; above: number; thrust: number }[] = [], stage = () => ship.stage as string;
  for (let sec = 0; stage() !== 'bounce' && sec < 20;) {
    time.clock += 1000 / 240; sec += 1 / 240; phys.stepLand(1 / 240);
    if (stage() === 'flip') rows.push({ s: sec, v: ship.vy, above: landY - ship.y, thrust: ship.Tact });
  }
  return rows;
}

/*
 * The picture's own numbers at a 1440 × 900 window, from the ship's centre at rest: its bells 7 px under the centre, a puff born 13 px under it, and the
 * button's top edge 33 px under it.
 */
const BELLS = 7, BORN = 13, BUTTON = 33, LIFE = BURN_PUFF.life / 1000;
/** Every puff of a burn, over all of its life: how far its top gets above the bells, and its lower edge past the button's top, px. */
function reach(up: number, k: number, wide = 1) {
  const rows = burn(up), lit = rows.findIndex((r) => r.thrust > 0), at = (s: number) => rows.find((r) => r.s >= s) ?? { v: 0, above: 0 };
  let over = -Infinity, button = -Infinity;
  for (let t0 = rows[lit].s; t0 <= rows[rows.length - 1].s; t0 += 1 / 26) {
    const from = at(t0), q = BORN - from.above;
    for (const u of [0, 0.25, 0.5, 0.75, 0.999]) {
      const vy = burnPuffVy(u, from.v, BUTTON - 1 - q - 3.5 * BURN_PUFF.s1 * wide, 1, k);
      for (let age = 0; age <= LIFE; age += 1 / 60) {
        const y = q + vy * age, r = 3.5 * wide * (BURN_PUFF.s0 + (BURN_PUFF.s1 - BURN_PUFF.s0) * (age / LIFE));
        over = Math.max(over, BELLS - at(t0 + age).above - (y - r));
        button = Math.max(button, y + r - BUTTON);
      }
    }
  }
  return { over, button };
}

describe('the smoke of the landing burn', () => {
  it('is on unless a host says otherwise, from 0 to 1', () => {
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect([world.tune.burnSmoke, world.tune.smokeThin]).toEqual([DEFAULTS.burnSmoke, DEFAULTS.smokeThin]);
    expect([DEFAULTS.burnSmoke, DEFAULTS.smokeThin]).toEqual([1, 1]);
    readTune((name, d) => (name === '--rocket-burn-smoke' || name === '--rocket-smoke-thin' ? 7 : d), world);
    expect([world.tune.burnSmoke, world.tune.smokeThin]).toEqual([1, 1.5]);
    readTune((name, d) => (name === '--rocket-burn-smoke' || name === '--rocket-smoke-thin' ? -3 : d), world);
    expect([world.tune.burnSmoke, world.tune.smokeThin]).toEqual([0, 0]);
  });

  it('at 0 leaves at the speed it did, whatever the ship and the button', () => {
    for (const u of [0, 0.2, 0.5, 0.999]) {
      expect(burnPuffVy(u, 103, 12, 1.3, 0)).toBe(30 + u * 40);
      expect(burnPuffVx(u, 0.8, 0)).toBe((u - 0.5) * 60);
    }
  });

  it('takes the ship’s fall on top of its own, less than that only to end short of the button', () => {
    expect(burnPuffVy(0.5, 100, 500, 1, 1)).toBe(150);
    // (a ship that still rises under its engine gives it nothing)
    expect(burnPuffVy(0.5, -40, 500, 1, 1)).toBe(50);
    // 75 px of room for a puff's 0.75 s: the fastest of them uses nearly all of it, the slowest stops short, so they do not end in one line
    expect(burnPuffVy(1, 40, 75, 1, 1)).toBeCloseTo(100, 9);
    expect(burnPuffVy(0, 40, 75, 1, 1)).toBeCloseTo(65, 9);
    // (not short of the ship's own speed, which would have the ship run it down)
    expect(burnPuffVy(0, 80, 75, 1, 1)).toBeCloseTo(80, 9);
    // (on the button already: it stays where it left the bells)
    expect(burnPuffVy(0.5, 12, -9, 1, 1)).toBe(0);
    // the pool multiplies a speed by the ship's depth: the fall it takes and the room are both the window's
    expect(burnPuffVy(0.5, 100, 500, 1.25, 1) * 1.25).toBeCloseTo(100 + 50 * 1.25, 9);
    // half the strength is half the way there
    expect(burnPuffVy(0.5, 100, 500, 1, 0.5)).toBe(100);
  });

  it('is pushed off the axis on the side it already leans to, harder as the burn goes on', () => {
    for (const u of [0, 0.2, 0.8, 0.999]) {
      const side = Math.sign(u - 0.5), start = burnPuffVx(u, 0, 1), end = burnPuffVx(u, 1, 1);
      expect(start).toBe(burnPuffVx(u, 0, 0));
      expect(side * (end - start)).toBeGreaterThanOrEqual(12.5);
      expect(side * (end - start)).toBeLessThanOrEqual(87.5);
      expect(side * burnPuffVx(u, 0.5, 1)).toBeGreaterThan(side * start);
    }
    // (no two alike by much: one chance near another's gives a push of its own)
    expect(burnPuffVx(0.80, 1, 1) - burnPuffVx(0.80, 0, 1)).not.toBeCloseTo(burnPuffVx(0.9, 1, 1) - burnPuffVx(0.9, 0, 1), 0);
  });

  it.each([700, 560, 330, 180, 60])('is never over the hull above the bells nor on the button, from %i px up', (up) => {
    const now = reach(up, 1), was = reach(up, 0);
    expect(now.over).toBeLessThanOrEqual(0);
    expect(now.button).toBeLessThanOrEqual(0);
    // as they were, the ship fell through them
    expect(was.over).toBeGreaterThan(15);
  });

  it('is the flat round it was at --rocket-burn-soft 0, and a fade to clear 1.7 times as wide at 1', () => {
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect(world.tune.burnSoft).toBe(1);
    expect(burnSoft(0)).toMatchObject({ wide: 1, look: SMOKE });
    expect(burnSoft(1)).toMatchObject({ wide: 1.7, look: `radial-gradient(circle closest-side, ${SMOKE} 0%, transparent)` });
  });

  it.each([700, 560, 330, 180, 60])('as soft vapour still ends above the button, from %i px up', (up) => {
    expect(reach(up, 1, burnSoft(1).wide).button).toBeLessThanOrEqual(0);
  });
});

describe('the launch smoke left hanging', () => {
  it('is all there until the stack has gone', () => {
    for (const thin of [0, 0.5, 1, 1.5]) expect(smokeThin(0, thin)).toBe(1);
  });

  it('then thins over a second and a half, eased, and holds', () => {
    let last = 1;
    for (let gone = 0.1; gone <= 1.5; gone += 0.1) { const left = smokeThin(gone, 1); expect(left).toBeLessThan(last); last = left; }
    expect(smokeThin(0.05, 1)).toBeGreaterThan(0.99);
    expect(smokeThin(1.5, 1)).toBeCloseTo(0.35, 9);
    expect(smokeThin(30, 1)).toBeCloseTo(0.35, 9);
    expect(smokeThin(1.5, 0.5)).toBeCloseTo(0.675, 9);
    expect(smokeThin(1.5, 1.5)).toBeCloseTo(0.025, 9);
  });

  it('is left as it was at a strength of 0', () => {
    for (const gone of [0, 0.5, 1.5, 30]) expect(smokeThin(gone, 0)).toBe(1);
  });
});

describe('the launch smoke as a bank of lumps and one column', () => {
  it('is on unless a host says otherwise, from 0 to 1', () => {
    const world = {} as Tuned;
    const read = (v?: number) => { readTune((name, d) => (v !== undefined && (name === '--rocket-smoke-heads' || name === '--rocket-smoke-column') ? v : d), world); return [world.tune.smokeHeads, world.tune.smokeColumn]; };
    expect(read()).toEqual([1, 1]);
    expect(read(7)).toEqual([1, 1]);
    expect(read(-3)).toEqual([0, 0]);
  });

  it('at 0 is thrown, sized and thinned as it was', () => {
    for (const u of [0, 0.3, 0.999]) {
      expect(bankThrow(u, 0)).toBe(70 + 75 * u);
      expect(bankEnd(u, 1 - u, 0)).toBe(9 + 11 * u + 5 * (1 - u));
      for (const gone of [0, 0.4, 1.2, 30]) expect(bankLeft(gone, u, 1, 0)).toBe(smokeThin(gone, 1));
      for (const t of [0, 0.5, 3]) { expect(columnTall(t, 0)).toBe(1); expect(columnSize(u, t, 0)).toBe(1); }
      expect(columnDrift(u, 0) === 0).toBe(true);
      expect(columnTop(u, 0)).toBe(1);
    }
  });

  it('throws the far heads further from the near ones, each head smaller', () => {
    expect([bankThrow(0, 1), bankThrow(1, 1)]).toEqual([45, 220]);
    // in a narrow window the farthest goes no faster than it did
    expect([bankRoom(390), bankRoom(820), bankRoom(910), bankRoom(1440)]).toEqual([0, 0, 0.5, 1]);
    expect(bankThrow(1, 1, bankRoom(820))).toBe(bankThrow(1, 0));
    expect([bankEnd(0, 0, 1), bankEnd(1, 1, 1)]).toEqual([7, 19]);
  });

  it('thins after the parting each puff at its own moment, and is all there until then', () => {
    for (const own of [0, 0.5, 0.999]) {
      expect(bankLeft(0, own, 1, 1)).toBe(1);
      // (starts within 0.6 s, has thinned 0.9 s later, to the share the smoke without lumps comes to)
      expect(bankLeft(0.6 * own, own, 1, 1)).toBeCloseTo(1, 9);
      expect(bankLeft(0.6 * own + 0.45, own, 1, 1)).toBeCloseTo(0.675, 9);
      expect(bankLeft(0.6 * own + 0.9, own, 1, 1)).toBeCloseTo(0.35, 9);
      // (how much goes is still the thinning's say: nothing at 0)
      expect(bankLeft(30, own, 0, 1)).toBe(1);
    }
    expect(bankLeft(0.6, 0.1, 1, 1)).toBeLessThan(bankLeft(0.6, 0.9, 1, 1) - 0.3);
  });

  it('hangs over the pad as long as the smoke without lumps does', () => {
    const owns = Array.from({ length: 101 }, (_, i) => i / 100);
    for (const thin of [0.5, 1, 1.5]) {
      for (let gone = 0; gone <= 7; gone += 0.5) {
        const was = bankLeft(gone, 0.5, thin, 0), now = owns.map((own) => bankLeft(gone, own, thin, 1));
        expect(was).toBe(smokeThin(gone, thin));
        // (while it thins: as much of the bank is there, within 15 %; from 1.5 s on: every puff as it was, to the end of its own life)
        if (gone >= 1.5) for (const left of now) expect(left).toBeCloseTo(was, 9);
        else if (thin <= 1) expect(Math.abs(now.reduce((sum, left) => sum + left, 0) / now.length / was - 1)).toBeLessThan(0.15);
      }
    }
  });

  it('stretches a new column puff along the climb and lets it round off', () => {
    expect(columnTall(0, 1)).toBe(1.5);
    expect(columnTall(0.5, 1)).toBe(1.5);
    expect(columnTall(2, 1)).toBe(1);
    let last = 1.5;
    for (let t = 0.6; t <= 2; t += 0.1) { const tall = columnTall(t, 1); expect(tall).toBeLessThanOrEqual(last); last = tall; }
  });

  it('makes the column puffs more unalike, leaning to one side, half of them with no pale top', () => {
    expect([columnSize(0, 0, 1), columnSize(1, 0, 1)]).toEqual([0.65, 1.35]);
    expect(columnSize(0.5, 2, 1)).toBeCloseTo(1.3, 9);
    for (const own of [0, 0.5, 0.999]) expect(columnDrift(own, 1)).toBeLessThan(0);
    expect([columnTop(0.2, 1), columnTop(0.8, 1)]).toEqual([0, 1]);
  });
});
