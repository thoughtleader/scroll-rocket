import { describe, expect, it } from 'vitest';
import { rocketRollArt } from '../src/RocketArt';
import { arcClimb, arcCruise, arcPlanet, arcRoll, arcSize, cruisePush, cruiseTime, LAP_EASE, LAP_LEAD, LAP_LEAST, LAP_MOST, LAP_SLACK, type LapCard, lapBegins, lapDeal, lapDeck, lapHomeTime, lapMoveMay, lapOut, lapShuffle, LEAVE_HOLD, LOOK_EASE, LOOK_HOLD, LOOK_QUICK, LOOK_QUICK_ACC, LOOK_RATE, lookBegins, lookSide, lullClear, lullFlight, PART_AT, PLANET_FROM, PREC_DEG, PREC_T, wobbleOpen, WORLD_ACT_CLEAR, WORLD_ACT_LET, WORLD_ACT_S, worldActAt, worldActHold, worldActMay, worldActState, worldActStep, type WorldAct, planetLeave, planetSize, planetWay, rollRate, rollStep, turnStep, turnTime } from '../src/core/arc';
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

/** Quiet laps dealt from a deck of three, and the roll's wait at its reach (core/arc.ts; flight/flight `quietLap` asks it). */
describe('quiet laps are dealt', () => {
  /** A stream of numbers 0 to 1 that is the same every run. */
  const stream = (seed: number) => { seed = Math.imul(seed, 2654435761) >>> 0; return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; }; };
  const hull = (cards: (LapCard | null)[]) => cards.filter((c) => c === 'roll' || c === 'look');

  it('each deck is the three moves once each, in any order, and no move comes twice running', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const d = lapDeck(), rand = stream(seed), got: (LapCard | null)[] = [];
      for (let i = 0; i < 30; i++) got.push(lapDeal(d, rand, true, true));
      expect(got).not.toContain(null);
      // (never the same move on two laps running, a deck's end to the next one's start included)
      for (let i = 1; i < got.length; i++) expect(got[i]).not.toBe(got[i - 1]);
      // (and of the two the hull is seen to make, never the same one twice, a lap of rest between or not)
      const h = hull(got);
      for (let i = 1; i < h.length; i++) expect(h[i]).not.toBe(h[i - 1]);
      // (no move comes more often than every other lap, and none is kept waiting more than a deck and a half)
      for (const c of ['roll', 'look', 'rest'] as const) {
        const at = got.flatMap((g, i) => (g === c ? [i] : []));
        for (let i = 1; i < at.length; i++) { expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(2); expect(at[i] - at[i - 1]).toBeLessThanOrEqual(5); }
      }
      orders.add(got.slice(0, 3).join(' '));
    }
    // the first deck is whole, and comes in more orders than one
    for (const o of orders) expect(o.split(' ').sort()).toEqual(['look', 'rest', 'roll']);
    expect(orders.size).toBeGreaterThan(3);
  });

  it('a move with no room on this pass stays in the deck, and the lap gets another', () => {
    for (let seed = 1; seed <= 50; seed++) {
      // (a view too short for the roll: looks and laps of rest take turns, and the roll is never dealt)
      const d = lapDeck(), rand = stream(seed), got: (LapCard | null)[] = [];
      for (let i = 0; i < 12; i++) got.push(lapDeal(d, rand, false, true));
      expect(got).not.toContain('roll'); expect(got).toContain('look'); expect(got).toContain('rest');
      for (let i = 1; i < got.length; i++) if (got[i] !== null) expect(got[i]).not.toBe(got[i - 1]);
      // (room again: the roll is next of the two, since a look was the last)
      let next: LapCard | null = null;
      for (let i = 0; i < 4 && next !== 'roll' && next !== 'look'; i++) next = lapDeal(d, rand, true, true);
      expect(next).toBe('roll');
    }
    // (no room for either: a lap of rest, then nothing rather than a second one running, then rest again)
    const d = lapDeck(), rand = stream(7);
    expect([lapDeal(d, rand, false, false), lapDeal(d, rand, false, false)]).toEqual(['rest', null]);
    // a new flight starts with no card dealt
    lapDeal(d, rand, true, true); lapShuffle(d);
    expect(d).toEqual({ left: [], last: null, hull: null });
  });

  it("a flight's first deal, asked for, is no rest where there is room for a move, and rest joins from the second", () => {
    let rested = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const d = lapDeck(), rand = stream(seed);
      d.first = true;
      expect(lapDeal(d, rand, true, true)).not.toBe('rest');
      if (lapDeal(d, rand, true, true) === 'rest') rested++;
    }
    expect(rested).toBeGreaterThan(0);
    // (with no room for either it rests, as ever)
    const d = lapDeck();
    d.first = true;
    expect(lapDeal(d, stream(7), false, false)).toBe('rest');
  });

  it('the least rest between two moves: laps go by with nothing dealt until it has passed', () => {
    // the flight's rule, with the numbers of the page as shipped: a lap every 19 s, a move over 7 s into its view, and no move begun sooner than `rest` s after
    const stay = (rest: number, lap = 19, moveS = 7, seconds = 450) => {
      const d = lapDeck(), rand = stream(11), got: { at: number; card: LapCard }[] = [];
      let end = -Infinity;
      for (let at = 40; at < seconds; at += lap) {
        if (at - end < rest) continue;
        const card = lapDeal(d, rand, true, true);
        if (card) { got.push({ at, card }); end = card === 'rest' ? at + lap / 2 : at + moveS; }
      }
      return got;
    };
    const today = stay(0), rested = stay(DEFAULTS.lapRest);
    for (let i = 1; i < rested.length; i++) expect(rested[i].at - rested[i - 1].at).toBeGreaterThanOrEqual(DEFAULTS.lapRest);
    expect(rested.length).toBeLessThan(today.length);
    // (over a long stay: no more than eight moves of the hull, and never two alike running)
    const h = hull(rested.map((g) => g.card));
    expect(h.length).toBeGreaterThan(3); expect(h.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < h.length; i++) expect(h[i]).not.toBe(h[i - 1]);
  });

  it('a roll with a wait begins only where the way out, the wait at its reach and the way home all fit', () => {
    const rate = DEFAULTS.orbitRoll, reach = DEFAULTS.orbitReach, way = turnTime(reach, rate, rate / LAP_EASE);
    // (1.5 s at the reach, or no roll: the least view is twice the way, the wait, the slack and the lead home)
    const least = 2 * way + 1.5 + LAP_SLACK + LAP_LEAD;
    expect(lapBegins(least - 0.05, rate, reach, 1.5)).toBe(false);
    expect(lapBegins(least + 0.05, rate, reach, 1.5)).toBe(true);
    // (a view that begins one today is too short for it)
    expect(lapBegins(6.8, rate, reach)).toBe(true); expect(lapBegins(6.8, rate, reach, 1.5)).toBe(false);
    // no wait asked for: as it was, to the number
    for (let clear = 0; clear < 16; clear += 0.05) for (const r of [20, reach, LAP_MOST]) expect(lapBegins(clear, rate, r, 0)).toBe(lapBegins(clear, rate, r));
    // a longer reach with a wait is all shown or not begun (without one, LAP_LEAST deg of it is enough)
    expect(lapBegins(8.2, rate, LAP_MOST, 0)).toBe(true); expect(lapBegins(8.2, rate, LAP_MOST, 1.5)).toBe(false);
    // and begun in the least view that lets it, the roll is at rest at its reach for the wait, and home LAP_LEAD before the view ends
    for (const dwell of [0.5, 1.5, 3]) {
      let clear = 0;
      while (!lapBegins(clear, rate, reach, dwell)) clear += 0.01;
      const s = { a: 0, v: 0 }, dt = 1 / 60;
      let out = true, held = 0, homeAt = -1;
      for (let t = 0; t < clear + 2; t += dt) {
        if (out && !lapOut(s.a, s.v, clear - t, rate)) out = false;
        turnStep(s, out ? reach : 0, rate, rate / LAP_EASE, dt);
        if (s.a === reach && s.v === 0) held += dt;
        if (!out && s.a === 0 && s.v === 0 && homeAt < 0) homeAt = t + dt;
      }
      expect(held).toBeGreaterThan(dwell - 0.1); expect(held).toBeLessThan(dwell + 0.3);
      expect(homeAt).toBeGreaterThan(0); expect(homeAt).toBeLessThanOrEqual(clear - LAP_LEAD + 0.05);
    }
  });

  it('a look turns the nose a little, slowly, toward the planet, and begins only where all of it fits', () => {
    const deg = DEFAULTS.lapLook, hold = DEFAULTS.lapLookHold, way = turnTime(deg, LOOK_RATE, LOOK_RATE / LOOK_EASE), least = 2 * way + hold + LAP_SLACK + LAP_LEAD;
    expect(lookBegins(least - 0.05, deg, hold)).toBe(false); expect(lookBegins(least + 0.05, deg, hold)).toBe(true); expect(lookBegins(60, 0, hold)).toBe(false);
    // (as shipped it fits the shortest clear view the demo's low orbit gives, 7.4 s, so a look can come before the turn up over the poles)
    expect(least).toBeLessThan(7.4);
    // out, the wait, and back, by the rules the flight keeps: never over its slow rate, and home in time
    const s = { a: 0, v: 0 }, dt = 1 / 60, clear = least + 0.05;
    let out = true, held = 0, top = 0, homeAt = -1;
    for (let t = 0; t < clear + 2; t += dt) {
      if (s.a === deg && s.v === 0) held += dt;
      if (out && (held >= hold || !lapOut(s.a, s.v, clear - t, LOOK_RATE, LOOK_EASE))) out = false;
      turnStep(s, out ? deg : 0, LOOK_RATE, LOOK_RATE / LOOK_EASE, dt);
      top = Math.max(top, Math.abs(s.v));
      if (!out && s.a === 0 && s.v === 0 && homeAt < 0) homeAt = t + dt;
    }
    expect(held).toBeGreaterThan(hold - 0.1); expect(top).toBeLessThanOrEqual(LOOK_RATE + 1e-9);
    expect(homeAt).toBeGreaterThan(0); expect(homeAt).toBeLessThanOrEqual(clear - LAP_LEAD + 0.05);
    // called off from its reach it is home in under half a second, and at nothing like a twirl
    const q = { a: 12, v: 0 };
    let t = 0, fast = 0;
    for (; t < 5 && (q.a !== 0 || q.v !== 0); t += dt) { turnStep(q, 0, LOOK_QUICK, LOOK_QUICK_ACC, dt); fast = Math.max(fast, Math.abs(q.v)); }
    expect(q).toEqual({ a: 0, v: 0 }); expect(t).toBeLessThan(0.75); expect(fast).toBeLessThanOrEqual(LOOK_QUICK);
    // (and from the widest look the tune allows, in a little over a second)
    const w = { a: 24, v: 0 };
    for (t = 0, fast = 0; t < 5 && (w.a !== 0 || w.v !== 0); t += dt) { turnStep(w, 0, LOOK_QUICK, LOOK_QUICK_ACC, dt); fast = Math.max(fast, Math.abs(w.v)); }
    expect(w).toEqual({ a: 0, v: 0 }); expect(t).toBeLessThan(1.15); expect(fast).toBeLessThanOrEqual(LOOK_QUICK);
    // which way: the nose up the window, the planet to its right, is a turn clockwise; to its left, the other way; and the same whichever way it flies
    expect(lookSide(0, -1, 100, 0)).toBe(1); expect(lookSide(0, -1, -100, 0)).toBe(-1);
    expect(lookSide(1, 0, 0, 100)).toBe(1); expect(lookSide(1, 0, 0, -100)).toBe(-1);
    expect(lookSide(-1, 0, 0, 100)).toBe(-1);
  });

  it('a wider look, or one that waits longer, needs that much more clear view, turns no faster, and is still home in time', () => {
    // (the wait where none is given is the one it always had; a wait under nothing counts as none)
    expect(LOOK_HOLD).toBe(1.6);
    for (const clear of [5, 6.1, 6.3, 8, 12]) { expect(lookBegins(clear, 8)).toBe(lookBegins(clear, 8, LOOK_HOLD)); expect(lookBegins(clear, 8, -3)).toBe(lookBegins(clear, 8, 0)); }
    let before = 0;
    for (const deg of [8, 14, 18, 22, 24]) for (const hold of [0, 1.6, 2.4, 4]) {
      const least = 2 * turnTime(deg, LOOK_RATE, LOOK_RATE / LOOK_EASE) + hold + LAP_SLACK + LAP_LEAD;
      expect(lookBegins(least - 0.05, deg, hold)).toBe(false); expect(lookBegins(least + 0.05, deg, hold)).toBe(true);
      if (hold === 0) { expect(least).toBeGreaterThan(before); before = least; }
      // out, the wait, and back by the flight's rules, in the shortest view it may begin in
      const s = { a: 0, v: 0 }, dt = 1 / 60, clear = least + 0.05;
      let out = true, held = 0, top = 0, homeAt = -1, reach = 0;
      for (let t = 0; t < clear + 2; t += dt) {
        if (s.a === deg && s.v === 0) held += dt;
        if (out && ((held > 0 && held >= hold) || !lapOut(s.a, s.v, clear - t, LOOK_RATE, LOOK_EASE))) out = false;
        turnStep(s, out ? deg : 0, LOOK_RATE, LOOK_RATE / LOOK_EASE, dt);
        top = Math.max(top, Math.abs(s.v)); reach = Math.max(reach, s.a);
        if (!out && s.a === 0 && s.v === 0 && homeAt < 0) homeAt = t + dt;
      }
      // (all the way out whatever the wait: with none it turns back the step after it is there)
      expect(reach).toBe(deg);
      expect(held).toBeGreaterThan(hold - 0.1); expect(held).toBeLessThan(hold + 0.1);
      expect(top).toBeLessThanOrEqual(LOOK_RATE + 1e-9);
      expect(homeAt).toBeGreaterThan(0); expect(homeAt).toBeLessThanOrEqual(clear - LAP_LEAD + 0.05);
    }
    // (the views the demo has: 7.2 s on the first orbit takes a look of 8 deg with its wait and not one of 18; 9.5 s after the turn takes 22)
    expect(lookBegins(7.2, 8, 1.6)).toBe(true); expect(lookBegins(7.2, 18, 1.6)).toBe(false); expect(lookBegins(9.5, 22, 1.6)).toBe(true);
  });

  it('the far meteor is let off only with nothing going on for a while, before and after', () => {
    expect(lullClear(10, 10, 10)).toBe(true);
    expect(lullClear(9.9, 60, 10)).toBe(false);
    expect(lullClear(60, 9.9, 10)).toBe(false);
    expect(lullClear(60, Infinity, 10)).toBe(true);
  });
});

describe("a world's own small act", () => {
  const ACTS: WorldAct[] = ['tip', 'storm', 'sweep'], DT = 1 / 60;

  it("holds the ship's salvage off while it plays and for WORLD_ACT_CLEAR s after it", () => {
    let held = worldActHold(0, true, DT);
    expect(held).toBe(WORLD_ACT_CLEAR);
    for (let s = 1; s < WORLD_ACT_CLEAR; s++) held = worldActHold(held, false, 1);
    expect(held).toBeGreaterThan(0);
    expect(worldActHold(held, false, 1)).toBe(0);
    expect(worldActHold(0, false, 1)).toBe(0);
  });
  /** Runs `a` for `s` s with the quiet as given; returns how strong it was at each frame. */
  const play = (a: ReturnType<typeof worldActState>, s: number, o: { kind?: WorldAct; fit?: boolean; ready?: boolean; flight?: number; since?: number; ahead?: number; hull?: number } = {}) => {
    const { kind = 'tip', fit = true, ready = true, flight = 1, since = 30, ahead = 60, hull = 0 } = o;
    return Array.from({ length: Math.round(s / DT) }, () => { worldActStep(a, DT, kind, fit, ready, flight, since, ahead, hull); return a.k; });
  };

  it('eases in, holds and eases out over eight to twelve seconds, at rest at both ends', () => {
    for (const kind of ACTS) {
      const dur = WORLD_ACT_S[kind];
      expect(dur).toBeGreaterThanOrEqual(8); expect(dur).toBeLessThanOrEqual(12);
      expect([worldActAt(0, dur), worldActAt(dur / 2, dur), worldActAt(dur, dur), worldActAt(dur + 1, dur)]).toEqual([0, 1, 0, 0]);
      const k = play(worldActState(), dur + 1, { kind });
      expect(Math.max(...k)).toBe(1); expect(k[k.length - 1]).toBe(0);
      expect(k.filter((v) => v === 1).length * DT).toBeGreaterThan(2);
      for (let i = 1; i < k.length; i++) expect(Math.abs(k[i] - k[i - 1])).toBeLessThan(0.01); // (no jump from one frame to the next)
      expect(k[0]).toBeLessThan(0.001);
    }
  });

  it('plays once a flight, and again on the next one', () => {
    const a = worldActState();
    expect(Math.max(...play(a, 15))).toBe(1);
    expect(Math.max(...play(a, 60))).toBe(0);
    expect(Math.max(...play(a, 15, { flight: 2 }))).toBe(1);
  });

  it('stays the one act of a flight whose landing is called off: only a liftoff begins another', () => {
    const a = worldActState(), CALLED_OFF = -1e9;
    let flight = lullFlight(0, 5000, 5016); // (the liftoff at 5000)
    expect(Math.max(...play(a, 15, { flight }))).toBe(1);
    flight = lullFlight(flight, CALLED_OFF, 90000); // (called home, and a scroll mid-landing)
    expect(Math.max(...play(a, 60, { flight }))).toBe(0);
    flight = lullFlight(flight, CALLED_OFF, 150000); // (and once more)
    expect(Math.max(...play(a, 60, { flight }))).toBe(0);
    flight = lullFlight(flight, 200000, 200016); // (landed, and off again)
    expect(Math.max(...play(a, 15, { flight }))).toBe(1);
  });

  it("does not begin for ten seconds after the ship's roll or look", () => {
    const a = worldActState();
    let hull = worldActHold(0, true, DT); // (the hull turned)
    expect(Math.max(...play(a, 3, { hull }))).toBe(0);
    for (let s = 1; s < WORLD_ACT_CLEAR; s++) { hull = worldActHold(hull, false, 1); expect(Math.max(...play(a, 0.5, { hull }))).toBe(0); }
    hull = worldActHold(hull, false, 1);
    expect(Math.max(...play(a, 15, { hull }))).toBe(1);
  });

  it('has the ship begin no roll or look while it plays, nor for ten seconds after', () => {
    const a = worldActState();
    let held = 0;
    expect(lapMoveMay(held)).toBe(true);
    const frame = () => { worldActStep(a, DT, 'tip', true, true, 1, 30, 60, 0); held = worldActHold(held, a.s >= 0, DT); };
    frame();
    while (a.s >= 0) { expect(lapMoveMay(held)).toBe(false); frame(); }
    for (let s = 0; s < WORLD_ACT_CLEAR - 0.5; s += DT) { frame(); expect(lapMoveMay(held)).toBe(false); }
    for (let s = 0; s < 1; s += DT) frame();
    expect(lapMoveMay(held)).toBe(true);
  });

  it('keeps ten seconds from any other act, before and after', () => {
    const dur = WORLD_ACT_S.tip;
    expect(WORLD_ACT_CLEAR).toBe(10);
    expect(worldActMay(10, dur + 10, dur)).toBe(true);
    expect(worldActMay(9.9, 60, dur)).toBe(false);
    expect(worldActMay(60, dur + 9.9, dur)).toBe(false);
    expect(Math.max(...play(worldActState(), 5, { since: 9 }))).toBe(0);
    expect(Math.max(...play(worldActState(), 5, { ahead: dur + 9 }))).toBe(0);
  });

  it('does not begin on a world with none, out of sight, or at the wrong moment', () => {
    const a = worldActState();
    for (const o of [{ fit: false }, { ready: false }]) expect(Math.max(...play(a, 3, o))).toBe(0);
    worldActStep(a, DT, undefined, true, true, 1, 30, 60, 0);
    expect([a.s, a.had]).toEqual([-1, -1]); // (and its flight is not spent)
  });

  it('called off, it eases away from where it is and is gone, with no jump', () => {
    for (const how of [{ since: 0 }, { fit: false }]) {
      for (const at of [2, 5.5]) { // (still coming up, and held)
        const a = worldActState(), before = play(a, at), after = play(a, WORLD_ACT_LET + 0.5, how);
        const k = [...before, ...after];
        for (let i = 1; i < k.length; i++) expect(Math.abs(k[i] - k[i - 1])).toBeLessThan(0.02);
        expect(after[after.length - 1]).toBe(0);
        expect(a.s).toBe(-1);
        expect(Math.max(...play(a, 15))).toBe(0); // (that was its one)
      }
    }
  });

  it('a tip holds the wobble back while it has the ring, so it opens again to an open ring, and only begins with the ring open', () => {
    // (where it may begin, the ring is at least as open as at its rest, and it is no less open than that when the tip is over)
    const opening = (t: number) => PREC_DEG * Math.sin((2 * Math.PI * t) / PREC_T);
    for (let t = 0; t < 2 * PREC_T; t += 0.05) {
      if (!wobbleOpen(t)) continue;
      expect(opening(t)).toBeGreaterThanOrEqual(-1e-9);
      const a = worldActState();
      play(a, WORLD_ACT_S.tip + 0.5);
      expect(opening(t + WORLD_ACT_S.tip - a.lag)).toBeGreaterThanOrEqual(0);
    }
    const s = worldActState();
    play(s, 20, { kind: 'storm' });
    expect(s.lag).toBe(0);
  });
});
