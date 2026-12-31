import { describe, expect, it } from 'vitest';
import { createOrbit, orbitJoin, orbitMove, orbitShade, orbitStart } from '../src/core/orbit';
import { createSun, sunStep } from '../src/core/wear';

const X = 1449, Y = 300, R = 46, H = 1 / 240, TOP = 210;
/** Two laps round a planet at the window's right edge: where the ship is (x) each time the staged way out of the shadow begins, and where it ends. */
function exits(right?: number) {
  const o = createOrbit(), p = orbitJoin(R), sun = createSun(), began: number[] = [], ended: number[] = [];
  orbitStart(o, { x: X + p.x, y: Y + p.y, vx: p.vx, vy: p.vy }, R);
  let most = 0, out = false;
  for (let t = 0; t < 16; t += H) {
    const s = orbitMove(o, H, X, Y, R, TOP, () => 0.5), was = sun.ms, raw = orbitShade(o, s.x, s.y, R, right);
    sunStep(sun, raw, H * 1000);
    if (was < 0 && sun.ms >= 0) { began.push(s.x); out = true; }
    // (the last surface is lit, or a quick pass has left the shade behind before that)
    else if (out && (sun.ms >= 340 || sun.ms < 0)) { ended.push(s.x); out = false; }
    if (s.x > 1440) most = Math.max(most, raw);
  }
  return { began, ended, most };
}

describe('the way out of the planet\'s shadow, with the planet at the window\'s edge', () => {
  it('begins past the edge, unseen, when the shade knows of no window', () => {
    const { began } = exits();
    expect(began.length).toBeGreaterThan(0);
    for (const x of began) expect(x).toBeGreaterThan(1440);
  });
  it('lasts until the ship is back inside, and is over a surface at a time in view', () => {
    const { began, ended, most } = exits(1440);
    expect(most).toBe(1);
    expect(began.length).toBeGreaterThan(0); expect(ended.length).toBe(began.length);
    // (all of it inside: a clear view keeps 24 px from the edge; and it has not gone far in by the time the last surface is lit)
    for (const x of began) { expect(x).toBeLessThan(1440 - 20); expect(x).toBeGreaterThan(1440 - 48); }
    for (const x of ended) { expect(x).toBeLessThan(1440 - 24); expect(x).toBeGreaterThan(1440 - 80); }
  });
  it('is as it was where the planet stands well inside the window', () => {
    const far = exits(X + 300), none = exits();
    expect(far.began).toEqual(none.began); expect(far.most).toBe(none.most);
  });
});
