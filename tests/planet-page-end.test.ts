import { describe, expect, it } from 'vitest';
import { type Box, boxGap } from '../src/core/keepout';
import { type MarkTrack, markAppr, markY } from '../src/core/marks';
import { MOONS, type MoonSpot, type MoonView, moonEase, moonSpot } from '../src/core/moons';
import { orbitRests } from '../src/core/orbit';
import { PAGE_END, farPadPlace, readPageEnd } from '../src/core/tune';
import { moonNightInk } from '../src/planet3d';

/**
 * The planet at the end of a page, where its night is widest and it rests beside the corner button: the three values a host may set there, the moons' night
 * side, which is never paler than the planet's own, and the far pad's place over the button, which the moons' orbits keep clear of as they do of the button.
 * The windows are laid out as tests/rocket-button has them (the button 64 by 42 px, 8 px from the right edge and 16 from the bottom; the planet 92 px across,
 * 1.7 times that at the end of the page), with the stack's room over the button and the size the pad is seen at from far off as the stylesheet ships them.
 */
const WINDOWS = [[1024, 700], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440]] as const;
const STAND = 57, FAR = 0.55, ORBIT_CLEAR = 6, CLEAR = 6, LEAD = 160, CAM = 620, SWELL = 0.051, SWAY = 5.1;

type Corner = { w: number; h: number; pill: Box; pad: Box; track: MarkTrack };
function corner(w: number, h: number, keep = PAGE_END.padKeep): Corner {
  const pill = { l: w - 72, t: h - 58, r: w - 8, b: h - 16 }, cap = (0.15 * w) / 92, most = 46 * Math.min(1.7, cap) * (1 + 1.7 * 0.03);
  return { w, h, pill, pad: farPadPlace(pill, STAND, FAR, keep, { l: 0, t: 0, r: 0, b: 0 }), track: { r: 46, bottom: pill.t - 8 - STAND, rest: orbitRests(pill.t, most, ORBIT_CLEAR), appr: true, far: 1, near: 1.7, curve: 0.5, cap } };
}
/** The planet with the page at scroll progress `p`, as the moons are placed from it, swollen and swayed as far as it goes. */
function planet(c: Corner, p: number, swell = 0, sway = 0): MoonView {
  const a = markAppr(p, c.track), sc = a * (1 + SWELL * swell);
  return { size: 92, orbitIn: 60, orbitOut: 92, tilt: 26, moonSize: 9, k: 1, gl: true, camD: CAM, zp: CAM * (1 - 1 / sc), appr: a, cx: c.w - 36.8 + 46 + (1 - a) * (36.8 - 46) + SWAY * sway, cy: markY(p, c.track), fit: [1, 1] };
}
const at: MoonSpot = { x: 0, y: 0, r: 0, z: 0, wx: 0, wy: 0, wz: 0, wr: 0 };
/** The least room between each moon's furthest lump and a box over a whole lap, with the fits the view holds. */
function lap(v: MoonView, box: Box, n = 360) {
  return MOONS.map((_, i) => { let room = Infinity; for (let j = 0; j < n; j++) { moonSpot(i, (j * 2 * Math.PI) / n, v, at); room = Math.min(room, boxGap(at.x, at.y, box) - at.r * MOONS[i].reach); } return room; });
}
/** The fits a frame gives the view: the button's alone, or the smaller of the button's and the far pad's. */
function fitted(v: MoonView, c: Corner, pad: boolean) {
  const rest = planet(c, 1);
  v.fit = MOONS.map((_, i) => { const f = moonEase(i, v, rest, c.pill, CLEAR, LEAD); return pad ? Math.min(f, moonEase(i, v, rest, c.pad, CLEAR, LEAD)) : f; });
  return v;
}

describe('the values a host may set for the planet at the end of a page (core/tune)', () => {
  it('reads the three with their shipped values, and 0 for each is the planet as it was', () => {
    const asked: string[] = [];
    expect(readPageEnd((n, d) => { asked.push(n); return d; }, { ...PAGE_END })).toEqual({ dayEdge: 0.6, moonNight: 0.6, padKeep: 1 });
    expect(asked).toEqual(['--target-day-edge', '--target-moon-night', '--target-pad-keep']);
    expect(readPageEnd(() => 0, { ...PAGE_END })).toEqual({ dayEdge: 0, moonNight: 0, padKeep: 0 });
  });
  it('keeps what a host sets inside its range', () => {
    expect(readPageEnd(() => 9, { ...PAGE_END })).toEqual({ dayEdge: 1, moonNight: 1, padKeep: 1.5 });
    expect(readPageEnd(() => -3, { ...PAGE_END })).toEqual({ dayEdge: 0, moonNight: 0, padKeep: 0 });
  });
});

describe('the moons\' night side (planet3d moonNightInk)', () => {
  // how light the moon's colour, the planet's surface and the ink are, as the package ships them; and a colour taken `k` of the way to ink
  const MOON = 0.4986, LIT = 0.8707, INK = 0.1;
  const night = (c: number, k: number) => c + (INK - c) * k;

  it('goes as far toward ink as the planet\'s at 0, about half as far at the shipped 0.6, and less again at 1', () => {
    expect(moonNightInk(0, MOON, LIT, INK, 0.3)).toBe(0.62);
    expect(moonNightInk(0.6, MOON, LIT, INK, 0.3)).toBeCloseTo(0.3, 2);
    expect(moonNightInk(1, MOON, LIT, INK, 0.3)).toBeCloseTo(0.087, 3);
    // (the moon's night, as a grey: from 0.25, near the ship's black, to 0.38)
    expect(night(MOON, 0.62)).toBeCloseTo(0.25, 2);
    expect(night(MOON, moonNightInk(0.6, MOON, LIT, INK, 0.3))).toBeCloseTo(0.38, 2);
  });
  it('is never paler than the planet\'s own night beside it, or than it was: a paler moon keeps the ink that takes', () => {
    const pale = 0.6, dark = 0.5;
    for (const lift of [0, 0.3, 1]) for (const k of [0.3, 0.6, 1]) {
      const m = moonNightInk(k, pale, dark, INK, lift);
      expect(night(pale, m)).toBeLessThanOrEqual(Math.max(night(dark, 0.62 * (1 - lift)), night(pale, 0.62)) + 1e-9);
      expect(m).toBeLessThanOrEqual(0.62);
    }
    // (asked for nearly none, it keeps what the planet's night takes: as dark as the planet's, lightened as it is at the end of a page)
    const m = moonNightInk(1, pale, dark, INK, 0.3);
    expect(m).toBeCloseTo(0.547, 3);
    expect(night(pale, m)).toBeCloseTo(night(dark, 0.62 * 0.7), 9);
  });
});

describe('the far pad\'s place over the corner button', () => {
  it('is the box from the button\'s middle to its right end, as tall as the stack is seen from far off', () => {
    const c = corner(1440, 900);
    expect(c.pad).toEqual({ l: 1400, t: 842 - FAR * STAND, r: 1432, b: 842 });
    // (asked for none of it, the box is the button's top edge and nothing more is kept clear)
    expect(corner(1440, 900, 0).pad).toEqual({ l: 1400, t: 842, r: 1432, b: 842 });
    expect(farPadPlace(c.pill, 0, FAR, 1, { l: 0, t: 0, r: 0, b: 0 }).t).toBe(842);
  });

  it('was crossed: with the button alone kept clear the far moon passes over the pad\'s place at the end of the page, in every window', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h), room = lap(fitted(planet(c, 1), c, false), c.pad);
      expect(room[0]).toBeGreaterThan(80);  // (the near moon never came close)
      expect(room[1]).toBeLessThan(-14);    // (the far one's furthest lump went 14 px and more into the pad's place)
    }
  });

  it('is kept clear of by the moons, a whole lap each, with the planet at rest anywhere down the page, swollen or swayed as it may be', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h), end = markY(1, c.track);
      let least = Infinity, tight = 1, was = 1;
      for (let i = 0; i <= 200; i++) for (const swell of [-1, 1]) for (const sway of [-1, 1]) {
        const v = fitted(planet(c, i / 200, swell, sway), c, true);
        const pad = lap(v, c.pad), btn = lap(v, c.pill);
        expect(Math.min(...pad)).toBeGreaterThanOrEqual(CLEAR);
        expect(Math.min(...btn)).toBeGreaterThanOrEqual(CLEAR);
        // the near moon keeps its whole orbit everywhere, and the far one too until the planet is within the lead of its rest: most of the page
        expect(v.fit[0]).toBe(1);
        if (end - v.cy > LEAD + SWAY) expect(v.fit[1]).toBe(1);
        least = Math.min(least, ...pad); tight = Math.min(tight, v.fit[1]);
        was = Math.min(was, fitted(planet(c, i / 200, swell, sway), c, false).fit[1]);
      }
      // drawn in no farther than it takes: the far moon's orbit to about three fifths, where the button alone took it to about three quarters
      expect(least).toBeLessThan(CLEAR + 3);
      expect(tight).toBeGreaterThan(0.55); expect(tight).toBeLessThan(0.62);
      expect(was).toBeGreaterThan(0.7);
    }
  });

  it('asked for none of it, the moons keep the orbits the button alone gives them', () => {
    for (const [w, h] of WINDOWS) {
      const c = corner(w, h, 0);
      for (const p of [0.5, 0.9, 1]) expect(fitted(planet(c, p), c, true).fit).toEqual(fitted(planet(c, p), c, false).fit);
    }
  });
});
