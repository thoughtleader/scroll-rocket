import { describe, expect, it } from 'vitest';
import { type PadEvent, type PadState, initialPad, padStep } from '../src/core/pad';
import {
  BOOSTER_HELD, FEED, GROUND, MAST_FULL, type Pose, SHIP_CATCH, SHIP_SEAT, STACK, TOWER_KEYS, TYRES, VEHICLE_KEYS, WORK, giveFor, restPose, restackAt, towerTween, workPose, workSpan,
} from '../src/core/scene';
import { DEFAULTS } from '../src/core/tune';

/** The pad's choreography (core/scene.ts): each piece of work starts and ends where the sequencer's state rests, and nothing is left unheld. */
const run = (s: PadState, ...events: PadEvent[]) => events.reduce(padStep, s);
const on = () => initialPad({ booster: true });
const OFF = 100;
const caught = () => run(on(), { type: 'ignition' }, { type: 'staged' }, { type: 'boosterCaught' });
const parked = () => run(caught(), { type: 'handover' }, { type: 'workDone' }, { type: 'landBegin' }, { type: 'touchdown' }, { type: 'home', stowMs: 600 });
const steps = (ms: number) => Array.from({ length: Math.ceil(ms / 8) + 1 }, (_, i) => Math.min(ms, i * 8));
const visible = (p: Pose) => ({ ...(p.boosterShown ? { booster: p.booster, boosterX: p.boosterX } : {}), ship: p.ship, shipX: p.shipX, mount: p.mount, truck: p.truckShown, deck: p.deck });
const close = (a: object, b: object) => {
  for (const [k, v] of Object.entries(a)) expect([k, (b as Record<string, number>)[k]], k).toEqual([k, expect.closeTo(v as number, 2)]);
};

describe('the pad at rest', () => {
  it('ready: the ship on a booster standing on the button, no truck or mount, the tower standing with its feed arm at the booster', () => {
    expect(restPose(on())).toMatchObject({ ship: SHIP_SEAT, booster: GROUND, boosterShown: 1, truckShown: 0, mount: 0, deck: 0, mast: MAST_FULL, swing: FEED, boosterHeld: 0 });
    expect(SHIP_SEAT).toBeCloseTo(GROUND - STACK);
  });

  it('the narrow layout has no booster to show', () => {
    expect(restPose(initialPad({ booster: true, mode: 'compact' })).boosterShown).toBe(0);
  });

  it('the tower never shrinks: the pad cleared only folds the arms, and a landing swings them out', () => {
    const gone = run(caught(), { type: 'handover' }, { type: 'workDone' });
    expect(restPose(gone)).toMatchObject({ mast: MAST_FULL, boosterShown: 0, swing: 0 });
    expect(restPose(run(gone, { type: 'landBegin' })).mast).toBe(MAST_FULL);
  });
});

describe('the pad at work', () => {
  it('the delivery ends as the ready pad', () => {
    close(visible(restPose(on())), visible(workPose('delivery', WORK.delivery.ms, OFF)));
    const start = workPose('delivery', 0, OFF);
    expect([start.truckX, start.shipX, start.boosterX]).toEqual([OFF, OFF, OFF]);
  });

  it('the clear starts round the caught booster and ends with the pad empty', () => {
    const s = caught(), start = workPose('clear', 0, OFF), rest = restPose(s);
    close({ booster: rest.booster, arms: rest.arms, swing: rest.swing }, start);
    expect(workPose('clear', WORK.clear.ms, OFF)).toMatchObject({ boosterShown: 0, truckShown: 0, deck: 0, mount: 0 });
  });

  it('the arms give under the caught booster and take it back up before lowering it, the two as one', () => {
    const T = WORK.clear, give = 6, grip = workPose('clear', 0, OFF, give).arms - BOOSTER_HELD;
    let most = 0;
    for (const t of steps(T.lower[0])) {
      const p = workPose('clear', t, OFF, give);
      expect(p.arms - p.booster, `grip ${t}`).toBeCloseTo(grip, 6);
      // never above where it was caught: no bounce, and the carriage is at the top of the mast
      expect(p.booster, `height ${t}`).toBeGreaterThanOrEqual(BOOSTER_HELD - 1e-9);
      most = Math.max(most, p.booster - BOOSTER_HELD);
    }
    expect(most).toBeCloseTo(give, 1);
    for (const t of [0, T.settles[1], T.lower[0]]) expect(workPose('clear', t, OFF, give).booster).toBeCloseTo(BOOSTER_HELD, 6);
    expect(T.settles[1]).toBeLessThanOrEqual(500);
    // the same few px on the screen as the pad gets smaller with distance, up to a limit for a tiny one
    expect(giveFor(0.6, 0.6) * 0.6 * 0.6).toBeCloseTo(giveFor(0.6, 1) * 0.6, 6);
    expect(giveFor(0.6, 0.2) * 0.6).toBeCloseTo(4.5, 6);
  });

  it('the restack starts with the ship in the arms and ends as the ready pad', () => {
    const s = parked(), start = workPose('restack', 0, OFF);
    expect(s.work).toBe('restack');
    close({ ship: restPose(s).ship }, start);
    expect(start.ship).toBeCloseTo(SHIP_CATCH);
    close(visible(restPose(run(s, { type: 'handover' }, { type: 'workDone' }))), visible(workPose('restack', WORK.restack.ms, OFF)));
  });

  it('a booster rolls in under the caught ship: neither moves up or down, during the work or after it', () => {
    const s = parked();
    expect(restPose(s).ship).toBeCloseTo(SHIP_SEAT, 6);
    for (const work of ['delivery', 'restack'] as const) for (const t of steps(WORK[work].ms)) {
      const p = workPose(work, t, OFF);
      expect([p.ship, p.booster, p.mount], `${work} ${t}`).toEqual([SHIP_SEAT, GROUND, 0]);
    }
  });

  it('the arms let a load go only once it rests on something', () => {
    for (const t of steps(WORK.restack.ms)) {
      const p = workPose('restack', t, OFF);
      if (p.swing < 0.999) expect(p.ship, `restack ${t}`).toBeCloseTo(GROUND - p.mount - STACK, 6);
    }
    const down = workPose('clear', WORK.clear.lower[1], OFF).booster;
    for (const t of steps(WORK.clear.ms)) {
      const p = workPose('clear', t, OFF);
      if (p.swing < 0.999) expect(p.booster, `clear ${t}`).toBeCloseTo(down, 6);
    }
  });

  it('nothing jumps: every part moves continuously while it is on show', () => {
    for (const work of ['delivery', 'clear', 'restack'] as const) {
      let was = workPose(work, 0, OFF);
      for (const t of steps(WORK[work].ms).slice(1)) {
        const p = workPose(work, t, OFF);
        for (const k of ['ship', 'mount'] as const) expect(Math.abs(p[k] - was[k]), `${work} ${k} at ${t}`).toBeLessThan(3);
        if (p.boosterShown && was.boosterShown) expect(Math.abs(p.booster - was.booster), `${work} booster at ${t}`).toBeLessThan(3);
        was = p;
      }
    }
  });

  describe('the truck that brings the next booster is not in a hurry', () => {
    // The pad at its own size in a 1440 px window: the truck comes 58 px in from the window's edge, and the ship parts from its booster at 160 to 175 px/s.
    const PX = 58, PARTING = 160, PACE = DEFAULTS.truckPace, give = giveFor(0.589, 1);
    const pose = (t: number, pace: number) => workPose('restack', t, OFF, give, pace);
    /** The truck's fastest on its way in and on its way out, px/s as written, and how long it stands between the two, ms. */
    const visit = (pace: number) => {
      const T = restackAt(pace), dt = 4;
      let inn = 0, out = 0, stops = -1, goes = -1;
      for (let t = 0; t + dt <= T.ms; t += dt) {
        const v = (Math.abs(pose(t + dt, pace).truckX - pose(t, pace).truckX) / OFF) * PX / (dt / 1000);
        if (t < T.hand) inn = Math.max(inn, v); else out = Math.max(out, v);
        if (v === 0 && stops < 0 && pose(t, pace).truckX === 0) stops = t;
        if (v > 0 && stops >= 0 && goes < 0) goes = t;
      }
      return { inn, out, stood: goes - stops, ms: T.ms };
    };

    it('as shipped the visit takes twice as long, and the truck is slower than the ship is at its parting, in and out', () => {
      expect(PACE).toBe(2);
      const T = restackAt(PACE), now = visit(PACE), was = visit(1);
      expect([T.ms, T.drive[1] - T.drive[0], T.leave[0] - T.drive[1], T.leave[1] - T.leave[0]]).toEqual([2360, 900, 450, 800]);
      expect(now.inn).toBeLessThan(PARTING); expect(now.out).toBeLessThan(PARTING);
      expect(now.stood).toBeGreaterThan(430);
      // (as it was: about 200 px/s in and 300 out, standing for under a tenth of a second)
      expect(was.inn).toBeGreaterThan(190); expect(was.out).toBeGreaterThan(290); expect(was.stood).toBeLessThan(100);
    });

    it('at a pace of 1 it is the visit as it was, pose for pose', () => {
      expect(restackAt(1)).toBe(WORK.restack);
      expect(workSpan('restack')).toBe(WORK.restack);
      for (const t of steps(WORK.restack.ms)) expect(pose(t, 1)).toEqual(workPose('restack', t, OFF, give));
      // and no pace touches the other two pieces of work
      for (const work of ['delivery', 'clear'] as const) { expect(workSpan(work, 3)).toBe(WORK[work]); expect(workPose(work, 400, OFF, give, 3)).toEqual(workPose(work, 400, OFF, give)); }
    });

    it.each([1.5, 2, 3])('at a pace of %d it starts and ends where the short visit does, nothing moves up or down and nothing jumps', (pace) => {
      const T = restackAt(pace), s = parked();
      expect(T.ms).toBeCloseTo(WORK.restack.ms * pace, 6);
      expect(pose(0, pace)).toEqual(pose(0, 1));
      close(visible(restPose(run(s, { type: 'handover' }, { type: 'workDone' }))), visible(pose(T.ms, pace)));
      let was = pose(0, pace);
      for (const t of steps(T.ms).slice(1)) {
        const p = pose(t, pace);
        expect([p.ship, p.booster, p.mount], `at ${t}`).toEqual([SHIP_SEAT, GROUND, 0]);
        // (8 ms a step: the truck and the road never cover a twentieth of their way in one, the arms never a tenth of their swing)
        for (const k of ['truckX', 'boosterX'] as const) expect(Math.abs(p[k] - was[k]), `${k} at ${t}`).toBeLessThan(OFF / 20);
        expect(Math.abs(p.deck - was.deck), `road at ${t}`).toBeLessThan(0.08);
        expect(Math.abs(p.swing - was.swing), `arms at ${t}`).toBeLessThan(0.1);
        // the arms let the ship go only once the truck stands under it, and the truck pulls away only once the load has changed hands
        if (p.swing < 0.999) expect(p.boosterX, `load at ${t}`).toBe(0);
        if (t < T.hand) expect(p.shipHeld).toBe(1); else expect(p.truckX === 0 || t >= T.leave[0]).toBe(true);
        was = p;
      }
      // the road is out under the truck all the way: it comes out ahead of it and goes back in behind it
      for (const t of steps(T.ms)) { const p = pose(t, pace); if (p.truckShown) expect(1 - p.deck, `road under the truck at ${t}`).toBeLessThanOrEqual(p.truckX / OFF + 1e-9); }
      // its tyres stand spread until the load changes hands and are round again before it is gone
      expect(pose(T.hand, pace).tyres).toBe(TYRES.booster);
      expect(pose(T.leave[1] - 100 * pace, pace).tyres).toBe(0);
    });
  });

  it('at launch the arms stay at the booster, the feed lets go as it moves, and they rise only once the stack is clear', () => {
    const pad = restPose(on()), s = run(on(), { type: 'ignition' }), left = restPose(s);
    expect(left).toMatchObject({ arms: pad.arms, swing: 0 });
    const go = towerTween(pad, left);
    expect(go.at(500)).toMatchObject({ arms: pad.arms, swing: FEED });
    expect(go.at(go.ms).swing).toBe(0);
    const near = run(s, { type: 'chase', t: 1000, clear: false, delay: 0 });
    expect(restPose(near).arms).toBe(pad.arms);
    expect(restPose(run(near, { type: 'chase', t: 1500, clear: true, delay: 0 })).arms).toBeLessThan(pad.arms);
  });

  it('the arms swing out and fold against a mast that stands still', () => {
    expect(towerTween(restPose(on()), restPose(run(on(), { type: 'preStart', t: 0, beat: 450, scrollY: 0 }))).ms).toBe(0);
    const gone = run(caught(), { type: 'handover' }, { type: 'workDone' }), none = restPose(gone), up = restPose(run(gone, { type: 'landBegin' }));
    const rise = towerTween(none, up);
    expect(rise.at(0)).toMatchObject({ mast: MAST_FULL, swing: 0 });
    expect(rise.at(rise.ms)).toMatchObject({ mast: MAST_FULL, swing: up.swing });
    expect(up.swing).toBeGreaterThan(0.2);
    const fold = towerTween(up, none);
    expect(fold.at(180).mast).toBe(MAST_FULL);
    expect(fold.at(fold.ms)).toMatchObject({ mast: MAST_FULL, swing: 0, boosterHeld: 0 });
    expect(towerTween(up, up).ms).toBe(0);
    expect(TOWER_KEYS.filter((k) => (VEHICLE_KEYS as readonly string[]).includes(k))).toEqual([]);
  });
});
