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
 * With `then`, the same ship flies home a second time from that height, as after a go-around: its rows follow the first landing's.
 * `way` is every step of the way home, both stages: the fall's speed, the speed over both axes, the nose's rate and how far it is off the pad.
 */
function land(up: number, { quick = false, burnDrop = DEFAULTS.burnDrop, burnEven = DEFAULTS.burnEven, thrust = 0, then = 0, fallGather = DEFAULTS.fallGather, flipTurn = DEFAULTS.flipTurn, vh = 900, clock = 10000 } = {}) {
  const ship = createShip(), world = createWorld(vh, 1440, 4000), time = { clock };
  world.tune.burnDrop = burnDrop; world.tune.burnEven = burnEven; world.tune.fallGather = fallGather; world.tune.flipTurn = flipTurn;
  world.dims.pad = { x: 1408, y: 790, g: 20, ok: true };
  const sky = { on: false, left: 1440, y: 100, moonN: 0, stow: { busy: false, req: false } } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => false });
  const pad = { tower: 'open', booster: true, stacked: false }, sent: { type: string; above: number }[] = [];
  const seq = { s: pad, send: (e: { type: string }) => { sent.push({ type: e.type, above: geo.catchY() - ship.y }); if (e.type === 'armsReach') pad.tower = 'closing'; return true; } } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  const landY = geo.landY();
  const rows: { s: number; v: number; thrust: number; above: number }[] = [];
  const way: { s: number; stage: string; vy: number; v: number; rate: number; off: number }[] = [];
  let sec = 0;
  const stage = () => ship.stage as string;
  for (const from of then ? [up, then] : [up]) {
    pad.tower = 'open';
    Object.assign(ship, { phase: 'land', x: 1320, y: landY - from, vx: 0, vy: 0, ang: -20, angV: 0, Tact: thrust });
    ship.arc.s = 1; ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = 100; ship.landT = time.clock;
    ship.yFlip = landY - world.tune.flipH;
    if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY - flipRoom(landY - ship.y));
    ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
    const dist = Math.max(60, ship.yFlip - ship.y), a = 0.8 * world.tune.grav, T = Math.max(0.5, world.tune.fallT) * (quick ? 0.7 : 1);
    ship.vTerm = clamp(a * (T - Math.sqrt(Math.max(0, T * T - (2 * dist) / a))), 60, 2600);
    ship.vy = Math.max(ship.vy, 80);
    let flipAt = -1;
    for (const till = sec + 20; stage() !== 'bounce' && sec < till;) {
      time.clock += 1000 / 240; sec += 1 / 240; phys.stepLand(1 / 240);
      way.push({ s: sec, stage: stage(), vy: ship.vy, v: Math.hypot(ship.vx, ship.vy), rate: ship.angV, off: ship.x - world.dims.pad.x });
      if (stage() === 'flip') { if (flipAt < 0) flipAt = sec; rows.push({ s: sec - flipAt, v: ship.vy, thrust: ship.Tact, above: landY - ship.y }); }
    }
  }
  const lit = rows.findIndex((r) => r.thrust > 0);
  return { rows, way, lit, fall: ship.vTerm, sec, sent, down: stage() === 'bounce' };
}

describe('the ship’s landing burn', () => {
  it.each([
    ['from high up', 560, {}],
    ['from half way', 330, {}],
    ['from low down', 180, {}],
    ['in a hurry, falling faster than the burn’s fastest', 700, { quick: true }],
    ['with no speed-up before the light', 560, { burnDrop: 1 }],
    ['with an engine still on from the flight', 100, { thrust: 3000 }],
    ['with one even slow-down, from high up', 560, { burnEven: 1 }],
    ['with one even slow-down, from low down', 180, { burnEven: 1 }],
    ['with the hold it had, from high up', 560, { burnEven: 0 }],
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

  /** The fall that keeps one speed and the turn upright with no top rate: what the burn's own numbers below were taken on. */
  const ONE_SPEED = { fallGather: 0, flipTurn: 0 };
  /** How long after the light the fall still goes at the speed it lit at, s: the steps on which the speed did not change at all. */
  const held = ({ rows, lit }: ReturnType<typeof land>) => { let n = 0; while (lit + n + 1 < rows.length && rows[lit + n + 1].v === rows[lit].v) n++; return n / 240; };

  it('brakes from the light: tuned to 0.7 the hold at the speed it lit at is cut by more than half, and as shipped (1) only the engine’s spool-up is left of it', () => {
    const was = land(560, { ...ONE_SPEED, burnEven: 0 }), mid = land(560, { ...ONE_SPEED, burnEven: 0.7 }), even = land(560, ONE_SPEED);
    // (the engine takes about a tenth of a second to carry the ship's weight: until then the air still does, at any setting)
    expect(held(was)).toBeGreaterThan(1.1);
    expect(held(mid)).toBeLessThan(0.6); expect(held(mid)).toBeLessThan(0.5 * held(was));
    expect(held(even)).toBeLessThan(0.12);
    // the same light, at the same speed and height: only what follows it differs
    expect([mid.lit, mid.rows[mid.lit].v, even.lit]).toEqual([was.lit, was.rows[was.lit].v, was.lit]);
    // the hardest it brakes is gentler, and the landing longer for it: about half a second at 0.7, about a second evened all the way
    const hardest = ({ rows, lit }: ReturnType<typeof land>) => { let m = 0; for (let k = lit + 1; k < rows.length; k++) m = Math.max(m, (rows[k - 1].v - rows[k].v) * 240); return m; };
    expect(hardest(was)).toBeGreaterThan(70); expect(hardest(mid)).toBeLessThan(45); expect(hardest(even)).toBeLessThan(37);
    expect(mid.sec - was.sec).toBeGreaterThan(0.4); expect(mid.sec - was.sec).toBeLessThan(0.65);
    expect(even.sec - was.sec).toBeGreaterThan(0.9); expect(even.sec - was.sec).toBeLessThan(1.2);
    // evened all the way the speed falls on every step from the spool-up to the touch speed: one slow-down, no second stretch at one speed
    const from = even.lit + Math.round(held(even) * 240) + 1, to = even.rows.findIndex((r, k) => k > even.lit && r.v < 12.5);
    expect(to).toBeGreaterThan(from + 600);
    for (let k = from; k < to; k++) expect(even.rows[k].v, `speed at ${even.rows[k].s.toFixed(3)} s`).toBeLessThan(even.rows[k - 1].v);
  });

  it('tuned to 0 the burn is the one it was: the same steps to the same touch', () => {
    const { rows, lit } = land(560, { ...ONE_SPEED, burnEven: 0 });
    expect([rows.length, lit]).toEqual([707, 72]);
    expect(rows[lit].v).toBeCloseTo(102.53773895512934, 9);
    expect(rows[rows.length - 2].v).toBeCloseTo(17.280342520492887, 9);
    expect(rows.reduce((a, r) => a + r.v, 0)).toBeCloseTo(57487.83870320893, 6);
  });

  it('leaves a landing from low down alone: there the gentle rate already brakes it from the light', () => {
    const was = land(180, { burnEven: 0 });
    for (const burnEven of [0.7, 1]) {
      const now = land(180, { burnEven });
      expect(now.rows.length).toBe(was.rows.length);
      expect(now.rows.every((r, k) => r.v === was.rows[k].v && r.above === was.rows[k].above && r.thrust === was.rows[k].thrust)).toBe(true);
    }
    // and nowhere is it braked harder than the gentle rate allows: a ship that lights faster than that rate can shed keeps the curve it had
    const fast = land(700, { quick: true, burnEven: 1 }), fastWas = land(700, { quick: true, burnEven: 0 });
    expect(fast.sec).toBeGreaterThanOrEqual(fastWas.sec);
  });

  it('fixes the rate once a landing: a second landing by the same ship, after a go-around, takes its own', () => {
    const high = land(560), both = land(560, { then: 180 });
    // on the second landing's own clock: the sway the fall is drawn with runs on the frame's time, and the nose takes it on into the turn upright
    const low = land(180, { burnEven: 0, clock: 10000 + high.sec * 1000 });
    expect(both.rows.length).toBe(high.rows.length + low.rows.length);
    both.rows.slice(high.rows.length).forEach((r, k) => expect(r.v).toBeCloseTo(low.rows[k].v, 6));
  });

  it('reads both falls from the tune: clamped, and the booster’s path is told its own', () => {
    const world = {} as Tuned, was = fallLook.gather;
    readTune((_, d) => d, world);
    expect([world.tune.burnDrop, world.tune.boosterFall, world.tune.burnEven]).toEqual([1.6, 0.5, 1]);
    expect(fallLook.gather).toBe(0.5);
    readTune((name, d) => (name === '--rocket-burn-drop' ? 0.2 : name === '--rocket-booster-fall' ? 0 : name === '--rocket-burn-even' ? 1.5 : d), world);
    expect(world.tune.burnDrop).toBe(1);
    expect(world.tune.burnEven).toBe(1);
    expect(fallLook.gather).toBe(0);
    fallLook.gather = was;
  });
});

describe('the way home gathers speed', () => {
  it.each([330, 460, 560, 700])('from %s px up: the fall only gains once under way, is no faster at its top, turns over gently, touches as softly and takes no longer', (up) => {
    const now = land(up), was = land(up, { fallGather: 0, flipTurn: 0 });
    expect(now.down).toBe(true);
    const flop = now.way.filter((r) => r.stage === 'flop'), flip = now.way.filter((r) => r.stage === 'flip');
    for (let k = 1; k < flop.length; k++) if (flop[k].s > 1) expect(flop[k].vy - flop[k - 1].vy, `${flop[k].s.toFixed(3)} s`).toBeGreaterThan(-1e-9);
    const top = (f: ReturnType<typeof land>) => Math.max(...f.way.map((r) => r.v));
    expect(top(now)).toBeLessThanOrEqual(top(was) + 1); // (the drop into the burn's light peaks where it did, to within a px/s)
    const touch = now.rows[now.rows.length - 2].v;
    expect(touch).toBeGreaterThan(12); expect(touch).toBeLessThan(18);
    expect(Math.abs(flip[flip.length - 1].off)).toBeLessThan(0.05);
    expect(Math.max(...flip.map((r) => Math.abs(r.rate)))).toBeLessThanOrEqual(DEFAULTS.flipTurn + 1e-6);
    expect(now.sec).toBeLessThanOrEqual(was.sec + 0.1);
    // (the change is there: the fall goes faster at its end than the one speed it had)
    if (up >= 560) expect(flop[flop.length - 1].vy).toBeGreaterThan(1.2 * was.fall);
  });

  it('without the turn\'s top rate the nose swung faster over the pad, and a very fast fall is still stopped by the burn', () => {
    const rate = (f: ReturnType<typeof land>) => Math.max(...f.way.filter((r) => r.stage === 'flip').map((r) => Math.abs(r.rate)));
    expect(rate(land(560, { flipTurn: 0 }))).toBeGreaterThan(220);
    for (const [up, vh] of [[1300, 1440], [2000, 2160]]) {
      const f = land(up, { vh });
      expect(f.down, `${up}`).toBe(true);
      expect(f.rows[f.rows.length - 2].v, `${up}`).toBeLessThan(20);
    }
  });
});
