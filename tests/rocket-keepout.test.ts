import { describe, expect, it } from 'vitest';
import { type Orbit, createOrbit, orbitDrop, orbitJoin, orbitMove, orbitRests, orbitStart, orbitTall } from '../src/core/orbit';

/**
 * The ship in orbit and the corner button. The planet's track used to end where the planet itself was clear of the button and the stack on it; the ship's
 * orbit up over the poles comes most of a radius lower than the planet, and at the end of a page it was drawn over the button. The track now also ends
 * where the lowest of the ship's orbits stays clear (core/orbit orbitRests). The windows here are laid out as the demo's are: the button 64 by 42 px, 8 px
 * from the right edge and 16 from the bottom, the planet 92 px across with 40% of it in view, 1.7 times that at the end of the page (never over 15% of the window).
 */
const H = 1 / 120, TOP = 210, CLEAR = 6, STAND = 57;
const WINDOWS = [[1024, 700], [1280, 800], [1440, 900], [2560, 1440]] as const;
/** The window's button, and its planet at the end of the page: where its middle is, its radius there, and the most that swells to. */
function corner(w: number, h: number) {
  const pill = { l: w - 72, t: h - 58, r: w - 8, b: h - 16 }, appr = Math.min(1.7, (0.15 * w) / 92), r = 46 * appr, most = r * (1 + 1.7 * 0.03);
  return { pill, r, most, cx: w - 92 * 0.4 + 46 + (1 - appr) * (92 * 0.4 - 46), was: pill.t - 8 - STAND - r };
}
/** A run of numbers that is the same each time: the orbits it picks are not left to chance. */
const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
/** How far a point is from a box, px (0 inside it). */
const off = (x: number, y: number, b: { l: number; t: number; r: number; b: number }) => Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b));
function joined(x: number, y: number, r: number): Orbit {
  const o = createOrbit(), p = orbitJoin(r);
  orbitStart(o, { x: x + p.x, y: y + p.y, vx: p.vx, vy: p.vy }, r);
  return o;
}
/**
 * Laps round a planet at (cx, `y(t)`), from the way in through both turns up over the poles and several orbits there: the least room between the ship (half its
 * length every way, as when it stands upright) and the button, the lowest it came under the planet, the fastest it went, and the widest it turned on the screen.
 */
function laps(w: number, h: number, y: (t: number) => number, seed: number, seconds = 300, at = 0) {
  const c = corner(w, h), rnd = dice(seed);
  if (at) c.r = c.most = at; // (round a planet of one radius, where a test asks for it)
  const o = joined(c.cx, y(0), c.r);
  let room = Infinity, low = 0, fast = 0, ax = 0;
  for (let t = 0; t < seconds; t += H) {
    // (the planet swells and settles slowly, all the way to its most)
    const r = c.r + (c.most - c.r) * Math.sin(t / 7), s = orbitMove(o, H, c.cx, y(t), r, TOP, rnd), half = orbitTall(r, o.z) / 2;
    room = Math.min(room, off(s.x, s.y, c.pill) - half); low = Math.max(low, s.y - o.cy + half); fast = Math.max(fast, Math.hypot(s.vx, s.vy)); ax = Math.max(ax, o.ax);
  }
  return { room, low, fast, ax };
}

describe('the ship in orbit stays out of the corner button', () => {
  it('comes no lower under its planet than the track is told, on any orbit it takes', () => {
    for (const r of [46, 64, 78.2, 82.2]) {
      const drop = orbitDrop(r);
      let low = 0;
      for (const seed of [3, 71, 1234]) low = Math.max(low, laps(1440, 900, () => 400, seed, 300, r).low);
      // (measured round a planet of that radius at most: the track's measure is the worst of them, and no more than a few px over what is flown)
      expect(low).toBeLessThanOrEqual(drop + 0.01);
      if (r >= 78) expect(low).toBeGreaterThan(drop - 12);
    }
    // nearly two radii under a planet as big as the demo's is at the end of a page: far lower than the planet's own edge
    expect(orbitDrop(78.2)).toBeGreaterThan(1.8 * 78.2);
  });

  it('never crosses the button at the end of the page, in windows from 1024 by 700 to 2560 by 1440', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h), now = Math.min(c.was, orbitRests(c.pill.t, c.most, CLEAR));
      // (the track ends higher than it did, by a few tens of px and no more)
      expect(c.was - now).toBeGreaterThan(5); expect(c.was - now).toBeLessThan(45);
      for (const seed of [3, 71, 1234]) {
        const kept = laps(w, h, () => now, seed);
        expect(kept.ax).toBeGreaterThan(80); // (it did go up over the poles)
        expect(kept.room).toBeGreaterThanOrEqual(CLEAR - 0.01);
      }
    }
  });

  it('did cross it where the track ended as it used to: the fault this keeps away', () => {
    const c = corner(1280, 800);
    let room = Infinity;
    for (const seed of [3, 71, 1234]) room = Math.min(room, laps(1280, 800, () => c.was, seed).room);
    expect(room).toBeLessThan(0);
  });

  it('stays out of it on a short page, where one scroll takes the planet from the top of its track to the end', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h), now = Math.min(c.was, orbitRests(c.pill.t, c.most, CLEAR)), top = 66 + c.r;
      // up over the poles at the top, then down to the end in under half a second, back up, and down again: the orbit follows its planet and does not overshoot it
      const y = (t: number) => { const u = (t - 150) % 40; return t < 150 || u > 20 ? top : top + (now - top) * Math.min(1, u / 0.4) ** 2; };
      for (const seed of [3, 71]) expect(laps(w, h, y, seed).room).toBeGreaterThanOrEqual(CLEAR - 3);
    }
  });

  it('changes nothing about how fast the ship goes: the same orbit, a little higher', () => {
    const c = corner(1280, 800), now = Math.min(c.was, orbitRests(c.pill.t, c.most, CLEAR));
    expect(laps(1280, 800, () => now, 71).fast).toBeCloseTo(laps(1280, 800, () => c.was, 71).fast, 9);
  });
});
