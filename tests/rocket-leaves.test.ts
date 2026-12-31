import { describe, expect, it } from 'vitest';
import { LEAVE_GATHER } from '../src/core/arc';
import { LEAVE_MS, swarmStays } from '../src/core/swarm';
import { cloudRim, edgeFade } from '../src/flight/atmos';
import { createBlast, dustAlpha, flashAt, shardAt, type Q, type ShardNow } from '../src/moonBlast';

/**
 * Nothing is cut off. When a flight ends the planet gathers in what goes round it and leaves: a broken moon's pieces go in with the moons, what the ship left
 * (satellites, rocks, wreckage) stays until the planet has it all, and a cloud at the window's right edge is not there yet as its own edge crosses it.
 */
const IDENT: Q = [0, 0, 0, 1];
const cents = Array.from({ length: 60 }, (_, i) => Math.cos(i * 1.7) * 0.6);
const blast = () => createBlast({ moon: 0, t0: 0, n: 16, force: 1, reformS: 12, reduced: false, seed: 7, x: 120, y: 40, z: 30, vx: 15, vy: -5, vz: 2, r: 9, q: IDENT, cents });
const now = (): ShardNow => ({ x: 0, y: 0, z: 0, q: IDENT, s: 0, a: 0 });
/** The planet's way out takes this long, ms, and has its moons in by LEAVE_GATHER of it (ScrollTarget); eased both ways. */
const AWAY_MS = 2900, FRAME = 1000 / 60;
const easeIO = (k: number) => k * k * (3 - 2 * k);
/** How much of what goes round the planet is still out, `ms` after it began to leave. */
const keep = (ms: number) => 1 - easeIO(Math.min(1, ms / AWAY_MS / LEAVE_GATHER));

describe('what is left of a broken moon goes in with the moons', () => {
  it('was at full strength until the frame it was dropped: the cut', () => {
    const b = blast(), o = now();
    // half a second after the break, with no `keep` (as it was drawn right up to the planet having its moons in)
    expect(shardAt(b.shards[0], 0.5, o)).toBe(true);
    expect(o.a).toBe(1); expect(o.s).toBeGreaterThan(7);
  });

  it('gets smaller and fainter frame by frame as the planet gathers, and is nothing when it has', () => {
    const b = blast(), o = now();
    // the moon breaks just as the planet begins to leave (the worst case: the pieces are at their biggest all the way)
    let was = Infinity, wasA = Infinity, step = 0;
    for (let ms = 0; ms <= AWAY_MS * LEAVE_GATHER + FRAME; ms += FRAME) {
      const k = keep(ms), there = shardAt(b.shards[0], 0.3 + ms / 1000, o, k), size = there ? o.s : 0, a = there ? o.a : 0;
      expect(size).toBeLessThanOrEqual(was + 1e-9); expect(a).toBeLessThanOrEqual(wasA + 1e-9);
      if (was < Infinity) step = Math.max(step, was - size);
      was = size; wasA = a;
    }
    expect(was).toBe(0); expect(wasA).toBe(0);
    // no frame takes more than a twentieth of a piece (under half a px of its nine): there is no frame in which it is cut
    expect(step).toBeLessThan(0.05 * b.shards[0].s);
  });

  it('is drawn in toward the planet as the moons are, its dust and its flash fade the same way, and all of it is as it was with nothing gathered', () => {
    const b = blast(), o = now(), full = now(), f = { k: 0, a: 0 }, f1 = { k: 0, a: 0 };
    shardAt(b.shards[2], 0.4, full); shardAt(b.shards[2], 0.4, o, 0.25);
    expect(o.x).toBeCloseTo(full.x * 0.25, 9); expect(o.y).toBeCloseTo(full.y * 0.25, 9); expect(o.s).toBeCloseTo(full.s * 0.25, 9); expect(o.a).toBeCloseTo(full.a * 0.25, 9);
    expect(dustAlpha(b, 2, 0.25)).toBeCloseTo(dustAlpha(b, 2) * 0.25, 9); expect(dustAlpha(b, 2, 0)).toBe(0);
    flashAt(b, 0.05, f1); flashAt(b, 0.05, f, 0.25);
    expect(f.a).toBeCloseTo(f1.a * 0.25, 9);
    shardAt(b.shards[2], 0.4, o, 1);
    expect(o).toEqual(full);
  });
});

describe('what the ship left round the planet stays until the planet has it', () => {
  it('is kept while the planet holds it, and let go the moment it does not', () => {
    expect(swarmStays(true, 0)).toBe(true);
    expect(swarmStays(true, AWAY_MS * LEAVE_GATHER)).toBe(true); // (the whole of the gathering in)
    expect(swarmStays(false, 0)).toBe(false);
    expect(swarmStays(false, 400)).toBe(false);
  });

  it('is never kept for long, whatever the planet does', () => {
    // longer than the planet's whole way out, and not much: the pad's loop can always go to sleep
    expect(LEAVE_MS).toBeGreaterThan(AWAY_MS); expect(LEAVE_MS).toBeLessThan(5000);
    expect(swarmStays(true, LEAVE_MS)).toBe(false);
  });
});

describe('a cloud comes in softly at the window\'s right edge', () => {
  const EDGE = 1440, OVER = 24;
  it('is not there yet while any of it is over the edge, and all there a short way in', () => {
    for (const r of [6, 12, 20]) {
      const rx = r * 1.7;
      expect(cloudRim(EDGE + 4, r, EDGE, OVER)).toBe(0); // its middle past the edge (it was drawn at full strength there, and cut)
      expect(cloudRim(EDGE - rx + 3, r, EDGE, OVER)).toBe(0); // its right end still over the edge
      expect(cloudRim(EDGE - rx, r, EDGE, OVER)).toBeCloseTo(0, 9); // its right end on the edge: nothing for the window to cut
      expect(cloudRim(EDGE - rx - OVER, r, EDGE, OVER)).toBeCloseTo(1, 9);
      expect(cloudRim(EDGE - rx - OVER / 2, r, EDGE, OVER)).toBeCloseTo(0.5, 9);
    }
  });

  it('comes in evenly: no step bigger than a tenth for each px it drifts', () => {
    let was = 0;
    for (let x = EDGE + 10; x > EDGE - 120; x -= 1) {
      const a = cloudRim(x, 12, EDGE, OVER);
      expect(a).toBeGreaterThanOrEqual(was); expect(a - was).toBeLessThan(0.1);
      was = a;
    }
    expect(was).toBe(1);
  });

  it('is the same fade as at the strip\'s other edges, and can be turned off', () => {
    expect(cloudRim(1400, 10, EDGE, OVER)).toBe(edgeFade(40, 17, OVER));
    expect(cloudRim(EDGE + 4, 12, EDGE, 0)).toBe(1);
  });
});
