import { describe, expect, it } from 'vitest';
import { hullR } from '../src/RocketArt';
import { SCARS_EACH, SCORCH_MAX, type Scar, scarRows, shipScars } from '../src/core/wear';

const SEEDS = [0, 1, 7, 1234, 99991, 2 ** 30];
/** A mark's area, art units squared, from its outline. */
const area = (m: Scar) => scarRows(m).reduce((a, [y, , w], i, rows) => (i ? a + (y - rows[i - 1][0]) * (w + rows[i - 1][2]) : 0), 0);

describe('the marks a ship’s flights home leave', () => {
  it('are the same for the same seed, and another ship’s are elsewhere', () => {
    expect(shipScars(7)).toEqual(shipScars(7));
    expect(shipScars(7)).not.toEqual(shipScars(8));
    expect(shipScars(7)).toHaveLength(SCORCH_MAX * SCARS_EACH);
  });

  it('give each flight its own, the first much the biggest, on the hull and clear of the porthole', () => {
    for (const seed of SEEDS) {
      const all = shipScars(seed), big = all[0];
      expect(all.map((m) => m.k)).toEqual(all.map((_, i) => Math.floor(i / SCARS_EACH)));
      for (const m of all.slice(1)) expect(area(big)).toBeGreaterThan(1.6 * area(m));
      expect(Math.abs(big.x - 12)).toBeGreaterThan(3);
      for (const m of all) for (const [y, x] of scarRows(m)) expect(Math.abs(x - 12)).toBeLessThan(Math.max(0.6, hullR(y)) + 1.2);
    }
  });

  it('never take the black side over: under a third of it after every flight there is', () => {
    let side = 0;
    for (let y = 2; y < 26; y += 0.25) side += 0.25 * 2 * hullR(y);
    for (const seed of SEEDS) expect(shipScars(seed).reduce((a, m) => a + area(m), 0)).toBeLessThan(side / 3);
  });
});
