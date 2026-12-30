import { describe, expect, it } from 'vitest';
import { createOrbit, orbitJoin, orbitLeaves, orbitMove, orbitPoint, orbitSettled, orbitStart, orbitTall, orbitTug } from '../src/core/orbit';
import { SCORCH_MAX, scorchStep } from '../src/core/wear';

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

  /** Radians gone round in `secs`, from a settled slow orbit, with the planet's moons at `whirl` times their resting pace. */
  function settledThen(secs: number, whirl: number, each: (o: ReturnType<typeof createOrbit>, t: number) => void = () => {}) {
    const o = joined();
    for (let t = 0; t < 40 && !(orbitSettled(o) && o.burn === 0); t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    expect(orbitSettled(o)).toBe(true);
    let gone = 0, most = 0;
    for (let t = 0; t < secs; t += H) {
      const was = o.th, s = orbitMove(o, H, X, Y, R, TOP, () => 0.99, whirl);
      gone += (o.th - was + 2 * Math.PI) % (2 * Math.PI); most = Math.max(most, Math.hypot(s.vx, s.vy)); each(o, t);
    }
    return { o, gone, most };
  }

  it('goes round quicker while a scroll has the planet spinning, but by less than the moons do, and not at once', () => {
    // a whole lap (the same stretch of the orbit either way, so the paces compare)
    const lap = (whirl: number) => { let at = 0; settledThen(30, whirl, (o, t) => { if (!at && o.age > 0 && t > 1 && (lapGone += 0) >= 0 && (turned(o) >= 2 * Math.PI)) at = t; }); return at; };
    let lapGone = 0, from = -1, sum = 0, last = 0;
    const turned = (o: { th: number }) => { if (from < 0) { from = o.th; last = o.th; sum = 0; } sum += (o.th - last + 2 * Math.PI) % (2 * Math.PI); last = o.th; return sum; };
    const still = lap(1); from = -1;
    const quick = lap(3.4);
    expect(still).toBeGreaterThan(10); expect(quick).toBeLessThan(0.62 * still); expect(quick).toBeGreaterThan(0.42 * still);
    const spun = settledThen(6, 3.4), first = settledThen(0.25, 3.4);
    expect(first.o.quick).toBeLessThan(1.45); expect(spun.o.quick).toBeGreaterThan(1.9); expect(spun.o.quick).toBeLessThan(2.1);
    // and settles back to its own pace when the page is still again
    for (let t = 0; t < 8; t += H) orbitMove(spun.o, H, X, Y, R, TOP, () => 0.99, 1);
    expect(spun.o.quick).toBeLessThan(1.02);
  });

  it('held by a beam it all but stops; it gets away on its engine, and is back at its own pace after', () => {
    const free = settledThen(1.2, 1);
    const held = settledThen(1.2, 1, (o, t) => { if (t === 0) orbitTug(o, -0.6); });
    expect(held.gone).toBeLessThan(0.6 * free.gone); expect(held.o.thrust).toBeLessThan(0.05);
    orbitTug(held.o, 1.3);
    let lit = 0, fast = 0;
    for (let t = 0; t < 1.2; t += H) { orbitMove(held.o, H, X, Y, R, TOP, () => 0.99); lit = Math.max(lit, held.o.thrust); fast = Math.max(fast, held.o.held); }
    expect(lit).toBeGreaterThan(0.9); expect(fast).toBeGreaterThan(1.2);
    orbitTug(held.o, 0);
    for (let t = 0; t < 2; t += H) orbitMove(held.o, H, X, Y, R, TOP, () => 0.99);
    expect(Math.abs(held.o.held)).toBeLessThan(0.01);
  });

  it('a flight home marks the tiles while the heat is on them, one flight’s worth at most', () => {
    let n = 0;
    for (let t = 0; t < 0.5; t += 1 / 60) n = scorchStep(n, 1, 0.8, 1 / 60);
    expect(n).toBeGreaterThan(0.2); expect(n).toBeLessThan(0.5);
    for (let t = 0; t < 3; t += 1 / 60) n = scorchStep(n, 1, 0.8, 1 / 60);
    expect(n).toBe(1); expect(scorchStep(n, 1, 0, 1)).toBe(1); expect(SCORCH_MAX).toBe(3);
  });

  it('is a little bigger than it was, and no giant at the foot of the page', () => {
    expect(orbitTall(46)).toBeGreaterThan(23); expect(orbitTall(46)).toBeLessThan(32); expect(orbitTall(78, 150)).toBeLessThan(46);
  });
});
