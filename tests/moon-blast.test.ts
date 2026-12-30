import { describe, expect, it } from 'vitest';
import { BLAST, cloudAt, createBlast, dustAlpha, flashAt, moonGone, moonLife, shardAt, type Q, type ShardNow } from '../src/moonBlast';

const cents = (n: number) => {
  const c: number[] = [];
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; c.push(Math.cos(a) * 0.6, Math.sin(a) * 0.6, (k % 3 - 1) * 0.3); }
  return c;
};
const IDENT: Q = [0, 0, 0, 1];
const make = (o: Partial<Parameters<typeof createBlast>[0]> = {}) => createBlast({
  moon: 0, t0: 0, n: 16, force: 1, reformS: 12, reduced: false, seed: 7,
  x: 10, y: 20, z: 30, vx: 15, vy: -5, vz: 2, r: 9, q: IDENT, cents: cents(20), ...o,
});
const now = (): ShardNow => ({ x: 0, y: 0, z: 0, q: IDENT, s: 0, a: 0 });

describe('moonBlast', () => {
  it('makes the requested fragment count, capped, and a dust ring', () => {
    expect(make().shards).toHaveLength(16);
    expect(make({ n: 99 }).shards).toHaveLength(BLAST.maxShards);
    expect(make().dust).toHaveLength(BLAST.maxDust);
  });

  it('is deterministic for a seed', () => {
    expect(make().shards[3].vx).toBe(make().shards[3].vx);
    expect(make({ seed: 8 }).shards[3].vx).not.toBe(make().shards[3].vx);
  });

  it('shards start at the moon and move by the drag closed form', () => {
    const b = make(), sh = b.shards[0], o = now();
    expect(shardAt(sh, 0, o)).toBe(true);
    expect(o.x).toBeCloseTo(sh.x0, 6);
    const t = 0.8, d = (1 - Math.exp(-BLAST.drag * t)) / BLAST.drag;
    shardAt(sh, t, o);
    expect(o.x).toBeCloseTo(sh.x0 + sh.vx * d, 6);
    expect(o.y).toBeCloseTo(sh.y0 + sh.vy * d, 6);
  });

  it('blast strength scales the outward impulse', () => {
    const a = make({ force: 0.5 }), c = make({ force: 2 });
    const sp = (b: ReturnType<typeof make>) => b.shards.reduce((s, h) => s + Math.hypot(h.vx - 15, h.vy + 5), 0);
    expect(sp(c)).toBeGreaterThan(sp(a) * 2);
  });

  it('shards fade out by debrisT and report gone', () => {
    const sh = make().shards[0], o = now();
    shardAt(sh, 1, o); const mid = o.a;
    expect(mid).toBeGreaterThan(0.5);
    expect(shardAt(sh, BLAST.debrisT, o)).toBe(false);
    shardAt(sh, 2.2, o); expect(o.a).toBeLessThan(mid);
  });

  it('the flash lasts about 120 ms', () => {
    const b = make(), o = { k: 0, a: 0 };
    expect(flashAt(b, 0.01, o)).toBe(true);
    expect(o.a).toBeGreaterThan(0.5);
    expect(flashAt(b, BLAST.flashT + 0.001, o)).toBe(false);
    expect(flashAt(make({ reduced: true }), 0.01, o)).toBe(false);
  });

  it('the moon is gone from the click, then re-forms with an eased gather, never a pop', () => {
    const b = make(), o = { s: 1, a: 1 };
    expect(moonLife(b, 0.01, o)).toBe(false); expect(o.a).toBe(0); expect(o.s).toBe(0);
    expect(moonLife(b, 11.9, o)).toBe(false); expect(o.a).toBe(0);
    let prev = 0, maxStep = 0;
    for (let t = 12; t <= 15.001; t += 0.02) {
      moonLife(b, t, o);
      maxStep = Math.max(maxStep, o.a - prev);
      expect(o.a).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = o.a;
    }
    expect(maxStep).toBeLessThan(0.08);
    expect(moonLife(b, 15.01, o)).toBe(true); expect(o.a).toBe(1); expect(o.s).toBe(1);
  });

  it('re-form time follows the configured value', () => {
    const o = { s: 0, a: 0 };
    expect(moonLife(make({ reformS: 5 }), 7.5, o)).toBe(false);
    expect(o.a).toBeGreaterThan(0);
    expect(moonLife(make({ reformS: 5 }), 8.1, o)).toBe(true);
  });

  it('dust is faint, rises, and is gone once the gather completes', () => {
    const b = make();
    expect(dustAlpha(b, 0)).toBe(0);
    expect(dustAlpha(b, 3)).toBeCloseTo(BLAST.dustA, 6);
    expect(dustAlpha(b, 15)).toBeCloseTo(0, 6);
    expect(dustAlpha(make({ reduced: true }), 3)).toBe(0);
  });

  it('reduced motion: fade out, no debris, fade back in', () => {
    const b = make({ reduced: true }), o = { s: 0, a: 0 };
    expect(b.shards).toHaveLength(0); expect(b.dust).toHaveLength(0);
    moonLife(b, 0, o); expect(o.a).toBe(1);
    moonLife(b, BLAST.reducedOut, o); expect(o.a).toBe(0);
    moonLife(b, 11, o); expect(o.a).toBe(0);
    expect(moonLife(b, 12 + BLAST.reducedIn + 0.01, o)).toBe(true);
    expect(o.s).toBe(1);
  });

  it('the debris cloud is an obstacle for the rocket only while it is thick and early', () => {
    const b = make(), c = { x: 0, y: 0, z: 0, r: 0 };
    expect(cloudAt(b, 0.05, c)).toBe(false);
    expect(cloudAt(b, 0.6, c)).toBe(true);
    expect(c.r).toBeGreaterThan(3);
    expect(cloudAt(b, BLAST.cloudT + 0.1, c)).toBe(false);
    expect(cloudAt(make({ reduced: true }), 0.6, c)).toBe(false);
  });

  it('moonGone holds the rocket slot until the moon is mostly home', () => {
    const b = make();
    expect(moonGone(b, 1)).toBe(true);
    expect(moonGone(b, 12 + BLAST.gatherT * 0.75 + 0.01)).toBe(false);
  });
});
