import { describe, expect, it } from 'vitest';
import { type PadEvent, type PadState, initialPad, padStep } from '../src/core/pad';
import {
  BOOSTER_HELD, FEED, GROUND, MAST_FULL, type Pose, SHIP_CATCH, SHIP_SEAT, STACK, TOWER_KEYS, VEHICLE_KEYS, WORK, giveFor, restPose, towerTween, workPose,
} from '../src/core/scene';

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
