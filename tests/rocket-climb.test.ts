import { describe, expect, it } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { createPhysics } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';

/** A stack on the pad, launched at clock 0. `dt` is the physics step, s. */
function launch() {
  const ship = createShip(), world = createWorld(900, 1440, 4000), time = { clock: 0 };
  world.dims.pad = { x: 1408, y: 790, g: 20, ok: true };
  const sky = { on: false, left: 1440, y: 100, moonN: 0, glLeft: 1140, stow: { busy: false, req: false } } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => true });
  const seq = { s: { stacked: true, booster: true }, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: 1408, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  const from = ship.y, dt = 1 / 240;
  /** Height above the seat after `s` seconds. */
  const fly = (s: number) => { while (time.clock / 1000 < s - 1e-9) { time.clock += dt * 1000; phys.stepChase(dt); } return from - ship.y; };
  return { ship, world, geo, fly, seq, time, phys };
}

describe('the climb on the booster', () => {
  it('goes straight up until it is past the tower', () => {
    const { ship, fly } = launch();
    for (let s = 0.1; fly(s) < 42; s += 0.1) expect(ship.x).toBe(1408);
  });

  it('creeps off the pad, gathers speed all the way and is at the parting height on time', () => {
    const { ship, world, fly } = launch(), T = world.tune.stageAt / 1000, up = world.tune.stageUp;
    const heights = [0.25, 0.5, 0.75, 1].map((p) => fly(p * T));
    expect(heights[0]).toBeLessThan(up * 0.03);
    expect(heights[1]).toBeLessThan(up * 0.15);
    const legs = heights.map((h, i) => h - (heights[i - 1] ?? 0));
    for (let i = 1; i < legs.length; i++) expect(legs[i]).toBeGreaterThan(legs[i - 1] * 1.5);
    expect(Math.abs(heights[3] - up)).toBeLessThan(up * 0.03);
    // over toward the middle of the window by now, a little
    expect(1408 - ship.x).toBeGreaterThan(3); expect(1408 - ship.x).toBeLessThan(20);
    expect(Math.abs(ship.ang)).toBeLessThan(6);
  });
});

describe('the pad seen from high up', () => {
  it('goes off into the distance: smaller, down and to the right', () => {
    const { world, geo } = launch();
    const foot = geo.farY(29.56), top = geo.farY(-45);
    expect(foot).toBeCloseTo(geo.artY(29.56), 6);
    expect(top).toBeCloseTo(geo.artY(-45), 6);
    world.far = 0.5;
    expect(geo.farY(29.56)).toBeGreaterThan(foot + 5); expect(geo.farX()).toBeGreaterThan(1408 + 8);
    expect(geo.farY(29.56) - geo.farY(-45)).toBeCloseTo((foot - top) / 2, 6);
  });

  it('stops short of the button a long way off: a booster in its arms is never under the button’s top edge, and the pad as shipped is where it was', () => {
    const { world, geo } = launch(), edge = geo.artY(29.56), bells = () => geo.farY(5.7 - 40.42 + 22.5);
    // (as shipped the pad is seen at 0.55 of its size at its smallest: its foot 17 px x 0.45 under the edge, as before)
    world.far = 0.55;
    expect(geo.farY(29.56) - edge).toBeCloseTo(17 * 0.45, 6);
    // out of sight at the page's end (0.15) its foot used to be 14 px under the edge, the caught booster with it, over the button's corner
    world.far = 0.15;
    expect(bells()).toBeLessThan(edge - 2.9); expect(bells()).toBeGreaterThan(edge - 3.1);
    // and on the way there the bells are never under 3 px clear, with no jump
    let was = NaN;
    for (let f = 1; f >= 0.15; f -= 0.01) {
      world.far = f;
      expect(bells(), `bells at ${f.toFixed(2)}`).toBeLessThan(edge - 2.9);
      const y = geo.farY(29.56); if (was === was) expect(Math.abs(y - was)).toBeLessThan(0.3); was = y;
    }
  });
});

describe('from the parting to the planet', () => {
  it.each([['high up', 150], ['half way down', 480], ['right by the pad', 690]])('with the planet %s it gets there smoothly, and over the top of a full arc', (_, place) => {
    const { ship, geo, fly, seq, time, phys } = launch(), T = 4;
    ship.ctl.ty0 = place; ship.ctl.ty = place; ship.ctl.tx = 1395;
    fly(T); seq.s.stacked = false;
    let left = 0, v = Math.hypot(ship.vx, ship.vy), top = ship.y, out = ship.x, fast = 0, jump = 0, sec = 0;
    while (ship.arc.s < 1 && sec < 9) {
      time.clock += 1000 / 240; sec += 1 / 240; phys.stepChase(1 / 240);
      const w = Math.hypot(ship.vx, ship.vy);
      if (ship.arc.s < 1) { jump = Math.max(jump, Math.abs(w - v)); fast = Math.max(fast, w); top = Math.min(top, ship.y); out = Math.min(out, ship.x); left = Math.min(left, ship.ang); }
      v = w;
    }
    expect(Math.abs(ship.y - place)).toBeLessThan(6); expect(Math.abs(ship.x - 1395)).toBeLessThan(4);
    expect(jump).toBeLessThan(6); expect(fast).toBeLessThan(245);
    expect(out).toBeLessThan(1345); expect(out).toBeGreaterThan(1230);
    // never over onto its back, away from the planet
    expect(left).toBeGreaterThan(-60);
    expect(geo.catchY() - top).toBeGreaterThan(300);
  });
});

describe('the nose on the way to a post with no planet', () => {
  /** The furthest the nose is off the way the ship goes while it is going at over 60 px/s, from 0.3 s after the parting, deg; and the fastest the nose turns, deg/s. */
  const fly = (place: number, lead: number) => {
    const { ship, world, fly, seq, time, phys } = launch();
    world.tune.noseLead = lead; ship.ctl.ty0 = place; ship.ctl.ty = place; ship.ctl.tx = 1395;
    fly(4); seq.s.stacked = false;
    let off = 0, turn = 0;
    for (let sec = 0; ship.arc.s < 1 && sec < 9; sec += 1 / 240) {
      time.clock += 1000 / 240; phys.stepChase(1 / 240);
      if (ship.arc.s >= 1) break;
      let d = ship.ang - (Math.atan2(ship.vx, -ship.vy) * 180) / Math.PI; while (d > 180) d -= 360; while (d < -180) d += 360;
      if (sec > 0.3 && Math.hypot(ship.vx, ship.vy) > 60) off = Math.max(off, Math.abs(d));
      turn = Math.max(turn, Math.abs(ship.angV));
    }
    return { off, turn };
  };
  it('is far nearer its path through the turn over the top, and turns no faster than out of orbit', () => {
    // (a post half way down the window: the way goes over the top and down onto it; the nose was 82 degrees behind it there, turning at up to 200 deg/s)
    const now = fly(480, 1), was = fly(480, 0);
    expect(now.off).toBeLessThan(35); expect(was.off).toBeGreaterThan(70);
    expect(now.turn).toBeLessThanOrEqual(170.5); expect(was.turn).toBeGreaterThan(190);
    expect(fly(150, 1).off).toBeLessThan(18);
  });
});

describe('the page scrolled while it is up there', () => {
  it.each([['on the way up, to far down', 1.5, 150, 640], ['on the way up, to the top', 2.5, 600, 120], ['once there, down', 9, 150, 640], ['once there, up', 9, 640, 150]])('%s: it goes there at about the pace it went up at, no faster', (_, at, from, to) => {
    const { ship, seq, fly, time, phys } = launch();
    ship.ctl.ty0 = ship.ctl.ty = ship.ctl.tyRaw = ship.ctl.thumb = from; ship.ctl.tx = 1395;
    fly(4); seq.s.stacked = false;
    const parting = Math.hypot(ship.vx, ship.vy);
    let fast = 0, jump = 0, v = parting;
    for (let sec = 0; sec < at + 14; sec += 1 / 240) {
      if (sec > at) ship.ctl.ty0 = ship.ctl.ty = ship.ctl.tyRaw = ship.ctl.thumb = to;
      time.clock += 1000 / 240; phys.stepChase(1 / 240);
      const w = Math.hypot(ship.vx, ship.vy);
      if (sec > at) { fast = Math.max(fast, w); jump = Math.max(jump, Math.abs(w - v)); }
      v = w;
    }
    expect(fast).toBeLessThan(parting * 1.35);
    expect(jump).toBeLessThan(12);
    expect(Math.abs(ship.y - to)).toBeLessThan(40);
  });
});
