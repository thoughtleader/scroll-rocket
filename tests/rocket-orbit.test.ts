import { describe, expect, it } from 'vitest';
import { createOrbit, orbitJoin, orbitLeaves, orbitMove, orbitPoint, orbitStart, orbitTall } from '../src/core/orbit';

const X = 1449, Y = 300, R = 46, H = 1 / 240, TOP = 210;
/** Joined at the planet, exactly on the orbit. */
function joined(r = R) {
  const o = createOrbit(), p = orbitJoin(r);
  orbitStart(o, { x: X + p.x, y: Y + p.y, vx: p.vx, vy: p.vy }, r);
  return o;
}
const rnd = (() => { let i = 0; return () => [0.1, 0.9, 0.2, 0.3, 0.8, 0.5][i++ % 6]; })();
/** Out of sight: past the window's edge, or behind the planet. */
const hidden = (z: number, s: { x: number; y: number }, r = R) => s.x > 1444 || (z < 0 && Math.hypot(s.x - X, s.y - Y) < r);

describe('the ship round the planet', () => {
  it('comes in at the left, up of the middle, goes behind, and comes back low from right to left', () => {
    const o = joined(), p0 = orbitJoin(R);
    expect(p0.x).toBeLessThan(-1.5 * R); expect(p0.y).toBeLessThan(0); expect(p0.vx).toBeGreaterThan(0);
    const back = orbitPoint({ ...o, th: 1.5 * Math.PI }, R, 1), front = orbitPoint({ ...o, th: 0.5 * Math.PI }, R, 1);
    expect(back.z).toBeLessThan(-R); expect(back.vx).toBeGreaterThan(0); expect(back.y).toBeLessThan(0);
    expect(front.z).toBeGreaterThan(R); expect(front.vx).toBeLessThan(0); expect(front.y).toBeGreaterThan(0);
    const s = orbitMove(o, H, X, Y, R, TOP);
    expect(Math.hypot(s.x - X - p0.x, s.y - Y - p0.y)).toBeLessThan(1);
  });

  it('comes in at speed, turns tail first in view, and is down to its slow pace after two burns there', () => {
    const o = joined(), burns: number[] = [];
    let lit = false, back = 0, one = 0;
    expect(o.pace).toBeGreaterThan(1.8);
    for (let t = 0; t < 20; t += H) {
      const was = o.pace, s = orbitMove(o, H, X, Y, R, TOP, rnd);
      if (o.pace < was && !lit) { burns.push(t); expect(hidden(o.z, s)).toBe(false); expect(o.flip).toBeGreaterThan(0.85); }
      lit = o.pace < was;
      if (!one && o.pass === 1) one = t;
      if (!back && o.pace === 1 && o.flip === 0) back = t;
    }
    expect(burns.length).toBe(2); expect(one).toBeLessThan(5); expect(back).toBeGreaterThan(0); expect(back).toBeLessThan(15);
  });

  it.each([[46, 'at the top of the page'], [78, 'at its foot']])('planet radius %i, %s: in sight nearly all the time, never gone for long, and over the poles in the end', (r) => {
    const o = joined(r);
    let gone = 0, most = 0, seen = 0, n = 0, last = orbitMove(o, H, X, Y, r, TOP, rnd), jump = 0;
    for (let t = 0; t < 110; t += H) {
      const s = orbitMove(o, H, X, Y, r, TOP, rnd), hid = hidden(o.z, s, r);
      gone = hid ? gone + H : 0; most = Math.max(most, gone); n++; if (!hid) seen++;
      if (!hid) jump = Math.max(jump, Math.hypot(s.x - last.x, s.y - last.y));
      last = s;
      expect(s.x).toBeGreaterThan(X - 215);
    }
    expect(seen / n).toBeGreaterThan(0.75); expect(most).toBeLessThan(2.6); expect(jump).toBeLessThan(2);
    expect(o.ax).toBeGreaterThan(75); expect(o.pass).toBeGreaterThan(5);
  });

  it.each([[600, 'a long way down'], [40, 'a little']])('the planet moved %i px: the orbit follows at the ship’s own pace and settles on it', (by) => {
    const o = joined();
    let fast = 0, over = 0;
    for (let t = 0; t < 9; t += H) { orbitMove(o, H, X, Y + by, R, TOP); fast = Math.max(fast, Math.hypot(o.cvx, o.cvy)); over = Math.max(over, o.cy - (Y + by)); }
    expect(fast).toBeLessThanOrEqual(TOP + 1); expect(over).toBeLessThan(6);
    expect(Math.abs(o.cy - Y - by)).toBeLessThan(1); expect(o.thrust).toBeLessThan(1.01);
  });

  it('leaves for home only in view, and from anywhere on its orbit is soon there when asked', () => {
    for (let from = 0; from < 40; from += 2.7) {
      const o = joined();
      let x = X, t = 0;
      for (; t < from; t += H) x = orbitMove(o, H, X, Y, R, TOP, rnd).x;
      o.hurry = true;
      for (t = 0; t < 6 && !orbitLeaves(o, x, R, 1440); t += H) x = orbitMove(o, H, X, Y, R, TOP, rnd).x;
      expect(t).toBeLessThan(2.6); expect(x).toBeLessThan(1420);
    }
  });

  it('is a little bigger than it was, and no giant at the foot of the page', () => {
    expect(orbitTall(46)).toBeGreaterThan(23); expect(orbitTall(46)).toBeLessThan(32); expect(orbitTall(78, 150)).toBeLessThan(46);
  });
});
