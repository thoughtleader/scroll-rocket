import { describe, expect, it } from 'vitest';
import { PARTS, SATS, SHIP, blow, createSwarm, glintDue, hunt, launch, stepSwarm, throwRock, turnAway, wreck, type Swarm } from '../src/core/swarm';
import { rocks } from '../src/assets/rocks';
import { armKeys, foldKeys, glint, hinges, orientKeys, sample } from '../src/assets/satellite-fold';
import { breakupMs, fragments, moonPieces, satellitePieces, shipPieces, tumbleAngle } from '../src/assets/wreckage';
import { shardPlan } from '../src/planet3d';

const R = 46, H = 1 / 60, LIE = { far: 3, inc: 24, ax: 17, th: 3.4 }, FROM = { x: -110, y: -20, z: 30 };
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const run = (sw: Swarm, secs: number) => { for (let t = 0; t < secs; t += H) stepSwarm(sw, H, R); };
function train(n: number, seed = 1) {
  const sw = createSwarm(seeded(seed));
  for (let i = 0; i < n; i++) { launch(sw, { ...LIE, th: LIE.th + i * 0.2 }, FROM, R); run(sw, 0.5); }
  return sw;
}
const shapes = (sw: Swarm) => sw.pieces.filter((p) => p.live && p.shape > 0).map((p) => PARTS[p.shape - 1]).sort();
const live = (sw: Swarm) => sw.pieces.filter((p) => p.live).length;

describe('what is left shows what broke', () => {
  it('a satellite leaves one panel, one bent panel and its body among its eight pieces, and no more pieces than before', () => {
    const sw = train(2);
    blow(sw, 0);
    expect(live(sw)).toBe(8);
    expect(shapes(sw)).toEqual([...satellitePieces].sort());
    // they turn over slower than the shards, so that they can be read
    const named = sw.pieces.filter((p) => p.live && p.shape > 0), plain = sw.pieces.filter((p) => p.live && !p.shape);
    expect(Math.max(...named.map((p) => p.rate))).toBeLessThan(Math.max(...plain.map((p) => p.rate)));
  });

  it('the ship leaves a fin, two lengths of hull and the porthole ring among its twenty-two, each the size the ship was drawn', () => {
    const sw = createSwarm(seeded());
    sw.r = R; sw.shipPx = 1.3;
    wreck(sw, { x: -90, y: 30, z: 50 }, LIE);
    expect(live(sw)).toBe(22);
    expect(shapes(sw)).toEqual([...shipPieces].sort());
    for (const p of sw.pieces) if (p.live) expect(p.size).toBe(p.shape ? 1.3 : 1.7);
  });

  it('a rock leaves plain stone only', () => {
    const sw = train(3);
    throwRock(sw, { x: -240, y: -100, z: 40 }, 1, 4);
    run(sw, 6);
    expect(sw.pieces.some((p) => p.live && p.kind === 1)).toBe(true);
    for (const p of sw.pieces) if (p.live && p.kind === 1) expect(p.shape).toBe(0);
  });

  it('the pieces are solids of whole triangles, a moon has three stones of three sizes', () => {
    for (const name of [...satellitePieces, ...moonPieces, ...shipPieces]) expect(fragments[name].positions.length % 9).toBe(0);
    const span = (name: (typeof moonPieces)[number]) => { const p = fragments[name].positions; let lo = Infinity, hi = -Infinity; for (let i = 0; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return hi - lo; };
    expect(span('block')).toBeGreaterThan(span('wedge'));
    expect(span('wedge')).toBeGreaterThan(span('chip'));
  });
});

describe('the two rocks', () => {
  it('are the long stone and the two-lobed one, in the order they are thrown', () => {
    const sw = train(4);
    expect(throwRock(sw, { x: -240, y: -100, z: 40 }, 0, 4, 0)).toBe(true);
    expect(throwRock(sw, { x: -240, y: 100, z: 40 }, 1, 5, 1)).toBe(true);
    expect(sw.rocks.map((k) => k.shape)).toEqual([0, 1]);
    // the long one is well over one and a half times as long as it is thick; the other has a neck just past its middle much thinner than either lobe
    const across = (p: Float32Array, lo: number, hi: number) => { let m = 0; for (let i = 0; i < p.length; i += 3) if (p[i] >= lo && p[i] <= hi) m = Math.max(m, Math.hypot(p[i + 1], p[i + 2])); return m; };
    const lance = rocks[0].positions, pair = rocks[1].positions;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < lance.length; i += 3) { lo = Math.min(lo, lance[i]); hi = Math.max(hi, lance[i]); }
    expect(hi - lo).toBeGreaterThan(1.75 * 2 * across(lance, -9, 9));
    expect(across(pair, 0, 0.4)).toBeLessThan(0.6 * Math.min(across(pair, -1, -0.4), across(pair, 0.5, 1)));
    for (const k of rocks) expect(Math.hypot(...k.axis)).toBeCloseTo(1, 3);
  });

  it('flash harder at the first strike only, between the two that met, and not at all harder with the strength at 0', () => {
    const strikes = (hard: number) => {
      const sw = train(6);
      sw.hard = hard;
      throwRock(sw, { x: -240, y: -100, z: 40 }, 1, 4, 0);
      throwRock(sw, { x: -240, y: 100, z: 40 }, 4, 5, 1);
      const seen: number[] = [];
      for (let t = 0; t < 7; t += H) { stepSwarm(sw, H, R); for (const f of sw.bursts) if (f.age === 0 && f.size === 1.3) seen.push(f.hard); }
      return { seen, hits: sw.hits };
    };
    const a = strikes(1);
    expect(a.hits).toBe(2);
    expect(a.seen).toEqual([1, 0]);
    expect(strikes(0).seen).toEqual([0, 0]);
  });
});

describe('a satellite unfolds once it is out', () => {
  it('stays folded until it is clear, is open by 1.1 s, passes level and settles, inside the 1.9 s to the next', () => {
    for (const ms of [0, 250, 650]) expect(sample(foldKeys, ms)).toBe(1);
    expect(sample(foldKeys, 875)).toBeGreaterThan(0.2);
    expect(sample(foldKeys, 875)).toBeLessThan(0.8);
    expect(sample(foldKeys, 1100)).toBeCloseTo(0, 6);
    expect(sample(foldKeys, 1190)).toBeLessThan(0);
    for (const ms of [1500, 1900, 60000]) expect(sample(foldKeys, ms)).toBeCloseTo(0, 6);
    // folded, each panel stands up beside the body; open, it lies out along the bar
    const centre = (h: 0 | 1, fold: number) => { const g = hinges[h], a = g.open + (g.folded - g.open) * fold; return [g.pivot[0] + g.offset[0] * Math.cos(a), g.offset[0] * Math.sin(a)]; };
    expect(centre(0, 1)[0]).toBeCloseTo(-2.8); expect(centre(0, 1)[1]).toBeCloseTo(2.8);
    expect(centre(1, 1)[0]).toBeCloseTo(2.8); expect(centre(1, 1)[1]).toBeCloseTo(2.8);
    expect(centre(0, 0)).toEqual([-5.6, -0]); expect(centre(1, 0)).toEqual([5.6, 0]);
    // the bar is no longer than the gap between the hinges until the panels are nearly down
    expect(sample(armKeys, 900) * 14.4).toBeCloseTo(5.6);
    expect(sample(armKeys, 1100)).toBe(1);
    // it is the way it will lie only after the next has left
    expect(sample(orientKeys, 1500)).toBe(0);
    expect(sample(orientKeys, 2700)).toBe(1);
  });

  it('now and then catches the light: the third out and every fifth after, briefly, and never with it off', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].filter((n) => glintDue(n, 5))).toEqual([3, 8, 13]);
    expect([1, 2, 3, 4].filter((n) => glintDue(n, 1))).toEqual([1, 2, 3, 4]);
    for (let n = 1; n < 40; n++) expect(glintDue(n, 0)).toBe(false);
    expect(glint.endMs - glint.armMs).toBeLessThan(150);
    expect(sample(glint.keys, glint.peakMs)).toBeCloseTo(0.76);
    expect(sample(glint.keys, glint.armMs)).toBe(0);
    expect(sample(glint.keys, glint.endMs + 1)).toBe(0);
    const sw = createSwarm(seeded());
    const i = launch(sw, LIE, FROM, R);
    sw.sats[i].glint = true;
    sw.sats[i].live = false;
    expect(sw.sats[launch(sw, LIE, FROM, R)].glint).toBe(false);
  });
});

describe('the ship is struck, turns, and comes apart', () => {
  it('turns for about a fifth of a second, faster as it goes, by the pack\'s table', () => {
    expect(breakupMs).toBeGreaterThanOrEqual(150);
    expect(breakupMs).toBeLessThanOrEqual(250);
    expect([1, 2, 3].map((c) => tumbleAngle(0, c as 1 | 2 | 3))).toEqual([0, 0, 0]);
    expect([1, 2, 3].map((c) => tumbleAngle(breakupMs, c as 1 | 2 | 3))).toEqual([67, 21, 47]);
    expect(tumbleAngle(40, 1)).toBeCloseTo(7.5);
    expect(tumbleAngle(9999, 1)).toBe(67);
    expect(tumbleAngle(-5, 1)).toBe(0);
  });

  it('swings its nose away from the side the piece came in on, and the swarm says which side that was', () => {
    // nose up: a piece on its left (screen left) turns it clockwise, one on its right the other way
    expect(turnAway(-5, 0, 0)).toBe(1);
    expect(turnAway(5, 0, 0)).toBe(-1);
    // nose to the right (90 degrees): its left is up the screen
    expect(turnAway(0, -5, 90)).toBe(1);
    expect(turnAway(0, 5, 90)).toBe(-1);
    const sw = train(4);
    blow(sw, 0);
    run(sw, 1);
    const ship = { x: -90, y: 30, z: 50, r: 7 };
    hunt(sw, ship);
    let met = false;
    for (let t = 0; t < 4 && !met; t += H) met = !!(stepSwarm(sw, H, R, [], [], ship) & SHIP);
    expect(met).toBe(true);
    expect(Math.hypot(sw.hx, sw.hy)).toBeLessThan(ship.r);
    expect(SATS).toBe(10);
  });
});

describe('what is left of a moon', () => {
  it('is the same number of pieces, three of them whole stones no bigger than the largest shell piece', () => {
    const reach = (a: ArrayLike<number>) => { let m = 0; for (let i = 0; i < a.length; i += 3) m = Math.max(m, Math.hypot(a[i], a[i + 1], a[i + 2])); return m; };
    // six times the volume, by the corners in the order they are drawn: above zero means the faces look outward, as the shell pieces' do
    const volume = (a: ArrayLike<number>) => { let v = 0; for (let i = 0; i < a.length; i += 9) v += a[i] * (a[i + 4] * a[i + 8] - a[i + 5] * a[i + 7]) - a[i + 1] * (a[i + 3] * a[i + 8] - a[i + 5] * a[i + 6]) + a[i + 2] * (a[i + 3] * a[i + 7] - a[i + 4] * a[i + 6]); return v; };
    for (const n of [8, 12, 16]) {
      const { geos, cents } = shardPlan(3, n), at = moonPieces.map((_, i) => Math.floor((i * n) / moonPieces.length));
      expect(geos.length).toBe(n);
      expect(cents.length).toBe(n * 3);
      const shell = Math.max(...geos.filter((_, k) => !at.includes(k)).map((g) => reach(g.getAttribute('position').array)));
      moonPieces.forEach((name, i) => {
        const g = geos[at[i]], a = g.getAttribute('position').array;
        expect(a.length).toBe(fragments[name].positions.length);
        expect(g.getAttribute('normal')).toBeTruthy();
        expect(volume(a)).toBeGreaterThan(0);
        expect(reach(a)).toBeLessThanOrEqual(shell);
      });
    }
  });
});
