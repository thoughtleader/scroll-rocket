import { describe, expect, it } from 'vitest';
import { rocks as STONES } from '../src/assets/rocks';
import { fragments } from '../src/assets/wreckage';
import { LEAVE_GATHER, planetLeave, planetSize, planetWay } from '../src/core/arc';
import { type Box, FLASH_REACH, SAT_REACH, SHARD_REACH, boxGap, pathFit, reachOf, shy, stepOut, wayClear } from '../src/core/keepout';
import { clamp, smooth } from '../src/core/math';
import { MOONS, type MoonSpot, type MoonView, moonEase, moonFit, moonSpot } from '../src/core/moons';
import { ORBIT_LAP, createOrbit, orbitJoin, orbitMove, orbitRests, orbitStart } from '../src/core/orbit';
import { PARTS, blow, createSwarm, launch, stepSwarm, throwRock, wreck } from '../src/core/swarm';
import { RING_SPAN, WORLDS } from '../src/core/tune';
import { shardPlan } from '../src/planet3d';
import { type MarkTrack, markAppr, markY } from '../src/core/marks';

/**
 * Nothing that goes round the planet is drawn on the corner button. At the end of a page the planet rests above the button, and the far moon's orbit used to
 * pass right over it: a moon drawn on the Menu button for some four seconds of every lap. The rule: while the planet arrives, rests or leaves, no moon, rock,
 * piece of wreckage, satellite, salvage panel or visitor, nor the planet's ring, is drawn in the button's box or within CLEAR px of it, in windows from 1024
 * by 700 to 2560 by 1440 and wherever the page is scrolled to (so on a short page and a long one alike). Each kind keeps out its own way (core/keepout): a
 * moon's orbit is drawn in (core/moons), the visitor stops beside it, and what is thrown or broken passes behind it.
 * The windows are laid out as the demo's are: the button 64 by 42 px, 8 px from the right edge and 16 from the bottom, the planet 92 px across with 40% of
 * it in view, 1.7 times that at the end of the page (never over 15% of the window), its track ending where core/orbit orbitRests puts it.
 */
const WINDOWS = [[1024, 700], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440]] as const;
/** The room the stack on the button takes and the ship's orbits keep (as tests/rocket-keepout has them), then this rule's own numbers: the margin, the fade, the lead. */
const STAND = 57, ORBIT_CLEAR = 6, CLEAR = 6, FADE = 12, LEAD = 160;
/** The ring's outer edge in planet radii, the camera's distance, how much the planet swells and sways at most, and half the visitor's length. */
const RING = 1.56, CAM = 620, SWELL = 0.051, SWAY = 5.1, HALF = 15;
const H = 1 / 60;

type Corner = { w: number; h: number; pill: Box; track: MarkTrack };
function corner(w: number, h: number): Corner {
  const pill = { l: w - 72, t: h - 58, r: w - 8, b: h - 16 }, cap = (0.15 * w) / 92, most = 46 * Math.min(1.7, cap) * (1 + 1.7 * 0.03);
  return { w, h, pill, track: { r: 46, bottom: pill.t - 8 - STAND, rest: orbitRests(pill.t, most, ORBIT_CLEAR), appr: true, far: 1, near: 1.7, curve: 0.5, cap } };
}
/** The planet with the page at scroll progress `p`, as the moons are placed from it: swollen or shrunk (`swell`, -1 to 1) and swayed (`sway`, -1 to 1) as far as it goes. */
function planet(c: Corner, p: number, swell = 0, sway = 0): MoonView & { sc: number } {
  const a = markAppr(p, c.track), sc = a * (1 + SWELL * swell);
  return { size: 92, orbitIn: 60, orbitOut: 92, tilt: 26, moonSize: 9, k: 1, gl: true, camD: CAM, zp: CAM * (1 - 1 / sc), appr: a, cx: c.w - 36.8 + 46 + (1 - a) * (36.8 - 46) + SWAY * sway, cy: markY(p, c.track), fit: [1, 1], sc };
}
const at: MoonSpot = { x: 0, y: 0, r: 0, z: 0, wx: 0, wy: 0, wz: 0, wr: 0 };
/** The least room between each moon's furthest lump and the button over a whole lap, with the fits the view holds. */
function lap(v: MoonView, pill: Box, n = 360) {
  return MOONS.map((_, i) => { let room = Infinity; for (let j = 0; j < n; j++) { moonSpot(i, (j * 2 * Math.PI) / n, v, at); room = Math.min(room, boxGap(at.x, at.y, pill) - at.r * MOONS[i].reach); } return room; });
}
/** Give the view the fits a frame would (core/moons moonEase), and hand it back. */
function fitted<V extends MoonView>(v: V, c: Corner, lead = LEAD) {
  const rest = planet(c, 1), fit = MOONS.map((_, i) => moonEase(i, v, rest, c.pill, CLEAR, lead));
  v.fit = fit;
  return v;
}
/** A run of numbers that is the same each time. */
const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

describe('the three ways of keeping out (core/keepout)', () => {
  const box = { l: 100, t: 200, r: 164, b: 242 };

  it('shy: whole away from the button, nothing on it or in its margin, never bigger than the room it has, and no step in between', () => {
    expect(shy(20, 100, 8, box, CLEAR, FADE)).toBe(1);
    expect(shy(130, 220, 8, box, CLEAR, FADE)).toBe(0);
    expect(shy(96, 196, 8, box, CLEAR, FADE)).toBe(0); // (in the margin, off the corner)
    for (const r of [2, 6.5, 10.4, 20]) for (const [dx, dy] of [[1, 0], [0, 1], [0.8, 0.6], [-0.6, 0.8]]) {
      let was = -1, cut = 0;
      for (let s = -160; s <= 160; s += 0.25) {
        const x = 132 + dx * s, y = 221 + dy * s, room = boxGap(x, y, box) - CLEAR, drawn = r * shy(x, y, r, box, CLEAR, FADE);
        expect(drawn).toBeLessThanOrEqual(Math.max(0, room) + 1e-9);
        if (room >= Math.max(r, FADE)) expect(drawn).toBe(r);
        if (was >= 0) cut = Math.max(cut, Math.abs(drawn - was));
        was = drawn;
      }
      // a quarter of a px on, it is drawn at most 0.75 px bigger or smaller, the largest of them: it comes and goes evenly
      expect(cut).toBeLessThan(0.75);
    }
  });

  it('stepOut: a place on the button becomes the nearest place beside it, and a place clear of it stays', () => {
    const out = { x: 0, y: 0 }, pad = CLEAR + HALF;
    for (let x = 40; x <= 220; x += 3) for (let y = 140; y <= 300; y += 3) {
      const gap = boxGap(x, y, box);
      stepOut(x, y, box, pad, out);
      expect(boxGap(out.x, out.y, box)).toBeGreaterThanOrEqual(Math.min(gap, pad) - 1e-9);
      const inside = x > box.l - pad && x < box.r + pad && y > box.t - pad && y < box.b + pad;
      if (!inside) expect([out.x, out.y]).toEqual([x, y]);
      else {
        expect(boxGap(out.x, out.y, box)).toBeGreaterThanOrEqual(pad - 1e-9);
        // no farther than the nearest side of the padded box
        expect(Math.hypot(out.x - x, out.y - y)).toBeCloseTo(Math.min(x - (box.l - pad), box.r + pad - x, y - (box.t - pad), box.b + pad - y), 9);
      }
    }
  });

  it('pathFit: a round path keeps as much of itself as reaches the padded box, all of it when that is far, none with its middle on it', () => {
    const n = 720, xs = new Float64Array(n), ys = new Float64Array(n);
    for (let i = 0; i < n; i++) { xs[i] = 100 * Math.cos((i * 2 * Math.PI) / n); ys[i] = 100 * Math.sin((i * 2 * Math.PI) / n); }
    // straight below the middle: its top edge is the first thing met, 60 px down less the pad
    expect(pathFit(xs, ys, n, { l: -30, t: 60, r: 30, b: 100 }, 10)).toBeCloseTo(0.5, 4);
    // down and to the left: its corner is
    expect(pathFit(xs, ys, n, { l: -90, t: 50, r: -40, b: 90 }, 10)).toBeCloseTo(Math.hypot(30, 40) / 100, 4);
    expect(pathFit(xs, ys, n, { l: 150, t: 150, r: 200, b: 200 }, 10)).toBe(1);
    expect(pathFit(xs, ys, n, { l: -5, t: 4, r: 20, b: 30 }, 10)).toBe(0);
    // and it moves evenly as the box does: no step as the first thing met changes from an edge to a corner
    let was = -1;
    for (let x = -200; x <= 200; x += 0.5) {
      const fit = pathFit(xs, ys, n, { l: x, t: 55, r: x + 64, b: 97 }, 10);
      if (was >= 0) expect(Math.abs(fit - was)).toBeLessThan(0.006);
      was = fit;
    }
  });
});

describe('a puff is let off only where its way is clear of the button (core/keepout wayClear: the salute at the page\'s end)', () => {
  const box = { l: 100, t: 200, r: 164, b: 242 };

  it('says of any straight way what walking it says: clear when every place on it is more than the margin from the box', () => {
    const rnd = dice(7);
    let clear = 0, not = 0;
    for (let n = 0; n < 4000; n++) {
      const x0 = 40 + 190 * rnd(), y0 = 130 + 180 * rnd(), ang = 2 * Math.PI * rnd(), far = 40 * rnd(), x1 = x0 + far * Math.cos(ang), y1 = y0 + far * Math.sin(ang), pad = 14 * rnd();
      // walked: the nearest it comes to the box grown by the margin (its corners square, as wayClear has them), in steps of a twentieth of a px
      let least = Infinity;
      for (let k = 0, steps = Math.ceil(far * 20) + 1; k <= steps; k++) {
        const x = x0 + ((x1 - x0) * k) / steps, y = y0 + ((y1 - y0) * k) / steps;
        least = Math.min(least, Math.max(box.l - pad - x, x - box.r - pad, box.t - pad - y, y - box.b - pad));
      }
      if (Math.abs(least) < 0.06) continue; // (too near the edge for the walk to tell)
      expect(wayClear(x0, y0, x1, y1, box, pad)).toBe(least > 0);
      if (least > 0) clear++; else not++;
    }
    expect(clear).toBeGreaterThan(500); expect(not).toBeGreaterThan(500);
  });

  it('holds back a puff blown at the button from a ship that passes over it, and lets off the one blown the other way', () => {
    // the ship 30 px above the button's top (the hull stays above it on every orbit), its puffs 26 px long and 4 in radius, the margin 6
    const x = 132, y = 170, far = 26, pad = CLEAR + 4;
    expect(wayClear(x, y + 5, x, y + 5 + far, box, pad)).toBe(false);
    expect(wayClear(x, y - 5, x, y - 5 - far, box, pad)).toBe(true);
    // and where the salute may begin (40 px and half the ship's length from the box) both go
    expect(wayClear(x, 140 + 5, x, 140 + 5 + far, box, pad)).toBe(true);
    // a way that only passes the box's corner inside the margin is held back too, and one that starts on the button
    expect(wayClear(80, 190, 110, 190, box, pad)).toBe(false);
    expect(wayClear(130, 220, 130, 100, box, pad)).toBe(false);
    // no way at all (a puff of no length) is a place: clear where the place is
    expect(wayClear(50, 50, 50, 50, box, pad)).toBe(true);
    expect(wayClear(130, 195, 130, 195, box, pad)).toBe(false);
  });
});

describe('the moons stay off the corner button', () => {
  it('are reckoned as big as their rocks are: no lump of either reaches past the reach its row gives', () => {
    MOONS.forEach((m) => {
      const plan = shardPlan(m.seed, 8);
      let far = 0;
      plan.geos.forEach((g, k) => {
        const at = g.getAttribute('position');
        for (let j = 0; j < at.count; j++) far = Math.max(far, Math.hypot(at.getX(j) + plan.cents[3 * k], at.getY(j) + plan.cents[3 * k + 1], at.getZ(j) + plan.cents[3 * k + 2]));
      });
      expect(far).toBeLessThanOrEqual(m.reach);
      expect(far).toBeGreaterThan(m.reach - 0.03);
    });
  });
  it('did cross it: the far moon, at the end of the page, in every window (the fault this keeps away)', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h), room = lap(planet(c, 1), c.pill);
      expect(room[0]).toBeGreaterThan(100); // (the near moon never came close)
      expect(room[1]).toBeLessThan(-10);    // (the far one was drawn 10 px and more into the button)
    }
  });

  it('never come within the margin of it with the planet at rest anywhere down the page, swollen or swayed as it may be, a whole lap each', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h), end = markY(1, c.track);
      let least = Infinity, tight = 1;
      for (let i = 0; i <= 200; i++) for (const swell of [-1, 1]) for (const sway of [-1, 1]) {
        const v = fitted(planet(c, i / 200, swell, sway), c), room = lap(v, c.pill);
        expect(Math.min(...room)).toBeGreaterThanOrEqual(CLEAR);
        // the near moon keeps its whole orbit everywhere, and the far one too until the planet is within the lead of its rest: most of the page
        expect(v.fit[0]).toBe(1);
        if (end - v.cy > LEAD + SWAY) expect(v.fit[1]).toBe(1);
        least = Math.min(least, ...room); tight = Math.min(tight, v.fit[1]);
      }
      // drawn in no farther than it takes (the margin, the moon's own size and a px for the bow of its path): to about four fifths, a little under at its most swollen
      expect(least).toBeLessThan(CLEAR + 3);
      expect(tight).toBeGreaterThan(0.7); expect(tight).toBeLessThan(0.82);
    }
  });

  it('nor while the planet arrives: from far off to its place, its moons unfolding as it comes', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h);
      for (const p of [0.5, 0.94, 1]) for (const low of [0, 1]) for (let k = 0.02; k <= 1.0001; k += 0.02) {
        const v = planet(c, p, 1), way = planetWay(k, v.cy, low), vis = planetSize(k);
        v.cx += way.x; v.cy += way.y; v.zp = CAM * (1 - 1 / (v.sc * vis)); v.k = smooth(clamp(2 * k - 1, 0, 1));
        expect(Math.min(...lap(fitted(v, c), c.pill, 180))).toBeGreaterThanOrEqual(CLEAR);
        // the planet and its ring too
        expect(boxGap(v.cx, v.cy, c.pill) - RING * 46 * v.sc * vis).toBeGreaterThanOrEqual(CLEAR);
      }
    }
  });

  it('nor while it leaves: it holds its place and gathers them in, then goes off the way it came', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h);
      for (const p of [0.5, 0.94, 1]) for (let k = 1; k >= 0; k -= 0.02) {
        const v = planet(c, p, 1), off = planetLeave(k, v.cy, 46 * v.sc);
        v.cx += off.x; v.cy += off.y; v.zp = CAM * (1 - 1 / (v.sc * off.size)); v.k = 1 - smooth(clamp((1 - k) / LEAVE_GATHER, 0, 1));
        expect(Math.min(...lap(fitted(v, c), c.pill, 180))).toBeGreaterThanOrEqual(CLEAR);
        expect(boxGap(v.cx, v.cy, c.pill) - RING * 46 * v.sc * off.size).toBeGreaterThanOrEqual(CLEAR);
      }
    }
  });

  it('are drawn in evenly as the planet comes down to its rest: no step, and never quicker than the planet itself moves', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h), end = markY(1, c.track), top = markY(0, c.track);
      let was = 1, wasY = top, most = 0, late = 0, wasLate = 1;
      // (a quarter of a px of the planet's way at a time, the whole track: a short page takes it in one scroll, a long one in many)
      for (let y = top; y <= end; y += 0.25) {
        const p = (y - top) / (end - top), v = planet(c, p), fit = fitted(v, c).fit[1], bare = moonFit(1, planet(c, p), c.pill, CLEAR);
        // how far the moon moves toward the planet for each px the planet moves, at the far end of its orbit (CAP1, 110 px at this size and nearness)
        const reach = 110 * (92 / 64) * v.appr;
        most = Math.max(most, (Math.abs(fit - was) * reach) / (v.cy - wasY || 1)); late = Math.max(late, (Math.abs(bare - wasLate) * reach) / (v.cy - wasY || 1));
        expect(fit).toBeLessThanOrEqual(bare + 1e-12); // (led up to, and the exact fit still the limit)
        expect(fit).toBeLessThanOrEqual(1);            // (a smaller orbit at the same turn: the moon never goes round faster for it)
        was = fit; wasLate = bare; wasY = v.cy;
      }
      // it moves in at well under the planet's own pace; left to the last moment it would come in faster than the planet moves
      expect(most).toBeLessThan(0.75);
      expect(late).toBeGreaterThan(1.2);
    }
  });
});

describe('the planet and its ring stay off the corner button', () => {
  it('at rest anywhere down the page, at its biggest', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h);
      for (let i = 0; i <= 200; i++) {
        const v = planet(c, i / 200, 1, -1);
        expect(boxGap(v.cx, v.cy, c.pill) - RING * 46 * v.sc).toBeGreaterThanOrEqual(CLEAR + 30);
      }
    }
  });
});

/**
 * The ship round the planet at the end of the page (at its biggest), from the way in through its turns up over the poles. `each` gets every step: the planet's
 * middle and radius, the ship's place from it and the orbit it is on.
 */
type Flight = { cx: number; cy: number; r: number; ship: { x: number; y: number; z: number }; lie: { far: number; inc: number; ax: number; th: number }; n: number; pass: number };
function flight(c: Corner, seed: number, each: (f: Flight) => void, seconds = 330) {
  const v = planet(c, 1, 1), r = 46 * v.sc, rnd = dice(seed), o = createOrbit(), j = orbitJoin(r);
  const f: Flight = { cx: v.cx, cy: v.cy, r, ship: { x: 0, y: 0, z: 0 }, lie: { far: 0, inc: 0, ax: 0, th: 0 }, n: 0, pass: 0 };
  orbitStart(o, { x: v.cx + j.x, y: v.cy + j.y, vx: j.vx, vy: j.vy }, r);
  for (let n = 0; n < seconds / H; n++) {
    const s = orbitMove(o, H, v.cx, v.cy, r, 210, rnd);
    f.ship.x = s.x - v.cx; f.ship.y = s.y - v.cy; f.ship.z = o.z; f.lie.far = o.far; f.lie.inc = o.inc; f.lie.ax = o.ax; f.lie.th = o.th; f.n = n; f.pass = o.pass;
    each(f);
  }
}
/** Now and then on such a flight (every 31 s once it has settled): a train of four satellites let out on the ship's orbit, as the ship lets them out. */
function trains(c: Corner, seed: number, each: (sw: ReturnType<typeof createSwarm>, f: Flight) => void) {
  let n = 0, polar = 0;
  flight(c, seed, (f) => {
    if (f.n % Math.round(31 / H) !== 0 || f.pass < 2) return;
    const sw = createSwarm(dice(f.n + 1));
    for (let k = 4; k > 0; k--) launch(sw, f.lie, f.ship, f.r, k * (ORBIT_LAP / 5));
    n++; if (f.lie.ax > 80) polar++;
    each(sw, f);
  });
  // (several trains, on orbits in the ring's plane and up over the poles both)
  expect(n).toBeGreaterThan(5); expect(polar).toBeGreaterThan(0);
}
const SWARM_WINDOWS = [[1024, 700], [1440, 900], [2560, 1440]] as const;
/** As sats3d draws them: a rock's radius, how far each stone and each piece that shows what broke reaches from its middle, how long a piece takes to burn away, and the rocks' flight times. */
const ROCK = 6.5, ROCK_REACH = STONES.map((k) => reachOf(k.positions)), PART_REACH = PARTS.map((name) => reachOf(fragments[name].positions)), BURN = 8, ROCK_TIME = [4.2, 5.4];

describe('every world of the planet (core/tune WORLDS: a planet of its own for each page) keeps the same corner', () => {
  it('gives the corner no more to keep clear than the first: its ring ends inside the circle this file reckons with, and its moons are the same two or the near one alone', () => {
    expect(RING_SPAN[1]).toBe(RING);
    for (const w of WORLDS) {
      for (const [from, to] of w.ring) { expect(from).toBeGreaterThanOrEqual(RING_SPAN[0]); expect(to).toBeLessThanOrEqual(RING); }
      expect([1, 2]).toContain(w.moons);
      // (a ring opened `tilt` degrees reaches 1.56 sin(tilt) radii below the planet's middle: less than the body itself, so the circle above is the most of it)
      expect(RING * Math.sin(((w.tilt ?? 45) * Math.PI) / 180)).toBeLessThan(RING);
    }
  });

  it('keeps the moons a world has off the button a whole lap, the planet at rest, coming to its rest and on its way in from far off, in every window', () => {
    for (const w of WORLDS) for (const [W, H] of WINDOWS) {
      const c = corner(W, H), rest = planet(c, 1);
      // as the frame does it (ScrollTarget): a fit for each moon the world has, and the whole orbit for one it has not, which is not drawn
      const frame = (v: MoonView) => { v.fit = MOONS.map((_, i) => (i < w.moons ? moonEase(i, v, rest, c.pill, CLEAR, LEAD) : 1)); return lap(v, c.pill); };
      for (let i = 0; i <= 40; i++) {
        const room = frame(planet(c, 0.6 + (0.4 * i) / 40));
        for (let m = 0; m < w.moons; m++) expect(room[m]).toBeGreaterThanOrEqual(CLEAR);
      }
      // a world that comes in at the end of a page (its page opened with the planet out): from far off to its place, its moons unfolding over the second half
      for (let i = 1; i <= 50; i++) {
        const near = i / 50, v = planet(c, 1), way = planetWay(near, v.cy, 0), vis = planetSize(near);
        v.cx += way.x; v.cy += way.y; v.zp = CAM * (1 - 1 / (v.sc * vis)); v.k = smooth(clamp(near * 2 - 1, 0, 1));
        const room = frame(v);
        for (let m = 0; m < w.moons; m++) expect(room[m]).toBeGreaterThanOrEqual(CLEAR);
      }
    }
  });
});

describe('what the ship leaves round the planet stays off the corner button', () => {
  it('satellites: a lap and a half of every train, never near enough to be drawn any smaller', () => {
    for (const [w, h] of SWARM_WINDOWS) {
      const c = corner(w, h);
      let room = Infinity, whole = 1;
      trains(c, 71, (sw, f) => {
        for (let u = 0; u < 1.5 * ORBIT_LAP; u += H) {
          stepSwarm(sw, H, f.r);
          for (const b of sw.sats) {
            if (!b.live) continue;
            const reach = SAT_REACH * Math.min(1, 0.3 + b.age * 1.4), x = f.cx + b.x, y = f.cy + b.y;
            room = Math.min(room, boxGap(x, y, c.pill) - reach); whole = Math.min(whole, shy(x, y, reach, c.pill, CLEAR, FADE));
          }
        }
      });
      expect(room).toBeGreaterThan(CLEAR + FADE);
      expect(whole).toBe(1);
    }
  });

  it('rocks, wreckage and their flashes: from the throw to the last piece burnt away, drawn nowhere in the margin and all but whole', () => {
    for (const [w, h] of SWARM_WINDOWS) {
      const c = corner(w, h);
      let rock = 1, piece = 1, near = Infinity, struck = 0, room = Infinity;
      /** One thing as sats3d draws it: the share of its size it keeps, and the room what is drawn of it has to the button. */
      const drawn = (x: number, y: number, reach: number) => {
        const k = shy(x, y, reach, c.pill, CLEAR, FADE);
        room = Math.min(room, boxGap(x, y, c.pill) - reach * k);
        return k;
      };
      const watch = (sw: ReturnType<typeof createSwarm>, f: Flight, seconds: number) => {
        for (let u = 0; u < seconds; u += H) {
          stepSwarm(sw, H, f.r);
          for (const k of sw.rocks) if (k.live) { rock = Math.min(rock, drawn(f.cx + k.x, f.cy + k.y, ROCK * Math.min(1, 0.2 + k.age * 1.6) * ROCK_REACH[k.shape % STONES.length])); near = Math.min(near, boxGap(f.cx + k.x, f.cy + k.y, c.pill)); }
          sw.pieces.forEach((b, i) => {
            if (!b.live) return;
            const part = b.shape > 0;
            piece = Math.min(piece, drawn(f.cx + b.x, f.cy + b.y, b.size * (part ? 1 : 0.65 + 0.2 * (i % 4)) * Math.min(1, (b.life - b.age) / BURN) * (part ? PART_REACH[b.shape - 1] : SHARD_REACH)));
          });
          // (a flash at its widest: its ring opened all the way, the first strike's bigger again)
          for (const b of sw.bursts) if (b.age < 1) drawn(f.cx + b.x, f.cy + b.y, b.size * (FLASH_REACH + 13) * (1 + 0.45 * clamp(b.hard, 0, 2)));
        }
      };
      trains(c, 71, (sw, f) => {
        for (let u = 0; u < ORBIT_LAP; u += H) stepSwarm(sw, H, f.r);
        // the two rocks come in from the strip's left edge, one high and one low, each for a satellite; the other two satellites are blown up
        const from = { x: c.w - 300 + 6 - f.cx, y: 0, z: 0.8 * f.r };
        for (let q = 0; q < 2; q++) { from.y = Math.min(c.h - 30, Math.max(30, f.cy + (q ? 2.1 : -2.3) * f.r)) - f.cy; expect(throwRock(sw, from, q, ROCK_TIME[q], q)).toBe(true); }
        blow(sw, 2); blow(sw, 3);
        watch(sw, f, 40);
        if (!sw.sats.some((b) => b.live)) struck++;
        // and the ship itself comes apart where it is
        const lost = createSwarm(dice(f.n + 7));
        lost.r = f.r; lost.shipPx = 1.1;
        wreck(lost, f.ship, f.lie);
        watch(lost, f, 30);
      });
      expect(struck).toBeGreaterThan(0); // (the rocks did reach their satellites)
      expect(room).toBeGreaterThanOrEqual(CLEAR - 1e-9);
      // a rock comes by the button's corner on its way in, near enough to be drawn a little smaller for a moment; the pieces keep well above it
      expect(near).toBeLessThan(40);
      expect(rock).toBeGreaterThan(0.6);
      expect(piece).toBe(1);
    }
  });
});

describe('the visitor stays off the corner button', () => {
  it('its stops round a ship low under the planet: one that would be on the button is beside it, the rest are where they were', () => {
    const out = { x: 0, y: 0 }, pad = CLEAR + HALF;
    for (const [w, h] of SWARM_WINDOWS) {
      const c = corner(w, h);
      let on = 0, far = 0, least = Infinity, moved = 0;
      flight(c, 71, (f) => {
        if (f.n % 6) return;
        // (its stops are 24 to 40 px from the ship every way round, and 42 px over it for the beam; it keeps inside the window's right edge)
        for (let a = 0; a <= 12; a++) for (const d of a === 12 ? [42.3] : [24, 40]) {
          const x = Math.min(c.w - HALF, f.cx + f.ship.x + (a === 12 ? -5 : d * Math.cos((a * Math.PI) / 6))), y = Math.max(12, f.cy + f.ship.y + (a === 12 ? -42 : d * Math.sin((a * Math.PI) / 6)));
          const p = c.pill, inside = x > p.l - pad && x < p.r + pad && y > p.t - pad && y < p.b + pad;
          stepOut(x, y, p, pad, out);
          const far_ = Math.hypot(out.x - x, out.y - y);
          if (inside) { on++; far = Math.max(far, far_); least = Math.min(least, boxGap(out.x, out.y, p)); } else moved = Math.max(moved, far_);
        }
      }, 200);
      expect(on).toBeGreaterThan(0);                    // (some stops were on it or in its margin)
      expect(least).toBeGreaterThanOrEqual(pad - 1e-9); // (each of those is now half its length and the margin clear of it)
      expect(far).toBeLessThan(pad + 21.1);             // (and none is moved farther than to the nearest side: the button is 42 px tall)
      expect(moved).toBe(0);                            // (the rest are where they were)
    }
  });
});
