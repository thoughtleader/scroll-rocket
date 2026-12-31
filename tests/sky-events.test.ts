import { describe, expect, it } from 'vitest';
import { ahead, meteorDot, nearestStar } from '../src/starfield3d';
import { farMeteor, starPass } from '../src/assets/small-details';

describe('the star the ship passes in front of', () => {
  const x = [10, 50, 51, 90], y = [10, 50, 50, 90], alpha = [0.5, 0.5, 0.5, 0.5];

  it('is the drawn star nearest where the ship will be', () => {
    const tx = ahead(20, 40, 10, starPass.aheadMs / 1000), ty = ahead(50, 0, 0, starPass.aheadMs / 1000);
    expect(tx).toBeCloseTo(20 + 40 * 0.72 + 5 * 0.72 * 0.72, 6);
    expect(ahead(0, 10, 2, 1, 0.5)).toBeCloseTo(10 + 2 * (0.5 + 0.5), 6);   // a smoothed speed runs behind: the acceleration makes that up
    expect(nearestStar(0, 4, x, y, alpha, 0.2, tx, ty, starPass.missPx)).toBe(2);
  });

  it('is none when nothing lies on the path, or the star there is not drawn', () => {
    expect(nearestStar(0, 4, x, y, alpha, 0.2, 70, 70, starPass.missPx)).toBe(-1);
    expect(nearestStar(0, 4, x, y, [0.5, 0.5, 0.1, 0.5], 0.2, 51, 50, 0.5)).toBe(-1);
    expect(nearestStar(3, 4, x, y, alpha, 0.2, 51, 50, starPass.missPx)).toBe(-1);   // (outside its layer)
  });
});

describe('the far meteor', () => {
  const d = { x: 0, y: 0, size: 0, alpha: 0 };

  it('runs down its line: the head leads, the tail follows it, thinner and fainter', () => {
    const head = { ...meteorDot(270, 0, d) }, tail = { ...meteorDot(270, farMeteor.count - 1, d) };
    expect(head.x).toBeCloseTo(farMeteor.vx * 0.27, 6);
    expect(head.y).toBeCloseTo(farMeteor.vy * 0.27, 6);
    expect(Math.hypot(head.x - tail.x, head.y - tail.y)).toBeGreaterThan(8);
    expect(Math.hypot(head.x - tail.x, head.y - tail.y)).toBeLessThanOrEqual(12.001);
    expect(tail.size).toBeLessThan(head.size);
    expect(tail.alpha).toBeLessThan(head.alpha);
    expect(head.alpha).toBeLessThan(0.3);   // a fine grey line, never a bright one
  });

  it('shows nothing before it starts or after it ends', () => {
    expect(meteorDot(0, 0, d).alpha).toBe(0);
    expect(meteorDot(540, 0, d).alpha).toBe(0);
    expect(meteorDot(9000, 3, d).alpha).toBe(0);
  });
});
