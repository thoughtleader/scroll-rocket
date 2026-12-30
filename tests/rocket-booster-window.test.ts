import { describe, expect, it } from 'vitest';
import { PART_AT, arcCruise, arcSize } from '../src/core/arc';
import {
  BELLS, CARRY_STEP, HOLD_PX, PIVOT_GAP, boosterFromShip, carried, carryCap, carryOver, catchPose, createBoosterClock, createBoosterPath, stageFits,
  type Carry, type PathInput,
} from '../src/core/boosterPath';
import { cruiseFrom } from '../src/core/physics';
import { BOX, seaRoom, seaRoomAt } from '../src/core/sea';

// A 1280 x 800 window made 1080 tall part way down: the barge's deck and the tower's arms go down with the window's foot.
const U = (20 / 29.2) * 0.86, GROWN = 280;
const deckAt = (vh: number) => ({ x: 1100, y: vh - 17 - 9.5 - 22.5 * U, u: U });
const armsAt = (vh: number) => catchPose(1248, (y) => vh - 40 + (y - 29.56) * U, U);
const start = boosterFromShip({ x: 1248, y: 800 - 40 - 560, vx: -55, vy: -200, a: -14, va: -12, u: 1 });
const toDeck = (vh: number): PathInput => ({ ...start, roll: 360, z: 0, arms: deckAt(vh), mast: { x: 1680, top: deckAt(vh).y - 70 }, bounds: { left: 960, right: 1280, top: 0, bottom: vh }, deck: true });
const toArms = (vh: number): PathInput => ({ ...start, roll: 360, z: 0, ...armsAt(vh), bounds: { left: 960, right: 1280, top: 0, bottom: vh } });

/** The flight from the window's change at clock `at` to the end, a frame at a time: the most it moved in a frame (px/s) and where it ended. */
function fly(make: (vh: number) => PathInput, at: number, rate = 1) {
  const old = createBoosterPath(make(800)), path = createBoosterPath(make(800 + GROWN));
  const clock = createBoosterClock(), dt = 1 / 60;
  // (up to the last frame before `at`: at the end of the clock it has landed, and there is nothing left to plan)
  while (clock.p + (dt * 2.5) / old.duration < at) clock.step(dt, rate, old.duration);
  const p = clock.p, was = old.at(p);
  const carry = carryOver(p, was, old.at(p - CARRY_STEP), path.at(p), path.at(p - CARRY_STEP), path.duration / old.duration);
  let last = was, fastest = 0, frames = 0;
  const first = carried(path.at(p), carry, p);
  while (clock.p < 1 && frames++ < 6000) {
    clock.step(dt, rate, path.duration, carryCap(carry, clock.p, path.duration));
    const b = carried(path.at(clock.p), carry, clock.p);
    fastest = Math.max(fastest, Math.hypot(b.x - last.x, b.y - last.y) / dt);
    last = b;
  }
  return { old, path, p, was, first, carry, last, fastest, frames };
}

describe.each([['the barge', toDeck], ['the arms', toArms]] as const)('the window grows while the booster is on its way to %s', (_, make) => {
  it('would jump if the new path were simply taken up', () => {
    const { was, path, p } = fly(make, 0.5);
    expect(Math.hypot(path.at(p).x - was.x, path.at(p).y - was.y)).toBeGreaterThan(60);
  });

  it.each([0.2, 0.5, 0.8])('goes on from where it is at clock %d, pose and speed', (at) => {
    const { old, path, p, was, first, carry } = fly(make, at);
    for (const k of ['x', 'y', 'a', 'u', 'z'] as const) expect(first[k]).toBeCloseTo(was[k], 9);
    // the same px a second just after as just before (the new path's clock runs slower: it is the longer way)
    const d = 0.0005, before = old.at(p - d), after = carried(path.at(p + d), carry, p + d);
    const vWas = { x: (was.x - before.x) / (d * old.duration), y: (was.y - before.y) / (d * old.duration) };
    const vNow = { x: (after.x - was.x) / (d * path.duration), y: (after.y - was.y) / (d * path.duration) };
    expect(Math.hypot(vNow.x - vWas.x, vNow.y - vWas.y)).toBeLessThan(6);
  });

  it.each([0.2, 0.5, 0.8, 0.97, 0.999])('ends on the real target from clock %d, at a natural speed', (at) => {
    const { path, last, fastest, carry } = fly(make, at);
    const end = path.at(1);
    expect(last.x).toBeCloseTo(end.x, 9);
    expect(last.y).toBeCloseTo(end.y, 9);
    expect(last.a).toBeCloseTo(end.a, 9);
    // the carry is gone before the end, so the last of the way is the new path's own
    expect(carry.p1).toBeLessThan(1);
    expect(carried(path.at(carry.p1), carry, carry.p1)).toEqual(path.at(carry.p1));
    expect(fastest).toBeLessThan(330);
  });

  it('is no faster for a landing that hurries it', () => {
    expect(fly(make, 0.97, 2.5).fastest).toBeLessThan(330);
  });

  it('takes a second change from where the first has left it', () => {
    const { path, carry, p } = fly(make, 0.4);
    const q = p + 0.1, shown = carried(path.at(q), carry, q), back = carried(path.at(q - CARRY_STEP), carry, q - CARRY_STEP);
    const third = createBoosterPath(make(700));
    const next = carryOver(q, shown, back, third.at(q), third.at(q - CARRY_STEP), third.duration / path.duration);
    const again = carried(third.at(q), next, q);
    expect(again.x).toBeCloseTo(shown.x, 9);
    expect(again.y).toBeCloseTo(shown.y, 9);
  });
});

describe('a carry', () => {
  const none: Carry | null = null;
  it('leaves the path alone where there is none, and the clock uncapped', () => {
    const path = createBoosterPath(toArms(800)), b = path.at(0.4);
    expect(carried(b, none, 0.4)).toBe(b);
    expect(carryCap(none, 0.4, path.duration)).toBe(Number.POSITIVE_INFINITY);
  });
  it('does not hold the clock for a target that has not moved', () => {
    const path = createBoosterPath(toArms(800)), b = path.at(0.4), back = path.at(0.4 - CARRY_STEP);
    const c = carryOver(0.4, b, back, b, back);
    expect(carryCap(c, 0.5, path.duration)).toBe(Number.POSITIVE_INFINITY);
    expect(carried(path.at(0.5), c, 0.5).y).toBeCloseTo(path.at(0.5).y, 9);
  });
  it('holds the clock only as far as its cap, and not at all without one', () => {
    const a = createBoosterClock(), b = createBoosterClock(), c = createBoosterClock();
    for (let i = 0; i < 30; i++) { a.step(1 / 60, 1, 5); b.step(1 / 60, 1, 5, Number.POSITIVE_INFINITY); c.step(1 / 60, 1, 5, 0.25); }
    expect(b.p).toBe(a.p);
    expect(c.p).toBeCloseTo(a.p / 4, 9);
  });
});

describe('room for the stack to part', () => {
  // The pad's button at the foot of the window, the arms a little above it; the ship twice its drawn size at the parting.
  const armsY = (vh: number) => vh - 60, u = 2, top = 15.6;
  it('is there in an ordinary window and not in a very short one', () => {
    expect(stageFits(armsY(900), u, top)).toBe(true);
    expect(stageFits(armsY(200), u, top)).toBe(false);
  });
  it('is the height for the bells a booster length above the arms, and the hold above that', () => {
    const need = (45 + BELLS) * u + HOLD_PX + top;
    expect(stageFits(need + 0.01, u, top)).toBe(true);
    expect(stageFits(need - 1, u, top)).toBe(false);
  });
  it('asks less of a smaller ship', () => {
    expect(stageFits(200, 2, top)).toBe(false);
    expect(stageFits(200, 1, top)).toBe(true);
  });
  it('agrees with where the booster sits under the ship', () => {
    // bells = the booster's middle and half its length below the ship's pivot
    expect(BELLS).toBeCloseTo(PIVOT_GAP + 22.5, 9);
  });
});

describe('the arc after a parting short of the usual place', () => {
  it('is the usual curve after a usual parting', () => {
    for (const q of [0, 0.1, 0.5, 0.9, 1]) expect(cruiseFrom(q, PART_AT)).toBe(arcCruise(q));
  });
  it.each([0.05, 0.19, 0.3, 0.39])('starts where it parted (%d) and ends at the planet', (from) => {
    expect(cruiseFrom(0, from)).toBeCloseTo(from, 12);
    expect(cruiseFrom(1, from)).toBeCloseTo(1, 12);
    let last = from;
    for (let q = 0.01; q <= 1; q += 0.01) { const s = cruiseFrom(q, from); expect(s).toBeGreaterThanOrEqual(last); last = s; }
  });
  it('so the ship does not jump in size, where the usual curve would make it', () => {
    const size = (s: number) => arcSize(s, 0.7, 1.6, 0.5), from = 0.19;
    expect(size(arcCruise(0)) / size(from)).toBeGreaterThan(1.2);
    expect(size(cruiseFrom(0.004, from)) / size(from)).toBeLessThan(1.03);
  });
});

describe('the sea\'s room from text read ahead', () => {
  // Page coordinates. The window (1440 wide, 900 tall) is scrolled so that its foot is at page y 2900.
  const foot = 2900, strip = 1080, pill = 1380;
  const boxes = [
    { t: 100, b: 120, r: 1300 }, // far up the page: not in the way
    { t: foot - BOX - 40, b: foot - BOX - 20, r: 1350 }, // just above the sea
    { t: foot - 60, b: foot - 40, r: 1180 }, // in it
    { t: foot + 10, b: foot + 30, r: 1340 }, // below the window
  ];
  it('minds only the text along the window\'s foot', () => {
    expect(seaRoomAt(1440, strip, pill, boxes, foot)).toEqual(seaRoom(1440, strip, pill, [1180]));
    expect(seaRoomAt(1440, strip, pill, boxes, foot)).toEqual({ left: 1192, width: 182 });
  });
  it('follows the page as it scrolls', () => {
    expect(seaRoomAt(1440, strip, pill, boxes, 130)).toEqual(seaRoom(1440, strip, pill, [1300]));
    expect(seaRoomAt(1440, strip, pill, boxes, foot + 35)).toEqual(seaRoom(1440, strip, pill, [1180, 1340]));
  });
  it('keeps the 150 px rule', () => {
    expect(seaRoomAt(1440, strip, pill, [{ t: foot - 50, b: foot - 30, r: 1213 }], foot)).toBeNull();
    expect(seaRoomAt(1440, strip, pill, [{ t: foot - 50, b: foot - 30, r: 1212 }], foot)).toEqual({ left: 1224, width: 150 });
    expect(seaRoomAt(1440, strip, pill, [], foot)).toEqual(seaRoom(1440, strip, pill, []));
  });
});
