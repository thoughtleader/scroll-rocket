import { describe, expect, it } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { createPhysics } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';

/** A stack on the pad, launched at clock 0. `dt` is the physics step, s. */
function launch() {
  const ship = createShip(), world = createWorld(900, 1440, 4000), time = { clock: 0 };
  world.dims.pad = { x: 1408, y: 790, g: 20, ok: true };
  const sky = { on: false, left: 1440, y: 100, moonN: 0, stow: { busy: false, req: false } } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => true });
  const seq = { s: { stacked: true, booster: true }, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: 1408, y: geo.parkY(), launchT: 0 });
  const from = ship.y, dt = 1 / 240;
  /** Height above the seat after `s` seconds. */
  const fly = (s: number) => { while (time.clock / 1000 < s - 1e-9) { time.clock += dt * 1000; phys.stepChase(dt); } return from - ship.y; };
  return { ship, world, geo, fly };
}

describe('the climb on the booster', () => {
  it('creeps off the pad, gathers speed all the way and is at the parting height on time', () => {
    const { ship, world, fly } = launch(), T = world.tune.stageAt / 1000, up = world.tune.stageUp;
    const heights = [0.25, 0.5, 0.75, 1].map((p) => fly(p * T));
    expect(heights[0]).toBeLessThan(up * 0.03);
    expect(heights[1]).toBeLessThan(up * 0.15);
    const legs = heights.map((h, i) => h - (heights[i - 1] ?? 0));
    for (let i = 1; i < legs.length; i++) expect(legs[i]).toBeGreaterThan(legs[i - 1] * 1.5);
    expect(Math.abs(heights[3] - up)).toBeLessThan(up * 0.03);
    expect(ship.x).toBe(1408);
  });
});

describe('the pad seen from high up', () => {
  it('shrinks about its foot on the button, which stays put', () => {
    const { world, geo } = launch();
    const foot = geo.farY(29.56), top = geo.farY(-45);
    expect(foot).toBeCloseTo(geo.artY(29.56), 6);
    expect(top).toBeCloseTo(geo.artY(-45), 6);
    world.far = 0.5;
    expect(geo.farY(29.56)).toBeCloseTo(foot, 6);
    expect(foot - geo.farY(-45)).toBeCloseTo((foot - top) / 2, 6);
  });
});
