import { describe, expect, it } from 'vitest';
import { PAST, SHIP, SHORT, STAYS, STEPS, blow, commit, createSwarm, dodgeDraw, hunt, launch, letGo, onLine, passGap, stalk, stepSwarm, type Pivot } from '../src/core/swarm';
import { orbitPoint } from '../src/core/orbit';
import { debrisAt, dodge, dodgeDistance } from '../src/assets/dodge';

const R = 46, H = 1 / 60, RAD = 8.16;
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const LIES = [{ far: 3, inc: 24, ax: 17 }, { far: 2.8, inc: 40, ax: 54 }, { far: 2.8, inc: 55, ax: 91 }, { far: 3.1, inc: 62, ax: 102 }];

/**
 * A ship on its orbit lets four satellites out, one is blown apart, and a piece of it is sent at the ship as flight/sats sends it: straight on (`kind` STAYS), or
 * round to the line of the hull and held to its pass, the ship stepping its full step (STEPS) or too short a one (SHORT). `h`: the frame, s. What came of it.
 */
function threat(seed: number, kind: number, h = H, rad = RAD) {
  const rnd = seeded(seed), sw = createSwarm(rnd), lie = { ...LIES[seed % LIES.length], th: 2 + rnd() * 3 };
  const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
  const way: Pivot = { x: 0, y: 0, z: 0, ax: 0, ay: -1 }, mark = { x: 0, y: 0, z: 0, r: rad }, off = { ms: -1, nx: 0, ny: 0, far: 0 };
  const ship = () => {
    orbitPoint(lie, R, 1, P);
    const v = Math.hypot(P.vx, P.vy) || 1, f = off.ms >= 0 ? off.far * debrisAt(dodge.keys, off.ms, 2) : 0;
    way.x = P.x; way.y = P.y; way.z = P.z; way.ax = P.vx / v; way.ay = P.vy / v;
    mark.x = P.x + off.nx * f; mark.y = P.y + off.ny * f; mark.z = P.z;
  };
  const go = (dt: number) => { orbitPoint(lie, R, 1, P); lie.th += P.w * dt; if (off.ms >= 0) off.ms += dt * 1000; ship(); };
  for (let i = 0; i < 4; i++) { ship(); launch(sw, lie, mark, R, (4 - i) * 3); for (let t = 0; t < 1.9; t += H) { go(H); stepSwarm(sw, H, R); } }
  for (let t = 0, T = 6 + rnd() * 6; t < T; t += H) { go(H); stepSwarm(sw, H, R); }
  blow(sw, Math.floor(rnd() * 4));
  for (let t = 0; t < 3; t += H) { go(H); stepSwarm(sw, H, R, [], [], mark, way); }
  const lead = Math.min(dodge.maxRangePx - 4, Math.max(dodge.minRangePx, dodge.minRangeRadii * rad) + 8);
  const res = { out: 'none', held: false, said: 0, least: Infinity, tries: 0, jump: 0, range: 0 };
  for (let t = 0; t < 40 && res.out === 'none'; t += h) {
    go(h);
    if (sw.hunter < 0 && off.ms < 0) { if (kind === STAYS) hunt(sw, mark); else stalk(sw, way, lead, res.tries > 4 ? Infinity : 160, 2 * rad); }
    else if (sw.hunter >= 0 && sw.way.lead && !sw.pass.on) {
      if (onLine(sw, rad)) {
        const far = dodgeDistance(rad, kind === SHORT);
        let side = 0, gap = kind === SHORT ? Infinity : -Infinity;
        for (let s = 1; s >= -1; s -= 2) { const g = passGap(sw, -way.ay * s, way.ax * s, far); if (kind === SHORT ? g < gap : g > gap) { gap = g; side = s; } }
        if ((kind === SHORT ? gap < 0.9 * rad : gap >= 1.5 * rad) && commit(sw)) { off.ms = 0; off.nx = -way.ay * side; off.ny = way.ax * side; off.far = far; res.held = true; res.said = gap; res.range = Math.hypot(sw.way.rx, sw.way.ry); }
      }
      if (!sw.pass.on && sw.hunt > 3.1) { letGo(sw); res.tries++; }
    }
    const n = sw.hunter, p = sw.pieces[n], x = p?.x ?? 0, y = p?.y ?? 0, held = sw.pass.on;
    const struck = stepSwarm(sw, h, R, [], [], mark, way);
    if (held && sw.pass.on) res.least = Math.min(res.least, Math.hypot(p.x - mark.x, p.y - mark.y, p.z - mark.z));
    if (struck & SHIP) res.out = 'hit';
    else if (struck & PAST) { res.out = 'past'; res.jump = Math.hypot(sw.pieces[n].x - x, sw.pieces[n].y - y); }
  }
  return res;
}

describe('the step aside from a piece of wreckage', () => {
  it('is drawn once a cloud: never at chance 0, and never twice running before a ship has been lost', () => {
    let drawn = 0;
    const count = () => { drawn++; return 0; };
    expect(dodgeDraw(count, 0, 0, 0)).toBe(STAYS);
    expect(drawn).toBe(0);
    const rnd = seeded(7), n = [0, 0, 0];
    for (let i = 0; i < 4000; i++) n[dodgeDraw(rnd, 0.6, 0, 0)]++;
    expect(n[STAYS] / 4000).toBeCloseTo(0.4, 1);
    expect(n[SHORT] / 4000).toBeCloseTo(0.6 * dodge.failChance, 1);
    expect(n[STEPS] / 4000).toBeCloseTo(0.6 * (1 - dodge.failChance), 1);
    // it has stepped clear once and no ship has been lost: the next piece strikes, whatever is drawn (and one number is still drawn, so the rest fall as they would)
    for (let i = 0; i < 50; i++) expect(dodgeDraw(rnd, 1, 1, 0)).toBe(STAYS);
    expect(dodgeDraw(count, 1, 1, 0)).toBe(STAYS);
    expect(drawn).toBe(1);
    // once one has been lost it may step clear again
    expect(dodgeDraw(() => 0.5, 1, 1, 1)).toBe(STEPS);
    expect(dodgeDraw(() => 0.1, 1, 0, 0)).toBe(SHORT);
    expect(dodgeDraw(() => 0.99, 0.6, 0, 0)).toBe(STAYS);
  });

  it('saves the ship that steps its full step, and loses the one whose push is too short: the same piece, the same way in', () => {
    let saves = 0, losses = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const full = threat(seed, STEPS), short = threat(seed, SHORT);
      if (full.held) {
        // seen coming from far enough, it goes by through the place the ship left, with room to spare, as it was said to; and let go there it does not jump
        expect(full.out).toBe('past');
        expect(full.range).toBeGreaterThanOrEqual(Math.max(dodge.minRangePx, dodge.minRangeRadii * RAD));
        expect(full.least).toBeGreaterThan(1.5 * RAD);
        expect(full.least).toBeGreaterThan(full.said - 1.5);
        expect(full.jump).toBeLessThan(6);
        saves++;
      }
      if (short.held) { expect(short.out).toBe('hit'); expect(short.said).toBeLessThan(0.9 * RAD); losses++; }
    }
    expect(saves).toBeGreaterThanOrEqual(22);
    expect(losses).toBeGreaterThanOrEqual(22);
  });

  it('is struck every time it does not try, as it was before it could', () => {
    for (let seed = 1; seed <= 24; seed++) expect(threat(seed, STAYS).out).toBe('hit');
  });

  it('ends the same way on slow frames: a short push is still struck, a full step still clears', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const full = threat(seed, STEPS, 0.05), short = threat(seed, SHORT, 0.05);
      if (full.held) expect(full.out).toBe('past');
      if (short.held) expect(short.out).toBe('hit');
    }
  });

  it('strikes a ship that is held to no step at all, and one let go of before its pass is left alone', () => {
    const sw = createSwarm(seeded(3)), way: Pivot = { x: 150, y: 0, z: 0, ax: 0, ay: -1 }, mark = { x: 150, y: 0, z: 0, r: RAD };
    launch(sw, { far: 3.2, inc: 0, ax: 0, th: 0 }, { x: 150, y: -60, z: 0 }, R);
    for (let t = 0; t < 1; t += H) stepSwarm(sw, H, R);
    blow(sw, 0);
    for (let t = 0; t < 1; t += H) stepSwarm(sw, H, R);
    expect(stalk(sw, way, 60)).toBe(true);
    expect(commit(sw)).toBe(false); // (not before it has been watched for two steps)
    let on = false;
    for (let t = 0; t < 3.2 && !on; t += H) { stepSwarm(sw, H, R, [], [], mark, way); on = onLine(sw, RAD); }
    expect(on).toBe(true);
    // with no step the pass goes through the ship's middle; a step of 19 px either way clears it by more than its reach
    expect(passGap(sw, 1, 0, 0)).toBeLessThan(1);
    expect(passGap(sw, 1, 0, 19)).toBeGreaterThan(1.5 * RAD);
    expect(passGap(sw, -1, 0, 19)).toBeGreaterThan(1.5 * RAD);
    const n = sw.hunter, p = sw.pieces[n], x = p.x, y = p.y;
    letGo(sw);
    expect(sw.hunter).toBe(-1);
    stepSwarm(sw, H, R, [], [], null);
    expect(Math.hypot(p.x - x, p.y - y)).toBeLessThan(3);
    // sent again and held to its pass, with the ship staying where it is: struck, at the crossing
    expect(stalk(sw, way, 60)).toBe(true);
    let struck = 0, ms = 0;
    for (let t = 0; t < 8 && !(struck & (SHIP | PAST)); t += H) {
      if (!sw.pass.on && onLine(sw, RAD)) commit(sw);
      struck = stepSwarm(sw, H, R, [], [], mark, way);
      if (sw.pass.on) ms = sw.pass.ms;
    }
    expect(struck & SHIP).toBe(SHIP);
    expect(ms).toBeLessThan(dodge.crossingMs);
    expect(ms).toBeGreaterThan(dodge.minimumWarningMs);
  });
});
