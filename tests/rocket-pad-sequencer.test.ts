import { describe, expect, it } from 'vitest';
import {
  HURRY, type PadEvent, type PadState, goAround, initialPad, mayLand, mayLaunch, mustStage, padStep, preDue, stagingY, workSpeed,
} from '../src/core/pad';
import { WORK, restackAt, workSpan } from '../src/core/scene';
import { DEFAULTS } from '../src/core/tune';

/** The pad sequencer (packages/scroll-rocket/src/core/pad.ts): today's tower (booster off), then every row of the booster's "Fast paths" table. */
const run = (s: PadState, ...events: PadEvent[]) => events.reduce(padStep, s);
const off = () => initialPad();
const on = (mode: PadState['mode'] = 'fly') => initialPad({ booster: true, mode });
const beat: PadEvent = { type: 'preStart', t: 1000, beat: 450, scrollY: 40 };
/** Booster on: launched, staged, the booster home in the arms, lowered and driven off; the ship still out. */
const cleared = () => run(on(), { type: 'ignition' }, { type: 'staged' }, { type: 'boosterCaught' }, { type: 'handover' }, { type: 'workDone' });

describe('today: the tower alone (booster: false)', () => {
  it('a scroll launch stands the tower up, waits out the beat, then lets go at ignition', () => {
    const s = run(off(), beat);
    expect(s.tower).toBe('ready');
    expect(preDue(s, 1449)).toBe(false);
    expect(preDue(s, 1450)).toBe(true);
    expect(run(s, { type: 'ignition' })).toMatchObject({ tower: 'open', pre: null, ship: 'flight' });
    expect(run(off(), { type: 'ignition' }).tower).toBe('off');
  });

  it('fast scrolling shortens the beat, never below 40%', () => {
    expect(run(off(), beat, { type: 'preScroll', t: 1100, beat: 450, scrollY: 390 }).pre?.go).toBeCloseTo(1000 + 450 * 0.5);
    expect(run(off(), beat, { type: 'preScroll', t: 1010, beat: 450, scrollY: 4000 }).pre?.go).toBe(1180);
  });

  it('a cancelled beat or countdown folds the tower away', () => {
    expect(run(off(), beat, { type: 'preCancel' })).toMatchObject({ tower: 'off', pre: null });
    const count: PadEvent = { type: 'countdown', el: 200, countT: 800, towerDur: 520, shown: true };
    expect(run(off(), count).tower).toBe('off');
    expect(run(off(), { ...count, el: 400 }).tower).toBe('ready');
    expect(run(off(), { ...count, el: 400, shown: false }).tower).toBe('off');
    expect(run(off(), { ...count, el: 400 }, { type: 'countCancel' }).tower).toBe('off');
  });

  it('closes the arms a beat after the ship clears the pill, and on the next frame for arms opened again', () => {
    const clear = (t: number): PadEvent => ({ type: 'chase', t, clear: true, delay: 600 });
    let s = run(off(), { type: 'ignition' }, clear(100), clear(699));
    expect(s.tower).toBe('off');
    s = run(s, clear(700));
    expect(s.tower).toBe('ready');
    s = run(s, { type: 'landBegin' }, { type: 'relight' });
    expect(run({ ...s, tower: 'open' }, clear(5000)).tower).toBe('ready');
    expect(run(run(off(), { type: 'ignition' }), clear(100), { type: 'chase', t: 300, clear: false, delay: 600 }, clear(800)).tower).toBe('off');
  });

  it('catches, parks, and folds the tower when the host sends the wake back', () => {
    const parked = run(off(), { type: 'ignition' }, { type: 'landBegin' }, { type: 'armsReach' }, { type: 'touchdown' }, { type: 'home', stowMs: 600 });
    expect(parked).toMatchObject({ tower: 'caught', ship: 'pad', wake: { id: 1, ms: 600 } });
    expect(run(parked, { type: 'wake', id: 1 }).tower).toBe('off');
    // the main way to fail: a stow left over from before a relaunch must not fold the tower
    const again = run(parked, { type: 'ignition' });
    expect(again.wake).toBeNull();
    expect(run(again, { type: 'wake', id: 1 }).tower).toBe('open');
  });

  it('a snap folds the tower with no transition, once', () => {
    const s = run(off(), beat, { type: 'snap' });
    expect(s).toMatchObject({ tower: 'off', snaps: 1, pre: null, wake: null });
    expect(run(s, { type: 'snap' }).snaps).toBe(1);
  });

  it('the gates always pass and the booster events change nothing', () => {
    const s = run(off(), { type: 'ignition' });
    expect(mayLaunch(s) && mayLand(s)).toBe(true);
    for (const type of ['staged', 'boosterCaught', 'launchWanted', 'landWanted', 'handover', 'workDone'] as const) expect(padStep(s, { type })).toBe(s);
  });
});

describe('booster fast paths', () => {
  it('scroll while parked with the stack ready: today’s timing', () => {
    const s = run(on(), { type: 'launchWanted' });
    expect(mayLaunch(s)).toBe(true);
    expect(s).toMatchObject({ rate: 1, launchQueued: false });
    expect(run(s, beat).pre?.go).toBe(1450);
  });

  it('scroll during the load delivery: it runs at 2.5x, then launches', () => {
    let s = run(on(), { type: 'work', work: 'delivery' }, { type: 'launchWanted' });
    expect(mayLaunch(s)).toBe(false);
    expect(s).toMatchObject({ rate: HURRY, launchQueued: true });
    s = run(s, { type: 'handover' });
    expect(mayLaunch(s)).toBe(false); // the truck is still leaving
    s = run(s, { type: 'workDone' });
    expect(mayLaunch(s)).toBe(true);
    expect(s).toMatchObject({ rate: 1, launchQueued: true, boosterAt: 'pad', mount: false, truck: 'away' });
    expect(run(s, { type: 'ignition' }).launchQueued).toBe(false);
    // The beat starts with the request and runs alongside the work: due, it still waits for the truck to be gone.
    const early = run(on(), { type: 'work', work: 'delivery' }, { type: 'launchWanted' }, beat, { type: 'handover' });
    expect(preDue(early, 1450) && !mayLaunch(early)).toBe(true);
    expect(run(early, { type: 'workDone' })).toMatchObject({ tower: 'ready', pre: { t0: 1000 } });
  });

  it('scroll during the restack: the same, and the tower stays up for the launch (it folds when none is waiting)', () => {
    let s = run(cleared(), { type: 'landBegin' }, { type: 'touchdown' }, { type: 'home', stowMs: 600 });
    expect(s).toMatchObject({ ship: 'arms', work: 'restack', boosterAt: 'truck', stacked: false, wake: null, tower: 'caught' });
    s = run(s, { type: 'launchWanted' });
    expect(mayLaunch(s)).toBe(false);
    expect(s).toMatchObject({ rate: HURRY, launchQueued: true });
    s = run(s, { type: 'handover' });
    expect(s).toMatchObject({ ship: 'pad', stacked: true, mount: true, tower: 'open' });
    expect(run(s, { type: 'workDone' }).tower).toBe('ready');
    expect(mayLaunch(run(s, { type: 'workDone' }))).toBe(true);
    const quiet = run(cleared(), { type: 'landBegin' }, { type: 'touchdown' }, { type: 'home', stowMs: 600 }, { type: 'handover' }, { type: 'workDone' });
    expect(quiet.tower).toBe('off');
  });

  it('an unhurried truck never holds a launch up: with a launch waiting the restack takes 472 ms at any pace', () => {
    /** How long the restack still takes, wall ms, when a launch comes to wait `at` ms (as written) into it at this pace. */
    const left = (pace: number, at = 0) => (workSpan('restack', pace).ms - at) / workSpeed(HURRY, pace);
    // the ship always launches on a booster, so this wait is the launch's: 1180 ms of work at 2.5 times its speed, as it was before the truck had a pace
    expect(WORK.restack.ms / HURRY).toBe(472);
    for (const pace of [1, 1.5, DEFAULTS.truckPace, 3]) {
      expect(left(pace), `pace ${pace}`).toBeCloseTo(472, 9);
      // asked for part way through an unhurried visit, what is left of it is shorter still
      for (const at of [200, 900, 0.5 * restackAt(pace).ms, restackAt(pace).ms - 1]) expect(left(pace, at)).toBeLessThan(472);
      // and each moment of the hurried visit comes when it did or sooner: the load changes hands no later than at pace 1
      expect(restackAt(pace).hand / workSpeed(HURRY, pace)).toBeLessThanOrEqual(WORK.restack.hand / HURRY + 1e-9);
    }
    // the sequencer asks for that hurry whenever a launch waits on the restack: held since the catch, or wanted during the work
    const home = run(cleared(), { type: 'landBegin' }, { type: 'touchdown' });
    expect(run(home, { type: 'home', stowMs: 600 }, { type: 'launchWanted' }).rate).toBe(HURRY);
    expect(run(cleared(), { type: 'landBegin' }, { type: 'launchWanted' }, { type: 'touchdown' }, { type: 'home', stowMs: 600 }).rate).toBe(HURRY);
    // with nobody waiting the work plays as written: 2360 ms as shipped, 1180 ms more than the short visit before the stack is ready again
    expect(run(home, { type: 'home', stowMs: 600 }).rate).toBe(1);
    expect(workSpeed(1, DEFAULTS.truckPace)).toBe(1);
    expect(restackAt(DEFAULTS.truckPace).ms - WORK.restack.ms).toBe(1180);
    // the pace is the restack's alone: the delivery and the booster's own hurry run at the pad's rate as they did
    expect(workSpeed(HURRY)).toBe(HURRY);
    expect(workSpan('delivery', 3).ms / workSpeed(HURRY)).toBe(WORK.delivery.ms / HURRY);
  });

  it('ship homing while the booster is in the air, in the arms or being lowered: hurry it, and wait for the arms', () => {
    const air = run(on(), { type: 'ignition' }, { type: 'staged' });
    const arms = run(air, { type: 'boosterCaught' });
    for (const s of [air, arms]) {
      expect(mayLand(s)).toBe(false);
      expect(run(s, { type: 'landWanted' })).toMatchObject({ rate: HURRY, landQueued: true });
    }
    const lowered = run(arms, { type: 'landWanted' }, { type: 'handover' });
    expect(mayLand(lowered)).toBe(true); // the arms are free while the truck drives off
    expect(run(lowered, { type: 'workDone' })).toMatchObject({ rate: 1, mast: 'up', tower: 'open' });
    expect(cleared()).toMatchObject({ mast: 'folded', tower: 'ready', boosterAt: 'none' });
    expect(run(cleared(), { type: 'landBegin' })).toMatchObject({ mast: 'up', tower: 'open' });
  });

  it('scroll while landing, at any height until caught: a go-around, never a pad launch without a booster', () => {
    expect(goAround(on(), 0)).toBe('climb');
    expect(goAround(on(), 300)).toBe('climb');
    expect(goAround(off(), 13)).toBe('liftoff');
    expect(goAround(off(), 14)).toBe('climb');
    expect(run(cleared(), { type: 'landBegin' }, { type: 'relight' })).toMatchObject({ ship: 'flight', stacked: false, boosterAt: 'none' });
  });

  it('land trigger while still stacked: stage first, booster home and arms clear, then land', () => {
    let s = run(on(), { type: 'ignition' });
    expect(mustStage(s)).toBe(true);
    expect(mayLand(s)).toBe(false);
    s = run(s, { type: 'landWanted' }, { type: 'staged' });
    expect(mustStage(s)).toBe(false);
    expect(mayLand(s)).toBe(false);
    s = run(s, { type: 'boosterCaught' });
    expect(mayLand(s)).toBe(false);
    s = run(s, { type: 'handover' });
    expect(mayLand(s)).toBe(true);
    expect(run(s, { type: 'landBegin' }).landQueued).toBe(false);
  });

  it('chat opened or tab hidden: snap to a parked full stack from any step, no half state left', () => {
    const parked = { ship: 'pad', boosterAt: 'pad', stacked: true, work: null, truck: 'away', mount: false, mast: 'up', tower: 'off', rate: 1, launchQueued: false, landQueued: false, pre: null, wake: null };
    for (const s of [
      run(on(), { type: 'work', work: 'delivery' }, { type: 'launchWanted' }),
      run(on(), beat),
      run(on(), { type: 'ignition' }),
      run(on(), { type: 'ignition' }, { type: 'staged' }, { type: 'boosterCaught' }, { type: 'landWanted' }),
      cleared(),
    ]) expect(run(s, { type: 'snap' })).toMatchObject(parked);
  });

  it('planet very close to the pad: stage lower, at least one booster length above the arms', () => {
    expect(stagingY(200, 800, 36)).toBe(200);
    expect(stagingY(790, 800, 36)).toBe(764);
  });

  it('narrow, touch or reduced motion: nothing launches; compact shows the ship alone, static the stack', () => {
    expect(on('compact')).toMatchObject({ boosterAt: 'none', stacked: false });
    expect(on('static')).toMatchObject({ boosterAt: 'pad', stacked: true });
    expect(mayLaunch(on('compact'))).toBe(false);
    expect(mayLaunch(on('static'))).toBe(false);
    expect(run(on('compact'), { type: 'snap' }).boosterAt).toBe('none');
  });

  it('with a booster the chase only says when the stack is clear of the tower, once', () => {
    const s = run(on(), { type: 'ignition' }, beat);
    const open = run(s, { type: 'ignition' });
    expect(run(open, { type: 'chase', t: 9000, clear: false, delay: 0 })).toBe(open);
    const clear = run(open, { type: 'chase', t: 9999, clear: true, delay: 0 });
    expect(clear).toEqual({ ...open, clearT: 9999 });
    expect(run(clear, { type: 'chase', t: 10100, clear: true, delay: 0 })).toBe(clear);
  });

  it('a queued launch keeps the tower for itself: up as the delivery truck leaves', () => {
    expect(run(on(), { type: 'work', work: 'delivery' }, { type: 'launchWanted' }, { type: 'handover' }).tower).toBe('ready');
    expect(run(on(), { type: 'work', work: 'delivery' }, { type: 'handover' }).tower).toBe('off');
  });

  it('a go-around with the booster gone folds the mast again', () => {
    expect(run(cleared(), { type: 'landBegin' }, { type: 'relight' })).toMatchObject({ mast: 'folded', tower: 'ready' });
    expect(run(on(), { type: 'ignition' }, { type: 'landBegin' }, { type: 'relight' }).mast).toBe('up');
  });

  it('the window crossing a breakpoint comes home at once, as the new mode shows it; the same mode is nothing', () => {
    const flying = run(on(), { type: 'ignition' });
    expect(run(flying, { type: 'mode', mode: 'compact' })).toMatchObject({ mode: 'compact', ship: 'pad', boosterAt: 'none', stacked: false, tower: 'off', snaps: 1 });
    expect(run(on('compact'), { type: 'mode', mode: 'fly' })).toMatchObject({ boosterAt: 'pad', stacked: true });
    expect(padStep(flying, { type: 'mode', mode: 'fly' })).toBe(flying);
  });

  it('a landing wanted while still stacked hurries the booster all the way off the pad', () => {
    let s = run(on(), { type: 'ignition' }, { type: 'landWanted' });
    expect(s).toMatchObject({ rate: HURRY, landQueued: true });
    for (const type of ['staged', 'boosterCaught', 'handover'] as const) {
      s = run(s, { type }, { type: 'landWanted' });
      expect(s.rate).toBe(HURRY);
    }
    s = run(s, { type: 'workDone' });
    expect(s).toMatchObject({ rate: 1, tower: 'open', mast: 'up' });
    expect(mayLand(s)).toBe(true);
  });

  it('a queued launch or landing that is called off lets go of the tower and the hurry', () => {
    const queued = run(on(), { type: 'work', work: 'delivery' }, { type: 'launchWanted' }, { type: 'handover' });
    expect(run(queued, { type: 'launchCancel' })).toMatchObject({ launchQueued: false, rate: 1, tower: 'off' });
    const waiting = run(on(), { type: 'ignition' }, { type: 'landWanted' }, { type: 'staged' });
    expect(run(waiting, { type: 'landCancel' })).toMatchObject({ landQueued: false, rate: 1, tower: 'open' });
    // the booster already gone, the arms held out only for that landing
    const gone = run(waiting, { type: 'boosterCaught' }, { type: 'handover' }, { type: 'workDone' });
    expect(run(gone, { type: 'landCancel' })).toMatchObject({ landQueued: false, tower: 'ready', mast: 'folded' });
  });
});
