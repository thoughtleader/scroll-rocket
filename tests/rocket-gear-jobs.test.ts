import { describe, expect, it } from 'vitest';
import { dish, dishWeight, inspectionAz, probe, probeFraction, probeOffset, relay, relayDark, relayWhite } from '../src/assets/gear-jobs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { callWaits, gearWaits, relayFits, relayStands, rocksWait } from '../src/core/asks';
import { GEAR_VIEW } from '../src/core/orbit';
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
  it('the ship\'s end is seen coming for 2.5 s and the idle call waits for nothing, by default; each is kept in its range, and 0 is as it was', () => {
    const t = read();
    expect(t.hitLead).toBe(2.5);
    expect(t.actHold).toBe(0);
    const off = read({ '--rocket-hit-lead': 0, '--rocket-act-hold': 0 });
    expect(off.hitLead).toBe(0);
    expect(off.actHold).toBe(0);
    const far = read({ '--rocket-hit-lead': 9, '--rocket-act-hold': 60 });
    expect(far.hitLead).toBe(4);
    expect(far.actHold).toBe(12);
    const under = read({ '--rocket-hit-lead': -2, '--rocket-act-hold': -3 });
    expect(under.hitLead).toBe(0);
    expect(under.actHold).toBe(0);
  });
  it('0 switches each off, and a chance is kept between 0 and 100', () => {
    const t = read({ '--rocket-gear-jobs': 0, '--rocket-relay': 0, '--rocket-salvage': -5, '--rocket-salvage-miss': 250 });
    expect(t.gearJobs).toBe(0);
    expect(t.relay).toBe(0);
    expect(t.salvage).toBe(0);
    expect(t.salvageMiss).toBe(100);
  });
});

describe('a job of the gear\'s is begun only where it can be seen through', () => {
  /** The room a relay needs, as flight/sats reckons it: the dish out, up to 11 s to find its two satellites (rocketParts3d gives it up then), the lights round. */
  const room = (hold = 4) => GEAR_VIEW + 11 + relayDark(3, hold) / 1000;

  it('a relay needs about eighteen seconds at the most, whatever the lights are held for', () => {
    expect(room(4)).toBeCloseTo(18.53, 2);
    expect(room(1)).toBeGreaterThan(18);
    expect(room(6)).toBeLessThan(19.2);
    // (a relay seen whole on a long stay: taken up at 73.4 s, round at 89.3 s, so 15.9 s; inside the room)
    expect(89.3 - 73.4).toBeLessThan(room());
  });

  it('no relay is asked for that the long idle\'s call home would cut off', () => {
    // An untouched flight that opens with its satellites: the dish came out 63.6 s into the orbit and the call came at 68.2 s. With 4.6 s to it, not asked for.
    expect(relayFits(68.2 - 63.6, 0, room())).toBe(false);
    // just short of the room, and just at it
    expect(relayFits(room() - 0.1, 0, room())).toBe(false);
    expect(relayFits(room(), 0, room())).toBe(true);
    // a reader who scrolled a little while ago: the call is far off (75 s after a scroll, in orbit with the page in focus), and it is asked for
    expect(relayFits(55, 0, room())).toBe(true);
    // no idle call at all (--rocket-idle 0)
    expect(relayFits(Infinity, 0, room())).toBe(true);
    // the call may wait for a job that has begun: then the wait counts as room, as far as it goes
    expect(relayFits(10, 12, room())).toBe(true);
    expect(relayFits(4.6, 12, room())).toBe(false);
    expect(relayFits(10, -5, room())).toBe(false);
    // Whatever is asked for under the rule ends before the call, however long its satellites take to be found: none is started that cannot finish.
    for (let callIn = 0; callIn <= 40; callIn += 0.5) for (let find = 1.6; find <= 11; find += 0.2) {
      if (relayFits(callIn, 0, room())) expect(GEAR_VIEW + find + relayDark(3, 4) / 1000).toBeLessThanOrEqual(callIn);
    }
  });

  it('a relay that is under way stands until it has ended, and the rocks with it: not only for the time it may be asked in', () => {
    // asked for in time and not taken up: it stands for that time and no longer
    expect(relayStands(true, true, false, true)).toBe(true);
    expect(relayStands(true, true, false, false)).toBe(false);
    // taken up (a long stay: at 73.4 s; the time to ask in ran out near 83 s and the rocks came at 83.6 s, 5.7 s before it had gone round): it stands
    expect(relayStands(true, true, true, false)).toBe(true);
    // never with the gear's jobs off, or with no satellite left to go round
    expect(relayStands(false, true, true, true)).toBe(false);
    expect(relayStands(true, false, true, true)).toBe(false);
  });

  it('the idle call waits only for a job that has begun, only where a wait is set, and never longer than that', () => {
    // no wait set (the default): never, so the call comes as it did
    for (const late of [0, 1, 30]) expect(callWaits(true, 0, late)).toBe(false);
    expect(callWaits(false, 12, 0)).toBe(false);
    expect(callWaits(true, 12, 0)).toBe(true);
    expect(callWaits(true, 12, 11.9)).toBe(true);
    expect(callWaits(true, 12, 12)).toBe(false);
    expect(callWaits(true, 12, 500)).toBe(false);
  });

  it('the ship\'s own gear stays in from the rocks until the cloud they make has spread, and under a cloud that has a piece for the ship', () => {
    // nothing about
    expect(gearWaits(false, -1, false, 6)).toBe(false);
    // rocks on their way in, with no cloud yet (a long stay: the probe started out the moment the two rocks came in)
    expect(gearWaits(true, -1, false, 6)).toBe(true);
    // a fresh cloud that leaves the ship alone: until it has spread
    expect(gearWaits(false, 0, false, 6)).toBe(true);
    expect(gearWaits(false, 5.9, false, 6)).toBe(true);
    expect(gearWaits(false, 6, false, 6)).toBe(false);
    // a cloud that has a piece for the ship: for as long as it has
    expect(gearWaits(false, 30, true, 6)).toBe(true);
  });

  it('the rocks wait for gear that is still out as they come due, and no longer than its longest turn out', () => {
    // nothing out: they come when they are due
    expect(rocksWait(false, -1.5, 30)).toBe(false);
    expect(rocksWait(false, 0, 30)).toBe(false);
    // the probe went out 3.6 s before the rocks of a second batch: they wait while it is out
    expect(rocksWait(true, -1.5, 30)).toBe(true);
    expect(rocksWait(true, 10.9, 30)).toBe(true);
    expect(rocksWait(true, 29.9, 30)).toBe(true);
    // and no longer than that, whatever is out
    expect(rocksWait(true, 30, 30)).toBe(false);
    expect(rocksWait(true, 500, 30)).toBe(false);
    // the flight asks it of what the bay has out, counts from when the batch's rocks first came due, and makes them wait as a relay does
    const src = readFileSync(join(process.cwd(), 'src', 'flight', 'sats.ts'), 'utf8');
    expect(src).toContain('rocksAt = rocksDue = t + SPREAD');
    expect(src).toMatch(/rocksWait\(scrollTarget\.stow\.busy, \(t - rocksDue\) \/ 1000, GEAR_OUT\)\) holdRocks\(t\);/);
    // (the gear's longest turn out is the probe's, 28 s)
    expect(Number(/GEAR_OUT = (\d+)/.exec(src)?.[1])).toBeGreaterThanOrEqual(28);
  });
});
