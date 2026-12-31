import { describe, expect, it } from 'vitest';
import { dish, dishWeight, inspectionAz, probe, probeFraction, probeOffset, relay, relayWhite } from '../src/assets/gear-jobs';
import { abandon, canGrip, debrisAt, deliveryDepth, gripLink, salvage } from '../src/assets/salvage';
import { type Tuned, readTune } from '../src/core/tune';
import { driftPast, hullRadius } from '../src/rocketParts3d';

describe('the dish on a satellite', () => {
  it('turns to it, holds it, and is home again after it lets it go', () => {
    expect(dishWeight(0)).toBe(0);
    expect(dishWeight(4000)).toBeCloseTo(1, 6);
    expect(dishWeight(dish.releaseMs + dish.coastMs + dish.homeMs)).toBeCloseTo(0, 6);
  });
  it('comes home early when the satellite sets behind the planet early, after keeping its last bearing a moment', () => {
    const lostAt = 3000;
    expect(dishWeight(lostAt + dish.coastMs, lostAt)).toBeCloseTo(1, 6);
    expect(dishWeight(lostAt + dish.coastMs + dish.homeMs, lostAt)).toBeCloseTo(0, 6);
    expect(dishWeight(lostAt + dish.coastMs + dish.homeMs, lostAt)).toBeLessThan(dishWeight(lostAt + dish.coastMs + dish.homeMs));
  });
});

describe('the probe’s trip to a moon', () => {
  // the cradle at (0, 0), the moon 80 px to its right, 10 px in radius
  const at = (ms: number) => ({ x: probeOffset(ms, 80, 0, 10), y: probeOffset(ms, 0, -80, 10) });
  it('starts and ends at the cradle, and stands clear of the moon in between', () => {
    expect(at(0).x).toBeCloseTo(0, 6);
    expect(at(probe.dockMs).x).toBeCloseTo(0, 6);
    expect(at(probe.dockMs).y).toBeCloseTo(0, 6);
    const there = at(probe.atMoonMs);
    expect(there.x).toBeCloseTo(80 - 10 - probe.clearPx, 6);
    expect(there.y).toBeCloseTo(0, 6);
    expect(probeFraction(probe.leaveMoonMs)).toBeCloseTo(1, 6);
  });
  it('never sets out toward a moon it is already beside: the leg is nothing, not backwards', () => {
    expect(probeOffset(probe.atMoonMs, 20, 0, 10)).toBe(0);
  });
});

describe('the relay’s four lights', () => {
  it('come one after another, horn to satellite to satellite to porthole, and never two at once', () => {
    for (let s = 0; s < 3; s++) expect(relay[s][3]).toBeLessThan(relay[s + 1][0]);
    for (let ms = 0; ms <= 3400; ms += 10) {
      const lit = ([0, 1, 2, 3] as const).filter((s) => relayWhite(ms, s) > 0);
      expect(lit.length).toBeLessThanOrEqual(1);
    }
    expect(relayWhite(relay[2][1], 2)).toBeCloseTo(relay[2][4], 6);
  });
  it('are not evenly spaced, so that they do not read as a blink', () => {
    const gaps = [relay[1][0] - relay[0][0], relay[2][0] - relay[1][0], relay[3][0] - relay[2][0]];
    expect(new Set(gaps).size).toBe(3);
  });
});

describe('the arm at a wear mark', () => {
  it('turns its plane to where the mark is on the hull’s near face, and goes round with the hull', () => {
    // a mark on the middle of the near face is straight toward the eye from the axis; one at the right edge is to the right
    expect(Math.sin(inspectionAz(0, 6, 0))).toBeCloseTo(-1, 6);
    expect(Math.cos(inspectionAz(6, 6, 0))).toBeCloseTo(1, 6);
    expect(inspectionAz(2, 6, 0.4) - inspectionAz(2, 6, 0)).toBeCloseTo(0.4, 6);
  });
  it('knows the hull’s radius where a mark is: the straight run, and the nose narrowing above it', () => {
    expect(hullRadius(-8)).toBe(6);
    expect(hullRadius(-4.4)).toBe(6);
    expect(hullRadius(20)).toBe(0);
    const a = hullRadius(4), b = hullRadius(10);
    expect(a).toBeLessThan(6);
    expect(b).toBeLessThan(a);
    expect(b).toBeGreaterThan(0);
  });
});

describe('the salvage', () => {
  it('brings the panel to the claw at the moment it closes, at the speed it is to pass, and lets it go on after', () => {
    const T = salvage.gripMs / 1000;
    expect(driftPast(0, T, -30, 12, 40, 9)).toBeCloseTo(-30, 6);
    expect(driftPast(T, T, -30, 12, 40, 9)).toBeCloseTo(40, 6);
    expect((driftPast(T, T, -30, 12, 40, 9) - driftPast(T - 1e-4, T, -30, 12, 40, 9)) / 1e-4).toBeCloseTo(9, 2);
    expect(driftPast(T + 2, T, -30, 12, 40, 9)).toBeCloseTo(58, 6);
  });
  it('grips only a panel that is under the claw and passing slowly', () => {
    expect(canGrip(0.5, 0.5, 0.5, 8)).toBe(true);
    expect(canGrip(3, 0, 0, 8)).toBe(false);
    expect(canGrip(0, 0, 0, salvage.maxRelativePxS + 1)).toBe(false);
  });
  it('puts the claw’s own middle on the panel: a shut claw reaches further than an open one, and neither as far as the wrist', () => {
    expect(gripLink(0)).toBeCloseTo(9, 6);
    expect(gripLink(0.53)).toBeLessThan(gripLink(0.04));
    expect(gripLink(0.04)).toBeLessThan(9.5);
  });
  it('given up, is all put away in three quarters of a second, the claw opening first to let go', () => {
    const end = abandon[abandon.length - 1];
    expect(end[0]).toBe(750);
    expect(end.slice(1)).toEqual([0, 0, 0, 0]);
    expect(debrisAt(abandon, 90, 4)).toBeGreaterThan(0.4);
    expect(debrisAt(abandon, 450, 1)).toBe(0);
  });
  it('bows the panel clear of the arm on its way into the hatch, and has it back on the axis as it goes in', () => {
    expect(deliveryDepth(salvage.letGoMs)).toBe(0);
    expect(deliveryDepth((salvage.letGoMs + salvage.insideMs) / 2)).toBeGreaterThan(2);
    expect(deliveryDepth(salvage.insideMs)).toBe(0);
  });
  it('a miss folds away sooner than a catch', () => {
    expect(salvage.miss[salvage.miss.length - 1][0]).toBeLessThan(salvage.keys[salvage.keys.length - 1][0]);
  });
});

describe('the gear’s tuning', () => {
  const read = (over: Record<string, number> = {}) => {
    const world = {} as Tuned;
    readTune((name, d) => over[name] ?? d, world);
    return world.tune;
  };
  it('is on by default, with a relay and a salvage each by chance', () => {
    const t = read();
    expect(t.gearJobs).toBe(1);
    expect(t.relay).toBe(35);
    expect(t.salvage).toBe(50);
    expect(t.salvageMiss).toBe(30);
  });
  it('0 switches each off, and a chance is kept between 0 and 100', () => {
    const t = read({ '--rocket-gear-jobs': 0, '--rocket-relay': 0, '--rocket-salvage': -5, '--rocket-salvage-miss': 250 });
    expect(t.gearJobs).toBe(0);
    expect(t.relay).toBe(0);
    expect(t.salvage).toBe(0);
    expect(t.salvageMiss).toBe(100);
  });
});
