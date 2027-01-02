import { describe, expect, it } from 'vitest';
import { planetFor, readWorlds, RING_SPAN, WORLD_SET, WORLDS, WORLDS_APART, worldOn } from '../src/core/tune';
import { SPOT_MOST } from '../src/planet3d';

const vars = (set: Record<string, number>) => (name: string, d: number) => (name in set && Number.isFinite(set[name]) ? set[name] : d);

describe('a planet of its own for each page', () => {
  it('gives the same page the same planet, and the front page the first', () => {
    for (const home of ['/', '', '/?ref=mail', '/#top', '//']) expect(planetFor(home)).toBe(0);
    for (const path of ['/about', '/work/desk', '/notes/2026/a-long-slug', '/x']) {
      const w = planetFor(path);
      expect(w).toBeGreaterThanOrEqual(1);
      expect(w).toBeLessThan(WORLDS.length);
      expect(planetFor(path)).toBe(w);
      // what does not make another page: a trailing slash, case, a query, a fragment, a doubled slash
      for (const same of [`${path}/`, path.toUpperCase(), `${path}?q=1`, `${path}#part`, path.replace('/', '//')]) expect(planetFor(same)).toBe(w);
    }
  });

  it('uses every other world across a site\'s pages, and only the first where there is one world', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(planetFor(`/page-${i}`));
    expect([...seen].sort()).toEqual(WORLDS.slice(1).map((_, i) => i + 1));
    for (const path of ['/', '/about', '/work']) expect(planetFor(path, 1)).toBe(0);
    for (let i = 0; i < 50; i++) expect(planetFor(`/p${i}`, 3)).toBeLessThan(3);
  });

  it('is off as shipped: one planet on every page, and a held world wins over the page', () => {
    const off = readWorlds(vars({}), { ...WORLD_SET });
    expect(off).toEqual({ on: 0, pin: -1 });
    for (const path of ['/', '/about', '/work/desk']) expect(worldOn(path, off)).toBe(0);
    const on = readWorlds(vars({ '--target-worlds': 1 }), { ...WORLD_SET });
    expect(worldOn('/', on)).toBe(0);
    expect(worldOn('/about', on)).toBe(planetFor('/about'));
    const held = readWorlds(vars({ '--target-worlds': 1, '--target-world': 3 }), { ...WORLD_SET });
    for (const path of ['/', '/about']) expect(worldOn(path, held)).toBe(3);
    // held with the first switch off too; a number past the table is the last world; not a number, or below 0, holds nothing
    expect(worldOn('/about', readWorlds(vars({ '--target-world': 2 }), { ...WORLD_SET }))).toBe(2);
    expect(readWorlds(vars({ '--target-world': 99 }), { ...WORLD_SET }).pin).toBe(WORLDS.length - 1);
    expect(readWorlds(vars({ '--target-world': 1.4 }), { ...WORLD_SET }).pin).toBe(1);
    for (const bad of [Number.NaN, -1, -7]) expect(readWorlds(vars({ '--target-world': bad }), { ...WORLD_SET }).pin).toBe(-1);
  });

  it('keeps the first world the planet as first drawn', () => {
    expect(WORLDS[0]).toEqual({
      name: 'home', tilt: null,
      ring: [[1.10, 1.16, 0.38], [1.17, 1.24, 0.72], [1.25, 1.30, 0.52], [1.37, 1.43, 0.78], [1.44, 1.47, 0.42], [1.48, 1.52, 0.66], [1.535, 1.56, 0.3]],
      belts: [[28.7, 38.3, 1], [-1.1, 13.9, 1], [-21.1, -14.1, 1], [-53.1, -36.9, 1]], beltInk: 0.16,
      zoneLat: 0, zoneWide: 1, moons: 2, spin: 1, tone: 0, ringTone: 0, roll: -20,
    });
    expect(WORLDS_APART[0]).toBe(WORLDS[0]);
  });

  it('has the same five in both tables, under the same names, with as many moons and the same spin', () => {
    const kept = (w: (typeof WORLDS)[number]) => [w.name, w.moons, w.spin];
    expect(WORLDS_APART.map(kept)).toEqual(WORLDS.map(kept));
    for (const w of WORLDS) expect(w.roll).toBe(-20);
  });

  it('tells the five apart by outline: each ring stands its own way, or there is none', () => {
    const [home, wide, fine, bare, broad] = WORLDS_APART;
    expect(home.roll).toBeLessThan(0); expect(wide.roll).toBeGreaterThan(0); // (one left end up, the other down)
    expect(bare.ring).toEqual([]);
    for (const w of [home, wide, fine, broad]) expect(w.ring.length).toBeGreaterThan(0);
    expect(fine.tilt!).toBeLessThan(8);               // all but edge on
    expect(home.roll - broad.roll).toBeGreaterThanOrEqual(25); // far steeper than the first
    expect(wide.ring[1][0] - wide.ring[0][1]).toBeGreaterThanOrEqual(0.15);
    expect(wide.gapInk).toBe(0);                      // open: the page shows between the two
    for (const w of [...WORLDS, home, fine, bare, broad]) expect(w.gapInk).toBeUndefined();
    // the accent on the ringless one is a cap: from one latitude to the pole that leans into view
    expect(bare.zoneLat).toBe(90); expect(bare.roll).toBeGreaterThan(0);
    expect(bare.zoneLat - 10.5 * bare.zoneWide).toBeLessThan(70);
  });

  it('gives three of them a small act of their own, and the first two none, on the outlines only', () => {
    expect(WORLDS_APART.map((w) => w.act)).toEqual([undefined, undefined, 'tip', 'storm', 'sweep']);
    for (const w of WORLDS) expect(w.act).toBeUndefined();
    const [, , fine, bare, broad] = WORLDS_APART;
    expect(fine.ring.length && broad.ring.length).toBeGreaterThan(0); // (a ring to tip, and one to sweep)
    expect(bare.zoneWide).toBeGreaterThan(1);                          // (a wide cap for the storm to be seen on)
  });

  it('shrinks the pink spot only where the band is moved up to a pole, and leaves the first world\'s band at the body\'s own latitude', () => {
    expect([WORLDS_APART[0].zoneLat, WORLDS_APART[0].zoneWide]).toEqual([0, 1]);   // (so the switch changes nothing on it)
    expect([...WORLDS, ...WORLDS_APART].filter((w) => w.zoneWide > SPOT_MOST)).toEqual([WORLDS_APART[3]]);
    expect(WORLDS_APART[3].zoneLat).toBe(90);
  });

  it('keeps every world inside what the one planet\'s shaders, column and lane are made for', () => {
    expect(WORLDS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(WORLDS.map((w) => w.name)).size).toBe(WORLDS.length);
    for (const w of [...WORLDS, ...WORLDS_APART]) {
      expect(w.ring.length).toBeLessThanOrEqual(8);
      expect(w.belts.length).toBeLessThanOrEqual(6);
      let at: number = RING_SPAN[0];
      for (const [from, to, dens] of w.ring) {
        expect(from).toBeGreaterThanOrEqual(at);
        expect(to).toBeGreaterThan(from);
        expect(dens).toBeGreaterThan(0); expect(dens).toBeLessThanOrEqual(1);
        at = to;
      }
      if (w.ring.length) expect(at).toBe(RING_SPAN[1]);   // (the glint rides the ring's outer edge, and the outer wall stands by it)
      for (const [from, to, k] of w.belts) {
        expect(from).toBeGreaterThanOrEqual(-90); expect(to).toBeLessThanOrEqual(90); expect(to).toBeGreaterThan(from);
        expect(k).toBeGreaterThan(0); expect(k).toBeLessThanOrEqual(1);
      }
      expect(w.beltInk).toBeGreaterThan(0); expect(w.beltInk).toBeLessThanOrEqual(0.3);
      if (w.tilt !== null) { expect(w.tilt).toBeGreaterThanOrEqual(6); expect(w.tilt).toBeLessThanOrEqual(30); }
      expect([1, 2]).toContain(w.moons);
      expect(w.spin).toBeGreaterThanOrEqual(0.5); expect(w.spin).toBeLessThanOrEqual(1.6);
      expect(Math.abs(w.roll)).toBeLessThanOrEqual(50);   // (steeper, and the ring lies over the ship on its near pass)
      // a pink band stays on the body, clear of the poles; or it is a cap, and ends at the north one
      if (w.zoneLat !== 90) {
        expect(w.zoneWide).toBeGreaterThanOrEqual(0.45); expect(w.zoneWide).toBeLessThanOrEqual(1.5);
        for (const edge of [-17.5, 5.7]) expect(Math.abs(w.zoneLat + edge * w.zoneWide)).toBeLessThan(60);
      } else expect(w.zoneLat - 17.5 * w.zoneWide).toBeGreaterThan(30);
      expect(w.tone).toBeGreaterThanOrEqual(-0.8); expect(w.tone).toBeLessThanOrEqual(0.45);
      expect(Math.abs(w.ringTone)).toBeLessThanOrEqual(0.4);
    }
    for (const table of [WORLDS, WORLDS_APART]) {
      const tilts = table.filter((w) => w.ring.length).map((w) => w.tilt ?? 15);
      expect(Math.max(...tilts)).toBe(30);
      expect(Math.min(...tilts)).toBeLessThanOrEqual(8);
    }
  });
});
