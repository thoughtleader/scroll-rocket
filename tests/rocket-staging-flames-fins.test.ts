import { describe, expect, it } from 'vitest';
import { authorityDeg, finAngle, finDemand, lookAheadMs } from '../src/assets/fins';
import { coolValue, envelopes, flameValue } from '../src/assets/flames';
import { looks } from '../src/assets/looks';
import { frontOpening, hotStage, openingGain, partMs, stageValue } from '../src/assets/staging-light';
import { exhaustReveal, finSteer, stageCue } from '../src/booster3d';
import { PIVOT_GAP, boosterFromShip, catchPose, createBoosterPath, type PathInput } from '../src/core/boosterPath';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';
import { EDGE_MS, IGNITE_MS, NARROW_MS, PLAIN, type Setting, type Weights, burnWeights, coolLook, createFlame3D, flameLook, flutterAt } from '../src/flame3d';

const only = (s: Setting): Weights => ({ air: 0, high: 0, brake: 0, landing: 0, [s]: 1 });
/** A burn well under way: no first light, the braking edge out, the landing burn not yet narrowed, a working throttle. */
const steady = { igniteMs: 1e9, ign: 0, brakeMs: 1e9, landMs: 0, th: 1, len: 3, heat: 0.7, k: 1 };

// ---- the light in the staging ring (assets/staging-light, booster3d) ----
describe('the staging light', () => {
  it('is dark at both ends of its clock and holds the last key past them', () => {
    for (const lane of [1, 2, 3, 4, 6, 8] as const) {
      expect(stageValue(-50, lane)).toBe(0);
      expect(stageValue(0, lane)).toBe(0);
      expect(stageValue(300, lane)).toBe(0);
      expect(stageValue(900, lane)).toBe(0);
    }
    expect(partMs).toBe(120);
    expect(hotStage.at(-1)![0]).toBe(300);
  });

  it('shows through the opening that faces us first, then the pair beside it, then the outer pair', () => {
    const front = frontOpening(0);
    expect(openingGain(26, front, front)).toBeGreaterThan(0.9);
    expect(openingGain(26, front + 1, front)).toBe(0);
    expect(openingGain(52, front + 1, front)).toBeGreaterThan(0.8);
    expect(openingGain(52, front + 2, front)).toBe(0);
    expect(openingGain(78, front + 2, front)).toBeGreaterThan(0.9);
    // the opening on the other side of the front one, across the wrap from 0 to 9
    expect(openingGain(52, 9, 0)).toBe(openingGain(52, 1, 0));
  });

  it('counts the front opening off the roll, and wraps', () => {
    expect(frontOpening(0)).toBe(0);
    expect(frontOpening(-36)).toBe(1);
    expect(frontOpening(36)).toBe(9);
    expect(frontOpening(360)).toBe(0);
    expect(frontOpening(17)).toBe(0); // within half a pitch of opening 0
    expect(frontOpening(19)).toBe(9);
  });

  it('runs its glint across the steel, brightest as it passes the middle, and brings the jets in after the light', () => {
    expect(stageValue(26, 5)).toBe(-4);
    expect(stageValue(120, 5)).toBe(0.5);
    expect(stageValue(260, 5)).toBe(4.1);
    expect(stageValue(96, 6)).toBeGreaterThan(stageValue(52, 6));
    expect(stageValue(96, 6)).toBeGreaterThan(stageValue(200, 6));
    // the jets: nothing while the light spreads, full at the parting, gone by 235 ms
    expect(stageValue(78, 8)).toBe(0);
    expect(stageValue(120, 8)).toBeGreaterThan(0.9);
    expect(stageValue(235, 8)).toBe(0);
  });

  it('starts only when its clock is seen to cross the start', () => {
    const was = { on: false, ms: -40 };
    expect(stageCue(was, 8, 1, false)).toBe(2);
    expect(stageCue({ on: true, ms: 8 }, 24, 1, false)).toBe(1);
    expect(stageCue({ on: true, ms: 290 }, 300, 1, false)).toBe(1);
    expect(stageCue({ on: true, ms: 300 }, 316, 1, false)).toBe(0);
    // a redraw of the same frame changes nothing
    expect(stageCue({ on: true, ms: 8 }, 8, 1, false)).toBe(1);
  });

  it('is left out when the start was missed, under reduced motion, at strength 0 and without a clock', () => {
    // held for height at -30 ms, then let go at the parting: the clock arrives at 119
    expect(stageCue({ on: false, ms: -30 }, 119, 1, false)).toBe(0);
    expect(stageCue({ on: false, ms: 119 }, 136, 1, false)).toBe(0);
    // the first frame ever seen is already inside
    expect(stageCue({ on: false, ms: NaN }, 10, 1, false)).toBe(0);
    expect(stageCue({ on: false, ms: -40 }, 8, 1, true)).toBe(0);
    expect(stageCue({ on: true, ms: 8 }, 24, 1, true)).toBe(0);
    expect(stageCue({ on: false, ms: -40 }, 8, 0, false)).toBe(0);
    expect(stageCue({ on: false, ms: -40 }, undefined, 1, false)).toBe(0);
  });

  it('holds the ship\'s exhaust back until the gap opens, and only while the cue runs', () => {
    expect(exhaustReveal(true, 60)).toBe(0);
    expect(exhaustReveal(true, 120)).toBe(0);
    expect(exhaustReveal(true, 200)).toBeCloseTo(0.35, 5);
    expect(exhaustReveal(true, 260)).toBe(1);
    expect(exhaustReveal(true, 300)).toBe(1);
    expect(exhaustReveal(true, 301)).toBe(1);
    expect(exhaustReveal(true, -500)).toBe(1);
    // no cue (missed, reduced, off): the exhaust is as the flight lights it
    expect(exhaustReveal(false, 60)).toBe(1);
    expect(exhaustReveal(true, undefined)).toBe(1);
  });
});

// ---- the grid fins (assets/fins, core/boosterPath, booster3d) ----
const PAD_U = (20 / 29.2) * 0.86, PAD = { x: 1408, button: 860 };
const artY = (y: number) => PAD.button + (y - 29.56) * PAD_U;
const { arms, mast } = catchPose(PAD.x, artY, PAD_U);
const input: PathInput = {
  ...boosterFromShip({ x: PAD.x - 40, y: arms.y - 520 - PIVOT_GAP, vx: -55, vy: -200, a: -14, va: -12, u: 1 }),
  roll: 360, shade: 1, z: 400, arms: { ...arms, z: 440 }, mast, bounds: { left: 1150, right: 1440, top: 0, bottom: PAD.button },
};

describe('the booster steers with its fins', () => {
  const path = createBoosterPath(input), T = path.duration;

  it('reads the turn off the path: the heading\'s own rate of change', () => {
    for (const p of [0.1, 0.3, 0.45, 0.6, 0.7, 0.9]) {
      const d = 0.004 / T, slope = (path.at(p + d).a - path.at(p - d).a) / (2 * d * T);
      expect(path.turnRate(p)).toBeCloseTo(slope, 0);
    }
  });

  it('looks ahead on the same clock, and stays inside the path at its ends', () => {
    const ahead = lookAheadMs / 1000;
    expect(path.turnRate(0.4, ahead)).toBeCloseTo(path.turnRate(0.4 + ahead / T), 6);
    expect(Number.isFinite(path.turnRate(1, 5))).toBe(true);
    expect(Number.isFinite(path.turnRate(0, -5))).toBe(true);
    expect(Number.isFinite(path.turnRate(-3))).toBe(true);
  });

  it('leaves a click\'s extra turn out of it', () => {
    const flip = { from: 0.4, to: 0.6 }, spun = createBoosterPath({ ...input, flip });
    // the body goes round once more, the fins' reading is that of the plain path
    expect(Math.abs(spun.at(0.5).a - path.at(0.5).a)).toBeGreaterThan(90);
    expect(spun.turnRate(0.5)).toBeCloseTo(path.turnRate(0.5), 6);
  });

  it('gives the landing burn\'s time, inside the flight', () => {
    expect(path.burnAt).toBeGreaterThan(0);
    expect(path.burnAt).toBeLessThan(T);
    expect(path.at((path.burnAt + 0.2) / T).throttle).toBeGreaterThan(path.at((path.burnAt - 0.05) / T).throttle);
  });

  it('swings the fins against the turn, most of all just before the landing burn, and brings them back after it', () => {
    const burn = 2000, rate = 120;
    const far = finSteer(rate, burn - 480, burn, 1), near = finSteer(rate, burn - 105, burn, 1), after = finSteer(rate, burn + 440, burn, 1);
    expect(far).toBeLessThan(0);
    expect(finSteer(-rate, burn - 105, burn, 1)).toBeCloseTo(-near, 9);
    expect(Math.abs(near)).toBeGreaterThan(Math.abs(far) * 1.5);
    expect(Math.abs(finSteer(rate, burn - 55, burn, 1))).toBeLessThanOrEqual(Math.abs(near));
    expect(after).toBeCloseTo(0, 9);
    expect(authorityDeg(105)).toBe(34);
    // a faster turn asks for more, but never more than the fin has
    expect(Math.abs(finDemand(400, burn - 105, burn))).toBeGreaterThan(Math.abs(finDemand(60, burn - 105, burn)));
    expect(Math.abs(finDemand(1e6, burn - 105, burn))).toBeLessThanOrEqual(34);
  });

  it('keeps them flat with no turn, in the first moments after parting, at strength 0, and never past 75 degrees', () => {
    expect(finSteer(0, 1000, 2000, 1.7)).toBeCloseTo(0, 9);
    expect(finSteer(3, 1000, 2000, 1.7)).toBeCloseTo(0, 9); // inside the dead band
    expect(finSteer(200, 20, 2000, 1.7)).toBeCloseTo(0, 9);
    expect(finSteer(200, 1895, 2000, 0)).toBeCloseTo(0, 9);
    expect(Math.abs(finSteer(1e6, 1895, 2000, 1e6))).toBe(75);
    expect(Math.abs(finSteer(1e6, 1895, 2000, DEFAULTS.finSteer))).toBeLessThan(75);
    // a strong strength bends towards the stop: a small demand is drawn several times as large, the fin's most still has room
    const small = finDemand(40, 1500, 2000);
    expect(Math.abs(finSteer(40, 1500, 2000, 1))).toBeCloseTo(Math.abs(small), 0);
    expect(Math.abs(finSteer(40, 1500, 2000, DEFAULTS.finSteer))).toBeGreaterThan(Math.abs(small) * 2.5);
    expect(Math.abs(finSteer(1e6, 1895, 2000, DEFAULTS.finSteer))).toBeGreaterThan(60);
  });

  it('turns the pair across the screen, the two the same way as drawn, whichever pair the roll has put there', () => {
    // no roll: right and left (their stalks point opposite ways, so opposite signs are one turn on screen), front and back at rest
    expect(finAngle(30, 0, 0, 0)).toBeCloseTo(30, 9);
    expect(finAngle(30, 1, 0, 0)).toBeCloseTo(-30, 9);
    expect(finAngle(30, 2, 0, 0)).toBeCloseTo(0, 9);
    expect(finAngle(30, 3, 0, 0)).toBeCloseTo(0, 9);
    // a quarter turn of roll: the other pair
    expect(Math.abs(finAngle(30, 0, 90, 0))).toBeLessThan(1e-9);
    expect(Math.abs(finAngle(30, 2, 90, 0))).toBeCloseTo(30, 9);
    expect(finAngle(30, 2, 90, 0)).toBeCloseTo(-finAngle(30, 3, 90, 0), 9);
    // folded fins do not steer
    expect(finAngle(30, 0, 0, 1)).toBeCloseTo(0, 9);
  });
});

// ---- the flame's looks by setting (assets/flames, flame3d) ----
describe('the flame by setting', () => {
  it('takes the host\'s word for the burn, and otherwise reads it off the air and the brake', () => {
    expect(burnWeights({ e: 1, brake: false })).toEqual(only('air'));
    expect(burnWeights({ e: 0, brake: false })).toEqual(only('high'));
    expect(burnWeights({ e: 0, brake: true })).toEqual(only('brake'));
    expect(burnWeights({ e: 1, brake: true })).toEqual(only('landing'));
    expect(burnWeights({ e: 0, brake: true, burn: 'air' })).toEqual(only('air'));
    for (const e of [0, 0.2, 0.5, 0.63, 0.9, 1, 1.4, -0.3]) {
      const w = burnWeights({ e, brake: false });
      expect(w.air + w.high + w.brake + w.landing).toBeCloseTo(1, 9);
      expect(w.air).toBeGreaterThanOrEqual(0);
      expect(w.high).toBeGreaterThanOrEqual(0);
    }
    // above the clouds, where the ship parts (e about 0.6), it is already mostly the high look
    expect(burnWeights({ e: 0.5, brake: false }).high).toBeGreaterThan(0.7);
  });

  it('is the plain plume at strength 0, in every setting and at every moment', () => {
    for (const s of ['air', 'high', 'brake', 'landing'] as const) for (const ms of [0, 60, 115, 400, 2000]) {
      const look = flameLook(only(s), { igniteMs: ms, ign: 1, brakeMs: ms, landMs: ms, th: 0.3, len: 0.3, heat: 0.4, k: 0 });
      expect(look).toEqual({ ...PLAIN, heat: 0.4 });
    }
  });

  it('is longer and narrower in air, broader and thinner above the clouds, and a short wide white bell at the brake', () => {
    const air = flameLook(only('air'), steady), high = flameLook(only('high'), steady), brake = flameLook(only('brake'), steady);
    // length over width: the lance, then the broad plume, then the bell
    expect(air.len / air.wid).toBeGreaterThan(2 * (high.len / high.wid));
    expect(high.len / high.wid).toBeGreaterThan(1.5 * (brake.len / (brake.wid * brake.edge)));
    expect(brake.len).toBeLessThan(high.len);
    expect(brake.wid * brake.edge).toBeGreaterThan(high.wid);
    // translucent and pale high up; the bell is mostly core, with a pale feathered edge
    expect(high.outer).toBeLessThan(0.8);
    expect(high.pale).toBeGreaterThan(0.1);
    expect(high.pale).toBeLessThan(0.3); // but still the accent: the pink stays on the exhaust
    expect(air.pale).toBe(0);
    expect(brake.coreR).toBeGreaterThan(air.coreR * 1.3);
    expect(brake.bell).toBe(1);
    expect(brake.soft).toBeGreaterThan(high.soft);
    expect(air.bell).toBe(0);
  });

  it('never lengthens a plume the host has clipped', () => {
    for (const s of ['air', 'high', 'brake', 'landing'] as const) for (let ms = 0; ms <= 1200; ms += 20) for (const th of [0.1, 0.28, 0.45, 1]) {
      expect(flameLook(only(s), { igniteMs: ms, ign: 1, brakeMs: ms, landMs: ms, th, len: th, heat: 0.5, k: 1 }).len).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('grows the braking burn\'s soft edge without touching its length', () => {
    const at = (ms: number) => flameLook(only('brake'), { ...steady, brakeMs: ms });
    expect(at(0).edge).toBeCloseTo(0.8, 9);
    expect(at(EDGE_MS / 2).edge).toBeGreaterThan(at(0).edge);
    expect(at(EDGE_MS).edge).toBeCloseTo(1.15, 9);
    expect(at(5000).edge).toBeCloseTo(1.15, 9);
    expect(at(0).len).toBe(at(EDGE_MS).len);
    expect(at(0).soft).toBeLessThan(at(EDGE_MS).soft);
    // only the braking burn has it
    expect(flameLook(only('high'), { ...steady, brakeMs: 0 }).edge).toBe(1);
  });

  it('catches twice at a first light in air, white at the heart, and is over in 900 ms', () => {
    const at = (ms: number) => flameLook(only('air'), { ...steady, igniteMs: ms, ign: 1 });
    const held = flameLook(only('air'), steady);
    expect(at(0).len).toBe(0);
    expect(at(58).len).toBeGreaterThan(at(115).len * 1.5); // lit, then it falls back
    expect(at(180).len).toBeGreaterThan(at(115).len * 2); // and catches again
    expect(at(275).len).toBeLessThan(at(180).len);
    expect(at(180).heat).toBeGreaterThan(0.9); // a white core
    expect(at(60).coreR).toBeGreaterThan(held.coreR); // concentrated: more of the plume is core
    expect(at(115).die).toBeGreaterThan(0.3); // the edge flickers as it falls back
    expect(at(115).outer).toBeLessThan(at(180).outer);
    expect(at(IGNITE_MS)).toEqual(held);
    expect(at(5000)).toEqual(held);
    // not a first light (a burn high up, or the brake): nothing of it
    expect(flameLook(only('air'), { ...steady, igniteMs: 115, ign: 0 })).toEqual(held);
    expect(flameLook(only('air'), { ...steady, igniteMs: -1, ign: 1 })).toEqual(held);
    expect(IGNITE_MS).toBe(envelopes.ignition.at(-1)![0]);
    expect(flameValue('ignition', 115, 1)).toBeCloseTo(0.16, 9);
    // the host grows the plume itself: between the catches the look leaves its length alone
    expect(at(58).len).toBeCloseTo(held.len, 9);
    expect(at(180).len).toBeCloseTo(held.len, 9);
    expect(at(430).len).toBeCloseTo(held.len, 9);
    expect(at(115).len / held.len).toBeCloseTo(0.16 / (0.34 + (0.58 - 0.34) * (57 / 122)), 6);
    expect(at(180).wid).toBeGreaterThan(0.8 * held.wid);
  });

  it('narrows a landing burn as it goes and flutters once before it is out', () => {
    const at = (landMs: number, th: number, len = 3) => flameLook(only('landing'), { ...steady, landMs, th, len });
    expect(at(0, 1).wid).toBeCloseTo(1, 9);
    expect(at(NARROW_MS / 2, 1).wid).toBeLessThan(at(0, 1).wid);
    expect(at(NARROW_MS, 1).wid).toBeCloseTo(0.68, 9);
    // the flutter, as the throttle falls away: a working burn is steady, then a dip, back, a smaller dip
    const r = (share: number) => at(NARROW_MS, share * 0.6);
    expect(r(1).len).toBe(1);
    expect(r(0.7).len).toBe(1);
    expect(r(0.47).len).toBeCloseTo(0.45, 9);
    expect(r(0.37).len).toBeGreaterThan(0.95);
    expect(r(0.27).len).toBeCloseTo(0.7, 9);
    expect(r(0.47).die).toBeGreaterThan(0.5);
    expect(r(0.7).die).toBe(0);
    // or as the plume shortens against the ground under a throttle that holds
    expect(flutterAt(1, 0.7 * 0.47)).toBeCloseTo(0.47, 9);
    expect(at(NARROW_MS, 1, 0.7 * 0.47).len).toBeCloseTo(0.45, 9);
    // no other burn flutters
    expect(flameLook(only('air'), { ...steady, th: 0.47 * 0.6 }).len).toBe(1);
  });
});

// ---- the bells after cutoff (assets/flames, flame3d) ----
describe('the engines cooling', () => {
  it('leaves a light that is strongest at cutoff, fades and is gone in 680 ms', () => {
    const w = only('air');
    expect(coolLook(-1, w, 1).a).toBe(0); // still burning
    expect(coolLook(0, w, 1).a).toBeCloseTo(0.92 * 0.86, 9);
    expect(coolLook(225, w, 1).a).toBeLessThan(coolLook(60, w, 1).a);
    expect(coolLook(680, w, 1).a).toBe(0);
    expect(coolLook(5000, w, 1).a).toBe(0);
    // the band draws down toward the lip as it cools
    expect(coolLook(0, w, 1).band).toBeCloseTo(1.35, 9);
    expect(coolLook(680, w, 1).band).toBeCloseTo(0.4, 9);
    expect(coolValue('air', -5, 1)).toBe(0);
  });

  it('is brightest after the braking burn, faint after a burn high up, and off at strength 0', () => {
    expect(coolLook(60, only('brake'), 1).a).toBeGreaterThan(coolLook(60, only('landing'), 1).a);
    expect(coolLook(60, only('landing'), 1).a).toBeGreaterThan(coolLook(60, only('high'), 1).a);
    expect(coolLook(60, only('brake'), 0).a).toBe(0);
    expect(coolLook(0, only('brake'), 1.5).a).toBe(1);
  });

  // the flame itself, as the planet and the booster drive it: frames at 60 a second on the frame's own clock
  const pal = { paper: [0.98, 0.97, 0.95], core: [0.96, 0.8, 0.8], accent: [0.84, 0, 0.16], muted: [0.42, 0.42, 0.4], ink: [0.1, 0.1, 0.1] } as unknown as Parameters<typeof createFlame3D>[0];
  const lit = { len: 3, wid: 1.3, th: 1, dying: 0, e: 1, brake: false, flick: 1, core: 0.62, parts: 1 };
  const run = (flame: ReturnType<typeof createFlame3D>, t0: number, s: number, f: typeof lit, opacity: number, reduced = false) => {
    let t = t0;
    for (; t < t0 + s; t += 1 / 60) flame.update(f, { t, opacity, reduced, base: 0 });
    return t;
  };

  it('shows in the bells only after a working burn is cut, and a relight puts it out', () => {
    // (at the recorded length: the hold that makes it readable has its own tests)
    looks.flame = looks.cooling = looks.coolHold = 1;
    const flame = createFlame3D(pal);
    // never lit: nothing is owed
    let t = run(flame, 10, 0.5, { ...lit, th: 0 }, 0);
    expect(flame.glow.visible).toBe(false);
    t = run(flame, t, 1.5, lit, 1);
    expect(flame.glow.visible).toBe(false);
    expect(flame.look().glow).toBe(0);
    // the cut: the glow is there at once, the group still drawn for it though the flame is gone
    t = run(flame, t, 0.1, { ...lit, th: 0 }, 0);
    expect(flame.glow.visible).toBe(true);
    expect(flame.group.visible).toBe(true);
    const early = flame.look().glow;
    t = run(flame, t, 0.3, { ...lit, th: 0 }, 0);
    expect(flame.look().glow).toBeGreaterThan(0);
    expect(flame.look().glow).toBeLessThan(early);
    t = run(flame, t, 0.4, { ...lit, th: 0 }, 0);
    expect(flame.glow.visible).toBe(false);
    expect(flame.group.visible).toBe(false);
    // cut again, then relit while it glows
    t = run(flame, t, 0.5, lit, 1);
    t = run(flame, t, 0.1, { ...lit, th: 0 }, 0);
    expect(flame.glow.visible).toBe(true);
    run(flame, t, 0.05, lit, 1);
    expect(flame.glow.visible).toBe(false);
    flame.dispose();
    looks.coolHold = DEFAULTS.coolHold;
  });

  it('does not show under reduced motion, at strength 0, or once the host has put the engine away', () => {
    looks.flame = looks.cooling = 1;
    const flame = createFlame3D(pal);
    let t = run(flame, 0, 1, lit, 1, true);
    run(flame, t, 0.1, { ...lit, th: 0 }, 0, true);
    expect(flame.glow.visible).toBe(false);
    looks.cooling = 0;
    t = run(flame, 20, 1, lit, 1);
    run(flame, t, 0.1, { ...lit, th: 0 }, 0);
    expect(flame.glow.visible).toBe(false);
    looks.cooling = 1;
    t = run(flame, 40, 1, lit, 1);
    t = run(flame, t, 0.1, { ...lit, th: 0 }, 0);
    expect(flame.glow.visible).toBe(true);
    flame.rest();
    expect(flame.glow.visible).toBe(false);
    run(flame, t, 0.1, { ...lit, th: 0 }, 0);
    expect(flame.glow.visible).toBe(false);
    flame.dispose();
  });

  it('gives a first light its catch only after the engine has been out a while, and eases from one setting into the next', () => {
    looks.flame = looks.cooling = 1;
    const flame = createFlame3D(pal);
    let t = run(flame, 0, 0.1, lit, 1);
    expect(flame.look().igniteMs).toBeLessThan(IGNITE_MS);
    expect(flame.look().look.len).toBeLessThan(0.5);
    t = run(flame, t, 1.5, lit, 1);
    expect(flame.look().look.len).toBe(1);
    // a blink of a third of a second: it goes on as it was
    t = run(flame, t, 0.3, { ...lit, th: 0 }, 0);
    t = run(flame, t, 0.1, lit, 1);
    expect(flame.look().igniteMs).toBeGreaterThan(IGNITE_MS);
    // into vacuum and the brake: a tenth of a second on, most of the way there, and not all at once
    flame.update({ ...lit, e: 0, brake: true }, { t, opacity: 1, reduced: false, base: 0 });
    expect(flame.look().w.brake).toBeLessThan(0.5);
    run(flame, t, 0.3, { ...lit, e: 0, brake: true }, 1);
    expect(flame.look().w.brake).toBeGreaterThan(0.9);
    flame.dispose();
  });
});

// ---- the strengths a host may set ----
describe('the tuned strengths', () => {
  it('are read from the page, 0 turns each off, and the flame is told', () => {
    const world = {} as Tuned;
    readTune((_, d) => d, world);
    expect(world.tune.finSteer).toBe(DEFAULTS.finSteer);
    expect(world.tune.stageLight).toBe(1);
    expect(looks).toMatchObject({ flame: 1, cooling: 1 });
    const zero = ['--rocket-fin-steer', '--rocket-stage-light', '--rocket-flame-looks', '--rocket-cooling'];
    readTune((name, d) => (zero.includes(name) ? 0 : d), world);
    expect([world.tune.finSteer, world.tune.stageLight, world.tune.flameLooks, world.tune.cooling]).toEqual([0, 0, 0, 0]);
    expect(looks).toMatchObject({ flame: 0, cooling: 0 });
    readTune((name, d) => (zero.includes(name) ? 99 : d), world);
    expect([world.tune.finSteer, world.tune.stageLight, world.tune.flameLooks]).toEqual([6, 1, 1]);
    readTune((_, d) => d, world);
    expect(looks).toMatchObject({ flame: 1, cooling: 1 });
  });
});
