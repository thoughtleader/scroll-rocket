import { describe, expect, it } from 'vitest';
import { fallLook } from '../src/core/boosterPath';
import { createGeometry } from '../src/core/geometry';
import { clamp } from '../src/core/math';
import { flipRoom } from '../src/core/orbit';
import { createPhysics } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';

/**
 * A flight home from `up` px above the arms, set up as the flight's own beginLand does, and stepped to the touchdown. Each row is one physics step
 * of the last stage (upright, down into the arms): seconds since that stage began, the fall's speed, the engine's thrust and the height left.
 */
function land(up: number, { quick = false, burnDrop = DEFAULTS.burnDrop, thrust = 0 } = {}) {
  const ship = createShip(), world = createWorld(900, 1440, 4000), time = { clock: 10000 };
  world.tune.burnDrop = burnDrop;
  world.dims.pad = { x: 1408, y: 790, g: 20, ok: true };
  const sky = { on: false, left: 1440, y: 100, moonN: 0, stow: { busy: false, req: false } } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => false });
  const pad = { tower: 'open', booster: true, stacked: false }, sent: { type: string; above: number }[] = [];
  const seq = { s: pad, send: (e: { type: string }) => { sent.push({ type: e.type, above: geo.catchY() - ship.y }); if (e.type === 'armsReach') pad.tower = 'closing'; return true; } } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  const landY = geo.landY();
  Object.assign(ship, { phase: 'land', x: 1320, y: landY - up, vx: 0, vy: 0, ang: -20, angV: 0, Tact: thrust });
  ship.arc.s = 1; ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = 100; ship.landT = time.clock;
  ship.yFlip = landY - world.tune.flipH;
  if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY - flipRoom(landY - ship.y));
  ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
  const dist = Math.max(60, ship.yFlip - ship.y), a = 0.8 * world.tune.grav, T = Math.max(0.5, world.tune.fallT) * (quick ? 0.7 : 1);
  ship.vTerm = clamp(a * (T - Math.sqrt(Math.max(0, T * T - (2 * dist) / a))), 60, 2600);
  ship.vy = Math.max(ship.vy, 80);
  const rows: { s: number; v: number; thrust: number; above: number }[] = [];
  let sec = 0, flipAt = -1;
  const stage = () => ship.stage as string;
  while (stage() !== 'bounce' && sec < 20) {
    time.clock += 1000 / 240; sec += 1 / 240; phys.stepLand(1 / 240);
    if (stage() === 'flip') { if (flipAt < 0) flipAt = sec; rows.push({ s: sec - flipAt, v: ship.vy, thrust: ship.Tact, above: landY - ship.y }); }
  }
  const lit = rows.findIndex((r) => r.thrust > 0);
  return { rows, lit, fall: ship.vTerm, sec, sent, down: stage() === 'bounce' };
}

describe('the ship’s landing burn', () => {
  it.each([
    ['from high up', 560, {}],
    ['from half way', 330, {}],
    ['from low down', 180, {}],
    ['in a hurry, falling faster than the burn’s fastest', 700, { quick: true }],
    ['with no speed-up before the light', 560, { burnDrop: 1 }],
    ['with an engine still on from the flight', 100, { thrust: 3000 }],
  ])('%s: once the engine is lit the fall only ever slows, down to a soft touch', (_, up, how) => {
    const { rows, lit, sent, down } = land(up, how);
    expect(down).toBe(true);
    expect(lit).toBeGreaterThan(-1);
    for (let k = lit + 1; k < rows.length; k++) {
      expect(rows[k].thrust, `lit at ${rows[k].s.toFixed(3)} s`).toBeGreaterThan(0);
      expect(rows[k].v - rows[k - 1].v, `speed at ${rows[k].s.toFixed(3)} s`).toBeLessThanOrEqual(1e-9);
    }
    const touch = rows[rows.length - 2].v;
    expect(touch).toBeGreaterThan(10); expect(touch).toBeLessThan(20);
    // the arms still close on it 6 px above the catch, before it is down
    expect(sent.map((e) => e.type)).toEqual(['armsReach', 'touchdown']);
    expect(sent[0].above).toBeLessThan(6); expect(sent[0].above).toBeGreaterThan(5);
  });

  it('drops with the engine out as it turns upright: the fall gathers gently, and the engine lights at that peak', () => {
    const { rows, lit, fall } = land(560);
    expect(fall).toBeLessThan(70);
    // about a quarter of a second, engine out throughout
    expect(rows[lit].s).toBeGreaterThan(0.2); expect(rows[lit].s).toBeLessThan(0.4);
    for (let k = 1; k < lit; k++) {
      expect(rows[k].thrust).toBe(0);
      const gain = (rows[k].v - rows[k - 1].v) * 240;
      expect(gain).toBeGreaterThan(-1e-6); expect(gain).toBeLessThan(160.5);
    }
    // lit at the tuned share over the fall's own speed, and never faster after
    expect(rows[lit].v / fall).toBeGreaterThan(DEFAULTS.burnDrop - 0.03); expect(rows[lit].v / fall).toBeLessThan(DEFAULTS.burnDrop + 0.01);
    expect(Math.max(...rows.map((r) => r.v))).toBe(rows[lit - 1].v);
  });

  it('with the speed-up turned off it lights at the fall’s own speed and the burn is longer', () => {
    const plain = land(560, { burnDrop: 1 }), shipped = land(560);
    expect(plain.rows[plain.lit].v / plain.fall).toBeLessThan(1.02);
    expect(plain.sec).toBeGreaterThan(shipped.sec + 0.3);
  });

  it('reads both falls from the tune: clamped, and the booster’s path is told its own', () => {
    const world = {} as Tuned, was = fallLook.gather;
    readTune((_, d) => d, world);
    expect([world.tune.burnDrop, world.tune.boosterFall]).toEqual([1.6, 0.5]);
    expect(fallLook.gather).toBe(0.5);
    readTune((name, d) => (name === '--rocket-burn-drop' ? 0.2 : name === '--rocket-booster-fall' ? 0 : d), world);
    expect(world.tune.burnDrop).toBe(1);
    expect(fallLook.gather).toBe(0);
    fallLook.gather = was;
  });
});
