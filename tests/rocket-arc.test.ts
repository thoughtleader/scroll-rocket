import { describe, expect, it } from 'vitest';
import { rocketRollArt } from '../src/RocketArt';
import { arcClimb, arcCruise, arcPlanet, arcRoll, arcSize, cruisePush, cruiseTime, LEAVE_HOLD, PART_AT, PLANET_FROM, planetLeave, planetSize, planetWay, rollRate, rollStep } from '../src/core/arc';
import { CLOUDS, CLOUD_SWEEP, cloudsLeft, farAt, seen, type View } from '../src/core/view';

/** The launch seen as half a circle (core/arc.ts). */
const S = Array.from({ length: 101 }, (_, i) => i / 100);

describe('the arc of a launch', () => {
  it('runs from the pad through the parting to the planet without a jump', () => {
    expect([arcClimb(0, 200), arcClimb(200, 200), arcCruise(0), arcCruise(1)]).toEqual([0, PART_AT, expect.closeTo(PART_AT, 6), 1]);
  });

  it('the rocket grows to about the middle, then shrinks to its size at the planet', () => {
    const size = S.map((s) => arcSize(s, 1, 0.45, 0.7)), top = size.indexOf(Math.max(...size)) / 100;
    expect(size[0]).toBeCloseTo(1); expect(size[100]).toBeCloseTo(0.45);
    expect(top).toBeGreaterThan(0.3); expect(top).toBeLessThan(0.6);
    expect(Math.max(...size)).toBeGreaterThan(1.3);
  });

  it('the planet is out of sight until past the parting, still small when the rocket is biggest, and only ever grows', () => {
    expect(PLANET_FROM).toBeGreaterThan(PART_AT);
    expect([arcPlanet(0), arcPlanet(PART_AT), arcPlanet(1)]).toEqual([0, 0, 1]);
    expect(planetSize(arcPlanet(0.6))).toBeLessThan(0.3); expect(planetSize(1)).toBe(1);
    for (let i = 1; i < S.length; i++) expect(planetSize(arcPlanet(S[i]))).toBeGreaterThanOrEqual(planetSize(arcPlanet(S[i - 1])));
  });

  it('the planet comes in over the top right corner, down and to the left all the way, and is small as it comes into view', () => {
    for (const [y, low] of [[130, 0], [690, 1]]) {
      const way = S.map((k) => planetWay(k, y, low)), R = (k: number) => 60 * planetSize(k);
      expect(y + way[0].y + R(0)).toBeLessThan(0);
      expect(way[100].x).toBeCloseTo(0); expect(way[100].y).toBeCloseTo(0);
      for (let i = 1; i < S.length; i++) { expect(way[i].x).toBeLessThanOrEqual(way[i - 1].x); expect(way[i].y).toBeGreaterThanOrEqual(way[i - 1].y); }
      const seen = S.findIndex((k, i) => way[i].x < R(k) && y + way[i].y + R(k) > 0);
      expect(planetSize(S[seen])).toBeLessThan(0.25); expect(y + way[seen].y).toBeLessThan(120);
    }
  });

  it.each([[350, 150], [250, 130], [600, 170]])('after parting it never rushes, and arrives at rest: %i px at %i px/s', (d, v0) => {
    const T = cruiseTime(d, v0), dt = 1 / 120;
    let left = d, v = v0, top = v0;
    for (let t = 0; t < T - 0.05; t += dt) { v += cruisePush(left, v, T - t) * dt; left -= v * dt; top = Math.max(top, v); }
    expect(top).toBeLessThan(v0 * 1.3);
    expect(Math.abs(left)).toBeLessThan(6); expect(Math.abs(v)).toBeLessThan(25);
  });
});

describe('one view of the whole scene', () => {
  const view = (up: number): View => ({ far: farAt(up, 0.55), size: 1 + up / 250, up });

  it('the pad looks smaller from the first px of the climb on, never below its far size', () => {
    expect(farAt(0, 0.55)).toBe(1); expect(farAt(40, 0.55)).toBeLessThan(0.95);
    expect(farAt(470, 0.55)).toBeCloseTo(0.55); expect(farAt(2000, 0.55)).toBeCloseTo(0.55);
  });

  it('a cloud comes down past the rocket, is biggest beside it, and is left behind; a nearer one moves more', () => {
    const c = Array.from({ length: 41 }, (_, i) => seen(view(i * 10), -40, 240)), k = c.map((s) => s.k), top = k.indexOf(Math.max(...k));
    expect(Math.abs(c[top].height - top * 10)).toBeLessThan(60);
    expect(k[top]).toBeGreaterThan(k[0] * 1.5); expect(k[40]).toBeLessThan(k[top] * 0.8);
    expect(seen(view(200), 0, 240, 1.7).height).toBeLessThan(seen(view(200), 0, 240, 0.7).height - 20);
  });
});

describe('the roll and the clouds of a launch', () => {
  it('it turns once, slowly, part way round at the parting, and has its window toward us again at the planet', () => {
    let phi = 0, v = 0;
    const dt = 1 / 60, T = 4, cruise = 5.4;
    const fly = (s: number) => { const was = phi; [phi, v] = rollStep(phi, v, arcRoll(s), rollRate(s), dt); expect(phi).toBeGreaterThanOrEqual(was); expect(v).toBeLessThan(75); };
    for (let t = 0; t < T; t += dt) fly(arcClimb(225 * (t / T) ** 3, 225));
    expect(phi).toBeGreaterThan(65); expect(phi).toBeLessThan(105); expect(v).toBeGreaterThan(38);
    for (let t = 0; t < cruise; t += dt) fly(arcCruise(t / cruise));
    expect(360 - phi).toBeLessThan(12); expect(phi).toBeLessThanOrEqual(360);
  });
  it('the clouds are all below the booster, and gone, by the time it parts', () => {
    for (const [across, share, , near] of CLOUDS) for (const up of [180, 200, 320]) {
      const v = { far: farAt(up, 0.55), size: 1.5, up: up + 30 };
      expect(seen(v, across, share * up, near, near + CLOUD_SWEEP).height).toBeLessThan(up - 85);
    }
    expect(cloudsLeft(0.45)).toBe(1);
    expect(cloudsLeft(0.92)).toBe(0);
  });
});

describe('the two sides of the ship', () => {
  it('tiles face us at rest, half steel from the side, all steel from behind', () => {
    expect(rocketRollArt(0).steel).toBe('');
    const xs = (phi: number) => [...rocketRollArt(phi).steel.matchAll(/(-?[\d.]+) 20\.00/g)].map((m) => +m[1]);
    expect(Math.min(...xs(-90))).toBeCloseTo(12 - 6 * Math.sin((10 * Math.PI) / 180), 1); expect(Math.max(...xs(-90))).toBeCloseTo(18, 1);
    expect(Math.min(...xs(180))).toBeCloseTo(6, 1); expect(Math.max(...xs(180))).toBeCloseTo(18, 1);
    expect(rocketRollArt(180).fins.filter((f) => f.d).every((f) => f.steel)).toBe(true);
    expect(rocketRollArt(0).fins.some((f) => f.steel)).toBe(false);
  });
});

describe('the planet leaving', () => {
  it('starts from its place, holds while its things are gathered in, then goes up and out still a disc, never back down', () => {
    const y = 420, r = 46, at = (k: number) => planetLeave(k, y, r);
    expect(at(1)).toEqual({ x: 0, y: 0, size: 1 });
    // the hold: a few px and a few percent at most
    for (let k = 1; k >= 1 - LEAVE_HOLD; k -= 0.02) { expect(Math.abs(at(k).y)).toBeLessThan(4); expect(at(k).size).toBeGreaterThan(0.99); }
    // from there on only up and smaller
    let last = at(1 - LEAVE_HOLD);
    for (let k = 1 - LEAVE_HOLD - 0.02; k >= 0; k -= 0.02) { const n = at(k); expect(n.y).toBeLessThanOrEqual(last.y + 1e-9); expect(n.size).toBeLessThanOrEqual(last.size + 1e-9); last = n; }
    // out over the top of the window, ring and all, and not a dot
    const gone = at(0);
    expect(y + gone.y + 1.56 * r * gone.size).toBeLessThan(0);
    expect(gone.size).toBeGreaterThan(0.25);
  });
});
