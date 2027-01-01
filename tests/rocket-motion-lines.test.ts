import { describe, expect, it } from 'vitest';
import { LINE_ASIDE, LINE_GAP, LINE_LEAST, LINE_MOST, LINES, LINES_IN, besideWay, lineLength, linesShown, motionLines, strokes } from '../src/core/motionLines';
import { DEFAULTS, debrisLook, readTune, type Tuned } from '../src/core/tune';

const read = (vars: Record<string, number>) => {
  const world = { tune: DEFAULTS, r3dCfg: 1, r3dBankCfg: 1, r3dDepthCfg: 1, r3dScaleCfg: 1, r3dPark: 0.55, r3dFloor: 12, r3dFadeCfg: 0 } as Tuned;
  readTune((name, d) => vars[name] ?? d, world);
  return world.tune;
};
/** The strokes behind a piece going (vx, vy), as [near x, near y, far x, far y] each. */
const lines = (vx: number, vy: number, half = 3, secs = 0.4) => {
  const out = new Float32Array(LINES * 4).fill(NaN), n = motionLines(out, vx, vy, half, secs);
  return { n, at: Array.from({ length: n }, (_, i) => Array.from(out.slice(4 * i, 4 * i + 4))) };
};
/** Ways a piece goes on the page, px/s: along each axis, both ways, and askew. */
const WAYS: [number, number][] = [[50, 0], [-50, 0], [0, 50], [0, -50], [30, 40], [-36, 27], [14, -48], [-40, -30]];

describe('the motion lines behind a piece that comes for the ship', () => {
  it('lie along the way it goes, all of them behind it, whichever way that is', () => {
    for (const [vx, vy] of WAYS) {
      const speed = Math.hypot(vx, vy), ux = vx / speed, uy = vy / speed, { n, at } = lines(vx, vy);
      expect(n).toBe(LINES);
      for (const [ax, ay, bx, by] of at) {
        // (a stroke runs straight back along the way: from its near end to its far end is the way, turned round)
        const len = Math.hypot(bx - ax, by - ay);
        expect((bx - ax) / len).toBeCloseTo(-ux, 5); expect((by - ay) / len).toBeCloseTo(-uy, 5);
        // (both ends behind the piece, and clear of it: no stroke begins inside its outline)
        expect(-(ax * ux + ay * uy)).toBeGreaterThanOrEqual(3 + LINE_GAP - 1e-4);
        expect(-(bx * ux + by * uy)).toBeGreaterThan(-(ax * ux + ay * uy));
      }
    }
  });

  it('are one down the middle and one to each side, the middle one the longest and the nearest', () => {
    const { at } = lines(0, -50, 4);
    // (going up the page: its right is +x; the strokes hang below it)
    const [mid, right, left] = at;
    expect(mid[0]).toBeCloseTo(0, 6); expect(right[0]).toBeGreaterThan(0); expect(left[0]).toBeLessThan(0);
    const long = at.map(([, ay, , by]) => by - ay);
    expect(long[0]).toBeCloseTo(20, 5); expect(long[1]).toBeCloseTo(20 * strokes[1][1], 5); expect(long[2]).toBeCloseTo(20 * strokes[2][1], 5);
    expect(Math.max(...long)).toBe(long[0]);
    expect(mid[1]).toBeCloseTo(4 + LINE_GAP, 5); expect(right[1]).toBeGreaterThan(mid[1]); expect(left[1]).toBeGreaterThan(mid[1]);
    // (the side strokes keep to the piece's width, and never crowd the middle one behind a piece that is a speck)
    expect(right[0]).toBeCloseTo(strokes[1][0] * 4, 5); expect(left[0]).toBeCloseTo(strokes[2][0] * 4, 5);
    const speck = lines(0, -50, 0.5).at;
    expect(speck[1][0]).toBeCloseTo(LINE_ASIDE, 6); expect(speck[2][0]).toBeCloseTo(-LINE_ASIDE, 6);
  });

  it('are as long as the piece goes in the tuned time: longer the faster it is, and never over the longest', () => {
    expect(lineLength(50, 0.4)).toBeCloseTo(20, 9); expect(lineLength(25, 0.4)).toBeCloseTo(10, 9); expect(lineLength(50, 0.2)).toBeCloseTo(10, 9);
    let last = 0;
    for (let v = 0; v <= 400; v += 5) { const l = lineLength(v, 0.4); expect(l).toBeGreaterThanOrEqual(last); expect(l).toBeLessThanOrEqual(LINE_MOST); last = l; }
    expect(lineLength(400, 0.4)).toBe(LINE_MOST); expect(lineLength(1e9, 1)).toBe(LINE_MOST);
    // (and the strokes are drawn that long)
    const slow = lines(0, -25).at[0], fast = lines(0, -50).at[0];
    expect(slow[3] - slow[1]).toBeCloseTo(10, 5); expect(fast[3] - fast[1]).toBeCloseTo(20, 5);
  });

  it('there are none behind a piece that is still or all but, and none with the length or the time at nothing', () => {
    expect(lines(0, 0).n).toBe(0);
    // (under the least a line is a dot beside a shard: not drawn)
    expect(lineLength((LINE_LEAST - 0.1) / 0.4, 0.4)).toBe(0); expect(lineLength(LINE_LEAST / 0.4 + 0.1, 0.4)).toBeGreaterThan(0);
    expect(lines(5, 0).n).toBe(0); expect(lines(50, 0, 3, 0).n).toBe(0); expect(lines(50, 0, 3, -1).n).toBe(0); expect(lines(NaN, 0).n).toBe(0);
    // (and nothing is written where there are none)
    const out = new Float32Array(LINES * 4).fill(7);
    expect(motionLines(out, 0, 0, 3, 0.4)).toBe(0); expect(Array.from(out)).toEqual(new Array(LINES * 4).fill(7));
  });

  it('come in over the first of its way, evenly, and are all there from then on', () => {
    expect(linesShown(0)).toBe(0); expect(linesShown(-1)).toBe(0); expect(linesShown(LINES_IN)).toBe(1); expect(linesShown(2.5)).toBe(1);
    let last = 0;
    for (let t = 0; t <= LINES_IN + 0.001; t += 0.02) { const k = linesShown(t); expect(k).toBeGreaterThanOrEqual(last); last = k; }
    // (well before the second of its way by which a reader must have found it)
    expect(LINES_IN).toBeLessThan(1);
  });
});

describe('the pieces beside its way', () => {
  it('are the ones between it and the ship: 1 on the way, less to the side, none past the reach, and none behind the piece or beyond the ship', () => {
    // (the piece at (0, 0), the ship at (100, 0), a reach of 30)
    const k = (x: number, y: number) => besideWay(x, y, 0, 0, 100, 0, 30);
    expect(k(50, 0)).toBe(1); expect(k(0, 0)).toBe(1); expect(k(100, 0)).toBe(1);
    expect(k(50, 15)).toBeCloseTo(0.5, 9); expect(k(50, -15)).toBeCloseTo(0.5, 9); expect(k(50, 30)).toBe(0); expect(k(50, 200)).toBe(0);
    expect(k(-15, 0)).toBeCloseTo(0.5, 9); expect(k(-30, 0)).toBe(0); expect(k(115, 0)).toBeCloseTo(0.5, 9); expect(k(140, 0)).toBe(0);
    // (askew as well as along an axis)
    expect(besideWay(30, 40, 0, 0, 60, 80, 10)).toBeCloseTo(1, 9); expect(besideWay(30 + 4, 40 - 3, 0, 0, 60, 80, 10)).toBeCloseTo(0.5, 9);
    // (a way of no length is the place itself; no reach, no piece)
    expect(besideWay(3, 4, 0, 0, 0, 0, 10)).toBeCloseTo(0.5, 9); expect(besideWay(0, 0, 0, 0, 100, 0, 0)).toBe(0);
  });

  it('are not the ones that lie on the coming piece itself: no paler piece is drawn over the one it is paler for', () => {
    // (the piece at (0, 0), 8 px of it left clear, the ship at (100, 0), a reach of 30)
    const k = (x: number, y: number) => besideWay(x, y, 0, 0, 100, 0, 30, 8);
    expect(k(0, 0)).toBe(0); expect(k(5, 0)).toBe(0); expect(k(0, -7)).toBe(0); expect(k(8, 0)).toBe(0);
    // (from there it comes in evenly over as far again, and beyond that it is as it was)
    expect(k(12, 0)).toBeCloseTo(0.5, 9); expect(k(16, 0)).toBe(1); expect(k(50, 0)).toBe(1); expect(k(50, 15)).toBeCloseTo(0.5, 9);
    expect(k(0, 12)).toBeCloseTo(0.5 * (1 - 12 / 30), 9); expect(k(-12, 0)).toBeCloseTo(0.5 * (1 - 12 / 30), 9);
    // (nothing left clear: as without it)
    for (const [x, y] of [[0, 0], [5, 3], [40, -10]]) expect(besideWay(x, y, 0, 0, 100, 0, 30, 0)).toBe(besideWay(x, y, 0, 0, 100, 0, 30));
  });
});

describe('their tune variables', () => {
  it('are handed to the drawing as read', () => {
    const t = read({});
    expect([t.hitLines, t.hitLineLen, t.hitPale]).toEqual([DEFAULTS.hitLines, DEFAULTS.hitLineLen, DEFAULTS.hitPale]);
    expect(debrisLook).toMatchObject({ lines: DEFAULTS.hitLines, lineLen: DEFAULTS.hitLineLen, pale: DEFAULTS.hitPale });
    read({ '--rocket-hit-lines': 0.5, '--rocket-hit-line-len': 0.25, '--rocket-hit-pale': 0.75 });
    expect(debrisLook).toMatchObject({ lines: 0.5, lineLen: 0.25, pale: 0.75 });
  });

  it('the off value of each is 0, and a value out of range is held to its end', () => {
    const off = read({ '--rocket-hit-lines': 0, '--rocket-hit-line-len': 0, '--rocket-hit-pale': 0 });
    expect([off.hitLines, off.hitLineLen, off.hitPale]).toEqual([0, 0, 0]);
    expect(debrisLook).toMatchObject({ lines: 0, lineLen: 0, pale: 0 });
    // (no length, no lines, whatever the ink)
    expect(lines(50, 0, 3, debrisLook.lineLen).n).toBe(0);
    const far = read({ '--rocket-hit-lines': 9, '--rocket-hit-line-len': -3, '--rocket-hit-pale': 9 });
    expect([far.hitLines, far.hitLineLen, far.hitPale]).toEqual([1, 0, 1]);
    read({});
  });
});
