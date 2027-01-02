import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeometry } from '../src/core/geometry';
import { HOME_ROOM, HOME_WAIT, flipRoom, orbitLeaves, orbitLeavesOver } from '../src/core/orbit';
import { createPhysics, fallSpeed, swayAt } from '../src/core/physics';
import { createMind, createShip, createWorld } from '../src/core/state';
import { DEFAULTS } from '../src/core/tune';

const H = 1 / 240;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
/** `nose`: as physics has it; `sway`: what the drawing adds to it (core/physics swayAt); `rate`: the nose's own, deg/s. One a frame, 60 a second. */
type Frame = { stage: string; nose: number; sway: number; rate: number };
type Call = { vh?: number; cy: number; stay?: number; seed?: number; quick?: boolean; at?: number; clock?: number };
/**
 * A whole flight in a window 1440 wide and `vh` high with the planet at `cy`: launched on its booster, and called home either out of its orbit, `stay` s after
 * joining it, or on the climb, `at` s into the flight. Then the way home to the touch, as the flight's own beginLand begins it and its frames step it: four
 * physics steps to a frame, all at the frame's own time (`clock`: when the flight begins, ms; the sway goes by it).
 */
function landing({ vh = 900, cy, stay = 14, seed = 1, quick = false, at = 0, clock = 0 }: Call, tune: Partial<ReturnType<typeof createWorld>['tune']> = {}) {
  let draw = seed * 2654435761 >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => { draw = (Math.imul(draw, 1664525) + 1013904223) >>> 0; return draw / 4294967296; });
  const cw = 1440, r = 55;
  const ship = createShip(), world = createWorld(vh, cw, 4000), time = { clock };
  Object.assign(world.tune, tune);
  world.dims.pad = { x: cw - 40, y: vh - 67, g: 20, ok: true };
  const sky = { on: true, left: cw - 40, y: cy, moonN: 0, glLeft: cw - 300, pos: { cx: cw + 1 + r / 5, cy, r }, gl: {}, whirl: 1, stow: { busy: false, req: false }, moonAt: () => {} } as unknown as Parameters<typeof createGeometry>[0]['sky'];
  const pad = { stacked: true, booster: true, tower: 'open' };
  const seq = { s: pad, send: () => true } as unknown as Parameters<typeof createPhysics>[0]['seq'];
  const geo = createGeometry({ ship, world, sky, booster: () => true, stacked: () => pad.stacked });
  const phys = createPhysics({ ship, world, mind: createMind(), sky, geo, time, now: () => time.clock, seq, burst: () => {} });
  Object.assign(ship, { phase: 'chase', x: world.dims.pad.x, y: geo.parkY(), launchT: 0, arc: { ...ship.arc, s: 0 } });
  let sec = 0, steps = 0, joined = -1, asked = -1, homeward = false;
  const step = () => { if (steps++ % 4 === 0) time.clock += 1000 / 60; sec += H; if (homeward) phys.stepLand(H); else phys.stepChase(H); };
  while (sec < 60 && (at > 0 ? sec < at && !ship.orbit.on : joined < 0 || sec - joined < stay)) {
    if (pad.stacked && sec >= world.tune.stageAt / 1000 - 1e-9) pad.stacked = false;
    step();
    if (joined < 0 && ship.orbit.on) joined = sec;
  }
  ship.landQuick = quick;
  for (; ship.orbit.on && sec < 150; step()) {
    if (asked < 0) asked = sec;
    ship.orbit.hurry = true;
    if (orbitLeavesOver(ship.orbit, ship.x, ship.y, ship.vx, r, cw)) break;
    if (orbitLeaves(ship.orbit, ship.x, r, cw) && !(ship.y > geo.catchY() - HOME_ROOM && sec - asked < HOME_WAIT)) break;
  }
  while (steps % 4) step();
  const landY = geo.landY(), round = ship.orbit.on;
  ship.phase = 'land'; ship.arc.s = 1; ship.orbit.on = false; ship.thrNow = 0; ship.acc = 0; ship.man = null;
  ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = cy; ship.landT = time.clock + 1000 / 60;
  ship.yFlip = landY - world.tune.flipH;
  if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY - flipRoom(landY - ship.y));
  ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
  ship.vTerm = fallSpeed(Math.max(60, ship.yFlip - ship.y), Math.max(0.5, world.tune.fallT) * (quick ? 0.7 : 1), world.tune.grav);
  ship.landRound = round;
  if (round && ship.stage === 'flop') { ship.vx = phys.went.vx; ship.vy = phys.went.vy; } else if (round) ship.vy = Math.max(ship.vy, 80);
  homeward = true;
  const frames: Frame[] = [];
  let touch: { nose: number; v: number } | null = null;
  for (let f = 0; f < 3600 && !touch; f++) {
    for (let k = 0; k < 4 && !touch; k++) {
      const v = ship.vy;
      step();
      if ((ship.stage as string) === 'bounce') touch = { nose: ship.ang, v };
    }
    frames.push({ stage: ship.stage, nose: ship.ang, sway: swayAt(ship, world.tune.deorbit, time.clock), rate: ship.angV });
  }
  vi.restoreAllMocks();
  return { frames, touch: touch!, flip: frames.findIndex((q) => q.stage !== 'flop'), vTerm: ship.vTerm };
}

// Mid page and page end; called out of orbit (the button, and the pointer's quicker call) and on the climb; laps drawn three ways; the sway at several phases.
const CALLS: Call[] = [];
for (const cy of [336, 660]) {
  for (const [stay, seed] of [[14, 1], [30, 2], [44, 3]]) for (const quick of [false, true]) CALLS.push({ cy, stay, seed, quick, clock: 211 * CALLS.length });
  for (const at of [2.5, 3.5, 4.5]) for (const quick of [false, true]) CALLS.push({ cy, at, quick, clock: 211 * CALLS.length });
}

afterEach(() => vi.restoreAllMocks());

describe('the turn upright over the pad', () => {
  it('is drawn with no step out of the sway of the fall: at most --rocket-flip-turn, and never back the way it came', () => {
    let seen = 0, swayed = 0;
    for (const c of CALLS) {
      const { frames, flip, vTerm } = landing(c);
      if (flip < 1) continue; // (called too low to fall belly first)
      seen++;
      const drawn = frames.map((q) => q.nose + q.sway), name = JSON.stringify(c);
      // (a ship that falls faster than 200 px/s turns upright faster in proportion, or it would light too low to stop: one call here, by 2%)
      const top = DEFAULTS.flipTurn * Math.max(1, vTerm / 200);
      for (let i = Math.max(1, flip - 60); i < frames.length; i++) expect(Math.abs(wrap(drawn[i] - drawn[i - 1])) * 60, `${name}, frame ${i - flip} of the flip`).toBeLessThanOrEqual(top + 1e-6);
      // the sway is all there up to the flip (none of it is eased away first), and none of it after
      if (frames.slice(Math.max(0, flip - 60), flip).some((q) => Math.abs(q.sway) > 2)) swayed++;
      expect(frames.slice(flip).every((q) => q.sway === 0), name).toBe(true);
      // upright from here, the way it turns, from the last frame of the fall on (in all of these the nose has done its turn to belly first by then)
      const way = Math.sign(wrap(-drawn[flip - 1]));
      let turned = 0, most = 0;
      for (let i = flip; i < frames.length; i++) {
        turned += way * wrap(drawn[i] - drawn[i - 1]);
        most = Math.max(most, turned);
        expect(most - turned, `${name}, frame ${i - flip} of the flip`).toBeLessThanOrEqual(0.5);
      }
    }
    expect(seen).toBeGreaterThanOrEqual(20);
    expect(swayed).toBeGreaterThanOrEqual(15);
  });

  // (the turn's rate from off, 0, through the lowest values that can be set to the most; the fall's gathering from off to all of it)
  it('has the ship upright at the touch, and no faster than as shipped, whatever --rocket-flip-turn and --rocket-fall-gather are', () => {
    const calls: Call[] = [{ cy: 336 }, { cy: 660 }, { cy: 336, at: 3.5 }, { cy: 660, stay: 30, seed: 2, quick: true }, { vh: 500, cy: 200, stay: 30, seed: 2 }, { vh: 500, cy: 275, at: 3.5 }, { vh: 720, cy: 158, stay: 30, seed: 2, quick: true }, { vh: 1440, cy: 792, quick: true }];
    for (const c of calls) {
      for (const fallGather of [0, 1]) {
        const shipped = landing(c, { fallGather }).touch;
        for (const flipTurn of [0, 1, 10, 30, 60, DEFAULTS.flipTurn, 600]) {
          const { touch } = landing(c, { fallGather, flipTurn }), name = `${JSON.stringify(c)}, fall-gather ${fallGather}, flip-turn ${flipTurn}`;
          expect(touch, name).toBeTruthy();
          // (it sets down tipped 4 deg toward the arms, which right it as they hold it)
          expect(Math.abs(touch.nose - 4), name).toBeLessThanOrEqual(3);
          expect(touch.v, name).toBeLessThanOrEqual(shipped.v + 1);
        }
      }
    }
  });
});
