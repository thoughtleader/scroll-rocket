import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { engineEnd, heartEdge } from '../src/assets/flames';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { type Weights, heartLook } from '../src/flame3d';
import { STERN } from '../src/rocketParts3d';

/** The engine end: a flame with a heart, a fan on the deck that stops short of the tower, three mouths in the stern. Colour and shape only; each has an off value that is the picture as it was. */
const W = (o: Partial<Weights>): Weights => ({ air: 0, high: 0, brake: 0, landing: 0, ...o });

describe('the flame\'s heart', () => {
  it('is nothing at 0: the core burns out to white and no edge is drawn, in any setting', () => {
    for (const w of [W({ air: 1 }), W({ high: 1 }), W({ brake: 1 }), W({ landing: 1 })]) expect(heartLook(0, w, 1)).toEqual({ core: 0, edge: 0 });
  });
  it('keeps the pale accent in the core in every setting, and draws its edge only in vacuum, in step with the plume\'s own opacity', () => {
    expect(heartLook(0.7, W({ air: 1 }), 1)).toEqual({ core: 0.7, edge: 0 });
    expect(heartLook(0.7, W({ landing: 1 }), 1).edge).toBe(0);
    const brake = heartLook(0.7, W({ brake: 1 }), 0.45), high = heartLook(0.7, W({ high: 1 }), 0.45), full = heartLook(1, W({ brake: 1 }), 0.45);
    expect(brake.edge).toBeGreaterThan(0.2);
    expect(high.edge).toBe(brake.edge);
    expect(full.edge).toBeGreaterThan(brake.edge);
    // a plume that is out has no edge left behind, and half way between air and high it has half of it
    expect(heartLook(1, W({ brake: 1 }), 0).edge).toBe(0);
    expect(heartLook(1, W({ air: 0.5, high: 0.5 }), 0.45).edge).toBeCloseTo(full.edge / 2, 6);
  });
  it('is held to 0..1 whatever it is handed', () => {
    expect(heartLook(9, W({ brake: 1 }), 9)).toEqual({ core: 1, edge: Math.min(1, heartEdge) });
    expect(heartLook(9, W({ brake: 9, high: 9 }), 9).edge).toBeLessThanOrEqual(1);
    expect(heartLook(-3, W({ brake: 1 }), 1)).toEqual({ core: 0, edge: 0 });
  });
});

describe('the stern\'s three mouths', () => {
  it('lie inside the rim, clear of each other, and the rim is inside the nozzle\'s radius, which is kept', () => {
    const NOZZLE = 3.5;
    expect(STERN.at + STERN.mouth).toBeLessThan(STERN.rim);
    expect(STERN.rim).toBeLessThan(NOZZLE);
    // a third of a turn apart: their centres are at * sqrt(3) from each other
    expect(STERN.at * Math.sqrt(3)).toBeGreaterThan(2 * STERN.mouth);
  });
});

describe('the engine end\'s tunes', () => {
  const world = { tune: { ...DEFAULTS } } as Tuned;
  const NAMES = ['--rocket-flame-heart', '--rocket-fan', '--rocket-stern'];
  it('ship pale: a heart of 0.7, the fan, the mouths; and reach the flame and the hull', () => {
    readTune((_, d) => d, world);
    expect([world.tune.flameHeart, world.tune.fan, world.tune.stern]).toEqual([0.7, 1, 1]);
    expect(engineEnd).toEqual({ heart: 0.7, stern: 1 });
  });
  it('are clamped, and 0 turns each off', () => {
    readTune((name, d) => (NAMES.includes(name) ? 99 : d), world);
    expect([world.tune.flameHeart, world.tune.fan, world.tune.stern]).toEqual([1, 2, 1]);
    readTune((name, d) => (NAMES.includes(name) ? 0 : d), world);
    expect([world.tune.flameHeart, world.tune.fan, world.tune.stern]).toEqual([0, 0, 0]);
    expect(engineEnd).toEqual({ heart: 0, stern: 0 });
    readTune((_, d) => d, world);
  });
  it('the stylesheet reads the fan with the same default, and stops it short of the tower', () => {
    const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
    const uses = css.match(/var\(--rocket-fan[^)]*\)/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u).toBe(`var(--rocket-fan, ${DEFAULTS.fan})`);
    // the fan's own paint fades out before the tower (where the flight says that is, in the fan's own box), and the clip round it wears no mask
    expect(css).toMatch(/\.rocket__splash::before, \.rocket__splash\[data-bells\]::after \{[^}]*mask-image: linear-gradient\(to right, #000 calc\(var\(--fan-end, 200px\) - var\(--fan-fade\)\), transparent var\(--fan-end, 200px\)\)/);
    for (const rule of css.match(/\.rocket__clip \{[^}]*\}/g) ?? []) expect(rule).not.toContain('mask');
  });
});
