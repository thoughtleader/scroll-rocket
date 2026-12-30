import { describe, expect, it } from 'vitest';
import { boosterFromShip, catchPose, createBoosterPath, extents, PIVOT_GAP } from '../src/core/boosterPath';
import { type Box, camFits, camRoom, camScene, camSpot } from '../src/flight/boosterCam';

// A 1440 x 900 window: the pad on the button, the right-hand strip from x 1140, the button's top at 794.
const PAD_U = (20 / 29.2) * 0.86;
const artY = (y: number) => 795 + (y - 29.56) * PAD_U;
const { arms, mast } = catchPose(1408, artY, PAD_U);
const path = createBoosterPath({
  ...boosterFromShip({ x: 1408, y: arms.y - 220 - PIVOT_GAP, vx: -55, vy: -200, a: -14, va: -12, u: 1 }),
  arms, mast, bounds: { left: 1140, right: 1440, top: 0, bottom: 795 },
});
const view: Box = { l: 1140, r: 1440, t: 4, b: 788 };

describe('booster cam', () => {
  it('opens beside the booster and, the whole way home, never covers it or leaves the strip', () => {
    const room = camRoom(path, 0, view, [])!;
    expect(room).toEqual({ size: 88, side: -1 });
    for (let p = 0; p <= 1; p += 0.01) {
      const b = path.at(p), e = extents(b.a, b.u), s = camSpot(b, view, room.size, room.side);
      expect(s.r).toBeLessThan(b.x - e.l);
      expect(camFits(s, view, [])).toBe(true);
      expect(s.b).toBeLessThanOrEqual(view.b);
    }
  });

  it('stays shut where the text leaves it no room, takes the small size where only that fits', () => {
    expect(camRoom(path, 0, view, [{ l: 0, t: 0, r: 1420, b: 4000 }])).toBeNull();
    const least = Math.min(...Array.from({ length: 101 }, (_, i) => { const b = path.at(i / 100); return camSpot(b, view, 64, -1).l; }));
    const narrow = camRoom(path, 0, view, [{ l: 0, t: 0, r: least - 1, b: 4000 }]);
    expect(narrow).toEqual({ size: 64, side: -1 });
  });

  it('ends with the arms shut at their full size', () => {
    const end = path.at(1), s = camScene(end, end, 1);
    expect(s).toMatchObject({ arms: 1, open: 0 });
    expect(s.dx).toBeCloseTo(0);
  });
});
