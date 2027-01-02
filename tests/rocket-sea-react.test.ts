import { describe, expect, it } from 'vitest';
import { seaInk } from '../src/assets/sea';
import { tyreLoad } from '../src/assets/small-details';
import { GROUND, TYRES, WORK, restPose, tyreCarry, tyreSpread, workPose } from '../src/core/scene';
import { initialPad } from '../src/core/pad';
import { type Matrix, REACT, SEA, WATERLINE, bargeMs, crestAt, etaStep, fanAt, lampAt, ripplesAt, seaAt, washClock, waterAt, waterClock } from '../src/core/sea';

const WIDTH = 216, AXIS = WIDTH * SEA.rest;
const m = (): Matrix => [9, 9, 9, 9, 9, 9];
/** Where a stroke's own point (x, y) lands in the sea's box. */
const through = (q: Matrix, x: number, y: number) => ({ x: q[0] * x + q[2] * y + q[4], y: q[1] * x + q[3] * y + q[5] });

describe('the crests off the hull at touchdown', () => {
  it('stand with both feet on the wave as it is, on either side and at any moment', () => {
    for (const side of [-1, 1] as const) for (const ms of [20, 140, 395, 710, 880]) for (const t of [3.1, 5.27, 9.9]) {
      const q = m(), c = seaInk.crest;
      expect(crestAt(ms, side, AXIS, t, 1, q)).toBeGreaterThan(0);
      const back = through(q, -c.back, 0), front = through(q, c.front, 0);
      expect(back.y).toBeCloseTo(waterAt(back.x, t), 6);
      expect(front.y).toBeCloseTo(waterAt(front.x, t), 6);
      // the front foot is the one out to sea
      expect((front.x - back.x) * side).toBeGreaterThan(0);
    }
  });

  it('run 25 to 30 px outward in 900 ms from the hull\'s ends, and are not there before or after', () => {
    for (const side of [-1, 1] as const) {
      const a = m(), b = m();
      crestAt(1, side, AXIS, 4, 1, a);
      crestAt(899, side, AXIS, 4, 1, b);
      expect((a[4] - AXIS) * side).toBeCloseTo(seaInk.crest.edge, 0);
      const run = (b[4] - a[4]) * side;
      expect(run).toBeGreaterThanOrEqual(25);
      expect(run).toBeLessThanOrEqual(30);
      const none = m();
      for (const ms of [-300, 0, 900, 2000]) expect(crestAt(ms, side, AXIS, 4, 1, none)).toBe(0);
      expect(none).toEqual(m());
    }
  });
});

describe('the wash, the ripples and the wake', () => {
  it('the wash shows only in the last half second, beside the deck on the water, and is gone at touchdown', () => {
    const q = m();
    for (const ms of [-900, -500, 0, 300]) expect(fanAt('wash', ms, 1, AXIS, 4, 1, q)).toBe(0);
    for (const side of [-1, 1] as const) {
      expect(fanAt('wash', -285, side, AXIS, 4, 1, q)).toBeGreaterThan(0.8);
      expect((q[4] - AXIS) * side).toBeGreaterThanOrEqual(seaInk.wash.edge);
      expect(q[5]).toBeCloseTo(waterAt(q[4], 4), 6);
      expect(Math.sign(q[0])).toBe(side);
    }
  });

  it('the water under the deck widens from the landing place and stays there', () => {
    const a = m(), b = m();
    expect(ripplesAt(0, AXIS, 1, a)).toBeGreaterThan(0);
    expect(ripplesAt(740, AXIS, 1, b)).toBeGreaterThan(0);
    expect(b[0]).toBeGreaterThan(a[0]);
    expect([a[4], b[4]]).toEqual([AXIS, AXIS]);
    expect(a[5]).toBeGreaterThan(WATERLINE);
    expect(ripplesAt(1020, AXIS, 1, m())).toBe(0);
  });

  it('the wake opens behind the barge only once it leaves, and is gone before the sea is', () => {
    const q = m(), leave = SEA.beatMs;
    expect(fanAt('wake', leave, 1, AXIS, 4, 1, q)).toBe(0);
    // the barge has moved off to the left: the wake is off its right end, wherever that is now
    expect(fanAt('wake', leave + 1100, 1, AXIS - 60, 5, 1, q)).toBeGreaterThan(0.8);
    expect(q[4]).toBeCloseTo(AXIS - 60 + seaInk.wake.edge, 6);
    expect(fanAt('wake', leave + SEA.leaveMs, 1, 0, 6, 1, q)).toBe(0);
  });

  it('at strength 0 nothing is drawn; a stronger sea is taller, never darker than ink', () => {
    const q = m();
    expect(fanAt('wash', -285, 1, AXIS, 4, 0, q) + crestAt(140, 1, AXIS, 4, 0, q) + ripplesAt(180, AXIS, 0, q) + fanAt('wake', 1800, 1, AXIS, 4, 0, q)).toBe(0);
    const one = m(), two = m();
    expect(crestAt(140, 1, AXIS, 4, 2, two)).toBe(crestAt(140, 1, AXIS, 4, 1, one));
    expect(two[3]).toBeGreaterThan(one[3]);
  });
});

describe('the water\'s answer on the barge that floats up', () => {
  const land = 4600, ms = bargeMs(land, 75), sea = (since: number) => seaAt(land + since, WIDTH, ms, land, 75);

  it('the wash, the crests and the ripples meet the barge in its place, the sea up', () => {
    for (const since of [-REACT.lead, 0, 400]) expect(sea(since)).toMatchObject({ x: AXIS, rise: 1 });
  });

  it('the wake opens behind a barge that is on its way, and it and the lit lamp are seen before the sea is gone', () => {
    const q = m();
    for (const since of [940, 1320, 1780]) {
      expect(fanAt('wake', since, 1, sea(since).x, 4, 1, q)).toBeGreaterThan(0.5);
      expect(sea(since).x).toBeLessThan(sea(since - 100).x);
      expect(sea(since).rise).toBeGreaterThan(0.9);
    }
    expect(sea(REACT.secured + REACT.lampOn).rise).toBe(1);
    let gone = 0;
    while (!sea(gone).gone) gone += 10;
    // what is left of the wake as the last of the sea goes is not to be seen
    expect(fanAt('wake', gone, 1, sea(gone).x, 4, 1, q)).toBeLessThan(0.05);
  });
});

describe('the water\'s clocks', () => {
  it('count the wait as the flight does: a long frame is 50 ms, an unknown wait stays unknown', () => {
    expect(etaStep(1000, 16)).toBe(984);
    expect(etaStep(1000, 400)).toBe(1000 - REACT.frameMost);
    expect(etaStep(null, 16)).toBeNull();
  });

  it('the water waits at touchdown for a booster that is late, then runs from the touchdown itself', () => {
    expect(waterClock(300, null)).toBe(-300);
    expect(waterClock(-120, null)).toBe(0);
    expect(waterClock(-120, 40)).toBe(40);
    expect(waterClock(null, null)).toBe(Number.NEGATIVE_INFINITY);
  });

  it('the wash is not cut off by a touchdown a little early, and there is none where the wait was not known', () => {
    // 80 ms were left when it stood on the deck: the wash goes on from there with no step
    expect(washClock(80, null, null)).toBe(-80);
    expect(washClock(80, 0, 80)).toBe(-80);
    expect(washClock(80, 80, 80)).toBe(0);
    const q = m();
    // the window changed on the way (the wait was dropped), or the touchdown came well before it was expected
    for (const left of [null, 2000]) for (const since of [0, 100, 400]) expect(fanAt('wash', washClock(left, since, left), 1, AXIS, 4, 1, q)).toBe(0);
    for (const t of [-1000, -200]) expect(fanAt('wash', washClock(null, null, null), 1, AXIS, 4, 1, q)).toBe(0);
  });
});

describe('the mast\'s lamp', () => {
  it('is dark until the booster is secured, then lit, with a dip late in each beat', () => {
    const q = m();
    for (const ms of [-500, 0, REACT.secured - 1]) expect(lampAt(ms, q)).toBe(0);
    expect(lampAt(REACT.secured + 400, q)).toBe(1);
    expect([q[4], q[5]]).toEqual([seaInk.light.x, seaInk.light.y]);
    expect(lampAt(REACT.secured + 1400, q)).toBeLessThan(0.5);
    expect(lampAt(REACT.secured + seaInk.light.periodMs + 400, q)).toBe(1);
  });

  it('comes on small, flares past its size and settles at it', () => {
    const size = (ms: number) => { const q = m(); lampAt(REACT.secured + ms, q); return q[0]; };
    expect(size(0)).toBeLessThan(0.6);
    expect(Math.max(size(120), size(150), size(180))).toBeGreaterThan(1.05);
    expect(size(REACT.lampOn)).toBeCloseTo(1, 6);
    expect(size(900)).toBe(1);
  });
});

describe('the truck takes the caught booster\'s weight', () => {
  const T = WORK.clear, OFF = 100;

  it('its tyres spread as the load changes hands, give back, and stay a little spread while it drives off', () => {
    expect(workPose('clear', T.hand - TYRES.lead, OFF).tyres).toBe(0);
    const peak = Math.max(...Array.from({ length: 60 }, (_, i) => workPose('clear', T.hand - TYRES.lead + i * 5, OFF).tyres));
    // it is over before the truck is well under way
    expect(workPose('clear', T.leave[0] + 40, OFF).tyres).toBeCloseTo(workPose('clear', T.leave[1], OFF).tyres, 6);
    const held = workPose('clear', T.leave[1], OFF).tyres;
    expect(peak).toBeGreaterThan(0.25);
    expect(held).toBeGreaterThan(0.1);
    expect(held).toBeLessThan(peak / 1.5);
    expect(tyreSpread(-50)).toBe(0);
  });

  it('nothing moves up or down for it: the booster stays where the arms set it on the bed', () => {
    const y = workPose('clear', T.hand, OFF).booster;
    for (let ms = T.hand; ms <= T.ms; ms += 10) expect(workPose('clear', ms, OFF).booster).toBe(y);
    expect(y).toBeLessThan(GROUND);
  });

  it('the trucks a reader sees arrive loaded: spread until the load changes hands, round again as they pull away, and nothing moves up or down', () => {
    for (const [work, load] of [['delivery', TYRES.stack], ['restack', TYRES.booster]] as const) {
      const W = WORK[work], y = workPose(work, W.drive[0] + 1, OFF).booster;
      // spread all the way in and while it stands, the whole stack more than the booster alone
      for (let ms = 0; ms <= W.hand; ms += 20) expect(workPose(work, ms, OFF).tyres, `${work} ${ms}`).toBe(load);
      // rounding out as it leaves, and round well before it is out of sight
      const mid = workPose(work, W.hand + TYRES.ease / 2, OFF).tyres;
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(load);
      for (let ms = W.hand + TYRES.ease; ms <= W.ms; ms += 20) expect(workPose(work, ms, OFF).tyres).toBe(0);
      expect(W.hand + TYRES.ease).toBeLessThan(W.leave[1] - 100);
      // the booster keeps its height through the whole of it
      for (let ms = W.drive[0] + 1; ms <= W.ms; ms += 10) expect(workPose(work, ms, OFF).booster).toBe(y);
    }
    expect(TYRES.stack).toBeGreaterThan(TYRES.booster);
    expect(tyreCarry(0, 500, 0.3)).toBe(0.3);
    expect(tyreCarry(500 + TYRES.ease, 500, 0.3)).toBe(0);
  });

  it('unladen at rest, and neighbouring tyres never touch at the most a host may ask', () => {
    expect(restPose(initialPad({ booster: true, mode: 'fly' })).tyres).toBe(0);
    const most = 1.2 * Math.max(TYRES.stack, TYRES.booster, ...tyreLoad.track.map((k) => k[1]));
    tyreLoad.cx.slice(1).forEach((cx, i) => {
      const gap = cx - tyreLoad.cx[i] - 2 * tyreLoad.radius;
      expect(tyreLoad.radius * (TYRES.share[i] + TYRES.share[i + 1]) * most).toBeLessThan(gap);
    });
  });
});
