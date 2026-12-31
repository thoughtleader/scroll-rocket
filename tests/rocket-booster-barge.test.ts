import { describe, expect, it } from 'vitest';
import { PIVOT_GAP, boosterFromShip, catchPose, createBoosterPath, type PathInput } from '../src/core/boosterPath';
import { createBargePlan } from '../src/core/extras';
import { type PadEvent, type PadState, initialPad, mayLand, padStep } from '../src/core/pad';
import { seaAt, seaRoom } from '../src/core/sea';
import { wearStep } from '../src/core/wear';

// A 1440 x 900 window: the pad on the button, the barge to its left near the window's foot.
const U = (20 / 29.2) * 0.86;
const DECK = { x: 1260, y: 900 - 17 - 9.5 - 22.5 * U, u: U };
const arms = catchPose(1408, (y) => 860 + (y - 29.56) * U, U).arms;
const from = (up: number): PathInput => ({
  ...boosterFromShip({ x: 1408, y: arms.y - up - PIVOT_GAP, vx: -55, vy: -200, a: -14, va: -12, u: 1 }),
  roll: 360, arms: DECK, mast: { x: 1840, top: DECK.y - 70 }, bounds: { left: 1080, right: 1440, top: 0, bottom: 900 }, deck: true,
});

describe.each([70, 240, 520])('the booster down to the barge from %d px above the arms', (up) => {
  const path = createBoosterPath(from(up)), T = path.duration;

  it('ends standing on the deck, at rest, engines off, unhurried', () => {
    const s = path.at(1), before = path.at(1 - 0.5 / T);
    expect(s.x).toBeCloseTo(DECK.x, 6);
    expect(s.y).toBeCloseTo(DECK.y, 6);
    expect(s.a).toBeCloseTo(0, 6);
    expect(s.throttle).toBeCloseTo(0, 6);
    expect(Math.hypot(s.x - before.x, s.y - before.y) / 0.5).toBeLessThan(25);
    expect(T).toBeGreaterThanOrEqual(4.6);
  });

  it('comes down on it from above, never in from the side', () => {
    for (let p = 0.62; p <= 1; p += 0.01) {
      const s = path.at(p);
      expect(s.y).toBeLessThanOrEqual(DECK.y + 0.01);
      expect(Math.abs(s.x - DECK.x)).toBeLessThan(p < 0.75 ? 18 : 3);
    }
  });

  it('drifts over to it at one even pace: no half second of the way is a dash, and it is never as fast as the ship was at the parting', () => {
    const dt = 1 / 120, way = Math.abs(path.at(0.3 / T).x - DECK.x), parting = Math.hypot(55, 200);
    let most = 0, fastest = 0;
    for (let t = 0.3; t + 0.52 <= T; t += dt) most = Math.max(most, Math.abs(path.at((t + 0.52) / T).x - path.at(t / T).x));
    for (let t = 0.4; t + dt <= T; t += dt) { const a = path.at(t / T), b = path.at((t + dt) / T); fastest = Math.max(fastest, Math.hypot(b.x - a.x, b.y - a.y) / dt); }
    // (packed into the middle of the fall it was 68 of these 144 px in one half second, at up to 166 px/s)
    expect(way).toBeGreaterThan(120);
    expect(most).toBeLessThan(0.3 * way);
    expect(fastest).toBeLessThan(0.7 * parting);
    // and no half second in the middle of the way is a pause either (the slide out and back of the belly ride is left out over a deck)
    const over = 0.62 * T, ease = 0.25 * (over - 0.3);
    let least = Infinity;
    for (let t = 0.3 + ease; t + 0.52 <= over - ease; t += dt) least = Math.min(least, Math.abs(path.at((t + 0.52) / T).x - path.at(t / T).x));
    expect(least).toBeGreaterThan(0.8 * most);
  });
});

describe('which boosters go to the barge', () => {
  it('never the first flight, not at 0, not where there is no sea; `next` takes the next that can', () => {
    const plan = createBargePlan(() => 0);
    expect(plan.take(100, true)).toBe(false);
    expect(plan.take(0, true)).toBe(false);
    expect(plan.take(35, true)).toBe(true);
    plan.next();
    expect(plan.take(0, false)).toBe(false);
    expect(plan.take(0, true)).toBe(true);
    expect(plan.take(0, true)).toBe(false);
  });

  it('has room for the sea only clear of the text', () => {
    expect(seaRoom(1440, 1080, 1368, [1100])).toEqual({ left: 1140, width: 222 });
    expect(seaRoom(1440, 1080, 1368, [1220])).toBeNull();
  });
});

describe('the pad after a landing at sea', () => {
  const run = (s: PadState, ...events: PadEvent[]) => events.reduce(padStep, s);
  const away = run(initialPad({ booster: true }), { type: 'ignition' }, { type: 'staged', to: 'barge' });

  it('leaves the arms folded, and the truck brings a fresh booster once the ship is caught', () => {
    expect(away).toMatchObject({ tower: 'ready', mast: 'folded' });
    expect(mayLand(away)).toBe(false);
    const gone = run(away, { type: 'boosterLanded' });
    expect(gone).toMatchObject({ boosterAt: 'none', work: null });
    expect(mayLand(gone)).toBe(true);
    const home = run(gone, { type: 'landBegin' }, { type: 'armsReach' }, { type: 'touchdown' }, { type: 'home', stowMs: 600 });
    expect(home).toMatchObject({ work: 'restack', boosterAt: 'truck', truck: 'in' });
    // the fresh one has no marks
    expect(wearStep(2, 5, gone, away)).toBe(0);
  });

  it('keeps the arms out for a ship already waiting to land', () => {
    expect(run(away, { type: 'landWanted' }, { type: 'boosterLanded' })).toMatchObject({ boosterAt: 'none', landQueued: true, rate: 1 });
    const waiting = run(initialPad({ booster: true }), { type: 'ignition' }, { type: 'landWanted' }, { type: 'staged', to: 'barge' });
    expect(waiting).toMatchObject({ tower: 'open', mast: 'up' });
  });

  it('sends the barge back out and then sinks the sea', () => {
    expect(seaAt(3500, 222, 2400, null)).toMatchObject({ rise: 1, drift: 1, gone: false });
    expect(seaAt(5000 + 700 + 2400, 222, 2400, 5000)).toMatchObject({ rise: 0, drift: 0, gone: true });
  });
});
