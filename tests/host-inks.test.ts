import { describe, expect, it } from 'vitest';
import { mixPalette } from '../src/planet3d';
import { createStarColours } from '../src/starfield3d';

describe("the stars' colours, changed while the page is open", () => {
  type RGB = [number, number, number];
  const make = () => {
    let now: RGB = [0.25, 0.5, 0.75];
    const cols = createStarColours(2, () => now);
    cols.set(0, 0);
    return { cols, to: (c: RGB) => { now = c; } };
  };

  it('repaints the very array the points are drawn with, and says it has: at once at 0 ms', () => {
    const { cols, to } = make(), drawn = cols.attr.array, sent = cols.attr.version;
    to([1, 0, 0.5]);
    cols.set(1000, 0);
    expect(cols.attr.array).toBe(drawn);
    expect([...drawn]).toEqual([1, 0, 0.5, 1, 0, 0.5]);
    expect(cols.attr.version).toBeGreaterThan(sent);
  });

  it('eases over the time asked for, starts from what is drawn, and then rests', () => {
    const { cols, to } = make();
    to([0.75, 0.5, 0.25]);
    cols.set(1000, 400);
    cols.step(1200);
    expect([...cols.attr.array.slice(0, 3)]).toEqual([0.5, 0.5, 0.5]);
    // (changed again half way: no jump back to where the first ease began)
    to([0.5, 1, 0.5]);
    cols.set(1200, 400);
    cols.step(1200);
    expect([...cols.attr.array.slice(0, 3)]).toEqual([0.5, 0.5, 0.5]);
    cols.step(1600);
    expect([...cols.attr.array.slice(0, 3)]).toEqual([0.5, 1, 0.5]);
    const sent = cols.attr.version;
    cols.step(5000);
    expect(cols.attr.version).toBe(sent);
  });
});

describe('the palette of the 3D on its way to a new one', () => {
  it('is the old one at 0, half of each at a half and exactly the new one at 1', () => {
    const a = { ink: [0, 0.5, 1] as [number, number, number] }, b = { ink: [1, 0.5, 0] as [number, number, number], muted: [0.25, 0.25, 0.25] as [number, number, number] };
    expect(mixPalette(a, b, 0).ink).toEqual([0, 0.5, 1]);
    expect(mixPalette(a, b, 0.5).ink).toEqual([0.5, 0.5, 0.5]);
    expect(mixPalette(a, b, 1)).toEqual(b);
    // (a colour the old one has not got is the new one all the way)
    expect(mixPalette(a, b, 0).muted).toEqual([0.25, 0.25, 0.25]);
  });
});
