import { describe, expect, it } from 'vitest';
import { NOSE, hullR, RocketBody, RocketRollBody, RocketHalo } from '@thoughtleader/scroll-rocket/art';
import { noseProfile } from '../src/rocketParts3d';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

/** planet3d's PIVOT_Y: the 3D model's y runs up from here; the drawing's y runs down. */
const PIVOT_Y = 14.6;

describe('the flat rocket and the 3D rocket share one nose', () => {
  it('the drawing’s nose cubic is the 3D profile’s, point for point (drawing y = pivot - model y)', () => {
    const p = noseProfile();
    const n = p.length - 1;
    p.forEach((pt, i) => {
      const t = i / n, m = 1 - t;
      const b = (c: readonly number[]) => m * m * m * c[0] + 3 * m * m * t * c[1] + 3 * m * t * t * c[2] + t * t * t * c[3];
      expect(b(NOSE.r)).toBeCloseTo(pt.x, 6);
      expect(b(NOSE.y)).toBeCloseTo(PIVOT_Y - pt.y, 6);
    });
  });

  it('the roll hull’s width table follows that nose, rounded at the top and 6 on the straight run', () => {
    const p = noseProfile();
    for (const pt of p) {
      const y = PIVOT_Y - pt.y;
      if (y < 3 || y > 18.5) continue;
      expect(Math.abs(hullR(y) - pt.x)).toBeLessThan(0.08);
    }
    expect(hullR(NOSE.apexY - 0.5)).toBe(0);
    expect(hullR(NOSE.runY + 3)).toBe(6);
    // blunt, not a point: already 2+ units wide a few units below the apex (the old ogive was ~1.6 wide at the same depth)
    expect(hullR(NOSE.apexY + 2.5)).toBeGreaterThan(2.5);
  });

  it('every place the body is drawn (icon, roll hull, halo) uses the rounded nose, none keeps the old point', () => {
    const html = [RocketBody, RocketRollBody, RocketHalo].map((c) => renderToStaticMarkup(createElement('svg', null, createElement(c)))).join('');
    expect(html).toContain('M12 1.9 C13.5 1.9 18 6.6 18 19');
    expect(html).not.toContain('M12 1 C');
  });
});
