import { describe, expect, it } from 'vitest';
import { rocketRollArt } from '../src/RocketArt';
import { arcClimb, arcCruise, arcPlanet, arcRoll, arcSize, cruisePush, cruiseTime, LAP_EASE, LAP_LEAD, LAP_LEAST, LAP_MOST, lapBegins, lapHomeTime, lapOut, LEAVE_HOLD, PART_AT, PLANET_FROM, planetLeave, planetSize, planetWay, rollRate, rollStep, turnStep, turnTime } from '../src/core/arc';
import { CLOUDS, CLOUD_SWEEP, cloudsLeft, farAt, seen, type View } from '../src/core/view';
import { DEFAULTS } from '../src/core/tune';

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

/** A quiet lap's roll (core/arc.ts; flight/flight `quietLap` runs these same steps). */
describe("a quiet lap's roll", () => {
  /** One roll as the flight runs it: out while the ease-home rule allows (as far as `most`, the tune's reach), then home. `clear` s to the next thing that needs a side of the hull; frames of `dt` s. */
  const roll = (clear: number, rate: number, dt: number, most = DEFAULTS.orbitReach) => {
    const s = { a: 0, v: 0 }, acc = rate / LAP_EASE;
    let out = true, peak = 0, top = 0, jerk = 0, homeAt = -1, t = 0;
    for (; t < clear + 5 && homeAt < 0; t += dt) {
      const v0 = s.v;
      if (out && !lapOut(s.a, s.v, clear - t, rate)) out = false;
      turnStep(s, out ? most : 0, rate, acc, dt);
      peak = Math.max(peak, s.a); top = Math.max(top, Math.abs(s.v)); jerk = Math.max(jerk, Math.abs(s.v - v0) / dt);
      if (!out && s.a === 0 && s.v === 0) homeAt = t + dt;
    }
    return { peak, top, jerk, homeAt, low: s.a };
  };

  it.each([[6.8, 28, 1 / 60, 50], [8.5, 28, 1 / 60, 50], [10.3, 28, 1 / 60, 50], [10.3, 28, 1 / 144, 50], [10.3, 28, 1 / 30, 50], [10.3, 14, 1 / 60, 50], [10.3, 40, 1 / 60, 50], [13, 28, 1 / 60, 50],
    [6.8, 28, 1 / 60, 35], [10.3, 28, 1 / 60, 35], [10.3, 28, 1 / 144, 35], [13, 28, 1 / 30, 35], [10.3, 40, 1 / 60, 35]])(
    'the ease-home rule: with %f s clear at %i deg/s it is home, exactly, 1.5 s before that is up (frames of %f s, reach %i deg)',
    (clear, rate, dt, most) => {
      const r = roll(clear, rate, dt, most);
      expect(r.homeAt).toBeGreaterThan(0);
      expect(r.homeAt).toBeLessThanOrEqual(clear - LAP_LEAD);
      // and not much sooner than it need be: the view is used
      expect(r.homeAt).toBeGreaterThan(clear - LAP_LEAD - 1);
      // slow all the way: never over the tuned rate, and its rate eased (LAP_EASE s to come up to it; the frame it stops in may take off two frames' worth)
      expect(r.top).toBeLessThanOrEqual(rate + 1e-9);
      expect(r.jerk).toBeLessThanOrEqual((2 * rate) / LAP_EASE + 1e-6);
      expect(r.peak).toBeGreaterThanOrEqual(LAP_LEAST - 1e-9);
      // and no farther than the tune has it reach
      expect(r.peak).toBeLessThanOrEqual(most + 1e-9);
    },
  );

  it('as shipped it goes out 35 deg, where the window still faces the reader, and waits there: on a short view and on the longest alike', () => {
    const rate = DEFAULTS.orbitRoll;
    expect(DEFAULTS.orbitReach).toBe(35); expect(DEFAULTS.orbitReach).toBeLessThan(LAP_MOST);
    for (const clear of [6.8, 7.8, 9.4, 14]) {
      const r = roll(clear, rate, 1 / 60);
      expect(r.peak).toBe(35);
      expect(r.homeAt).toBeLessThanOrEqual(clear - LAP_LEAD); expect(r.homeAt).toBeGreaterThan(clear - LAP_LEAD - 1);
      expect(r.top).toBeLessThanOrEqual(rate + 1e-9);
    }
    // (out there at rest for what is left of the view: on a 14 s view, about 7 s of it)
    const s = { a: 0, v: 0 };
    let still = 0;
    for (let t = 0; t < 14 - LAP_LEAD - 2.4; t += 1 / 60) { turnStep(s, 35, rate, rate / LAP_EASE, 1 / 60); if (s.a === 35 && s.v === 0) still += 1 / 60; }
    expect(still).toBeGreaterThan(7); expect(still).toBeLessThan(8);
  });

  it('tuned to reach 50, how far out it gets follows from the view: a short view shows the least worth showing, a longer one more, a long one the most and no more', () => {
    const rate = DEFAULTS.orbitRoll, short = roll(6.8, rate, 1 / 60, LAP_MOST), mid = roll(7.8, rate, 1 / 60, LAP_MOST), long = roll(9.4, rate, 1 / 60, LAP_MOST), longest = roll(14, rate, 1 / 60, LAP_MOST);
    expect(rate).toBe(28);
    expect(short.peak).toBeGreaterThan(LAP_LEAST); expect(short.peak).toBeLessThan(LAP_LEAST + 6);
    expect(mid.peak).toBeGreaterThan(short.peak + 6);
    // (at rest out there while the view lasts, then home in time)
    expect(long.peak).toBe(LAP_MOST); expect(longest.peak).toBe(LAP_MOST);
    expect(longest.homeAt).toBeLessThanOrEqual(14 - LAP_LEAD); expect(longest.homeAt).toBeGreaterThan(14 - LAP_LEAD - 1);
    // a slow roll, not a twirl: never over the tuned rate
    for (const r of [short, mid, long, longest]) expect(r.top).toBeLessThanOrEqual(rate + 1e-9);
  });

  it('one begins only with time to show something of it, and never with the rate at 0', () => {
    expect(lapBegins(6.3, 28)).toBe(false);
    expect(lapBegins(6.8, 28)).toBe(true);
    expect(lapBegins(60, 0)).toBe(false);
    expect(lapOut(0, 0, 60, 0)).toBe(false);
    // (the reach as shipped is the least worth showing, so the same views begin one; a smaller reach is all shown in less time; none at all never begins)
    expect(lapBegins(6.3, 28, DEFAULTS.orbitReach)).toBe(false); expect(lapBegins(6.8, 28, DEFAULTS.orbitReach)).toBe(true);
    expect(lapBegins(5.6, 28, 20)).toBe(true); expect(lapBegins(60, 28, 0)).toBe(false);
    // the least clear view that lets one begin is the least that gets it LAP_LEAST deg out and home
    let least = 0;
    while (!lapBegins(least, 28)) least += 0.05;
    expect(roll(least, 28, 1 / 60, LAP_MOST).peak).toBeGreaterThan(LAP_LEAST - 1.5);
    expect(roll(least, 28, 1 / 60).peak).toBeGreaterThan(LAP_LEAST - 1.5);
  });

  it('the way home is reckoned as it is turned: from rest, and longer while it is still going out', () => {
    expect(lapHomeTime(0, 0, 14)).toBe(0);
    expect(lapHomeTime(20, 14, 14)).toBeGreaterThan(lapHomeTime(20, 0, 14));
    expect(lapHomeTime(-20, -14, 14)).toBeCloseTo(lapHomeTime(20, 14, 14), 9);
    for (const [a, v] of [[10, 0], [28, 0], [45, 0], [20, 14], [5, 9]]) {
      const s = { a, v };
      let t = 0;
      for (; t < 30 && (s.a !== 0 || s.v !== 0); t += 1 / 240) turnStep(s, 0, 14, 14 / LAP_EASE, 1 / 240);
      expect(t).toBeGreaterThan(lapHomeTime(a, v, 14) - 0.05); expect(t).toBeLessThan(lapHomeTime(a, v, 14) + 0.2);
    }
  });

  it('a turn stops on its mark exactly, from either side, at any frame rate, and takes the time reckoned for it', () => {
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) for (const [from, to] of [[0, 30], [30, 0], [-17.3, 0], [0, -90]]) {
      const s = { a: from, v: 0 };
      let t = 0, top = 0, past = 0;
      for (; t < 30 && (s.a !== to || s.v !== 0); t += dt) { turnStep(s, to, 14, 7, dt); top = Math.max(top, Math.abs(s.v)); past = Math.max(past, (s.a - to) * Math.sign(to - from)); }
      expect(s).toEqual({ a: to, v: 0 });
      expect(top).toBeLessThanOrEqual(14 + 1e-9);
      expect(past).toBeLessThan(0.05);
      expect(Math.abs(t - turnTime(to - from, 14, 7))).toBeLessThan(0.25);
    }
  });

  it('called off, it is home from as far out as it gets in under two and a half seconds and never at a twirl', () => {
    const s = { a: LAP_MOST - 5, v: DEFAULTS.orbitRoll };
    let t = 0, top = 0;
    for (; t < 10 && (s.a !== 0 || s.v !== 0); t += 1 / 60) { turnStep(s, 0, 40, 60, 1 / 60); top = Math.max(top, Math.abs(s.v)); }
    expect(s).toEqual({ a: 0, v: 0 });
    expect(t).toBeLessThan(2.5); expect(top).toBeLessThanOrEqual(40);
  });
});
