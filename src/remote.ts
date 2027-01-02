/// <reference path="./env.d.ts" />
/**
 * The rocket from anywhere (experimental: the names may still change). A menu, a command palette, a script that never sees React: what has no `ref` to
 * `<Rocket>` asks for the same things here, and listens for the same moments. A button in plain HTML needs no script of its own:
 * `<button data-rocket-ask="launch">`, `home`, or a cue's name. And a short list of acts can be flown in order, a flight plan: `fly([...])`, or
 * `<button data-rocket-plan="launch satellites salute home">`.
 *
 * It is small so that a page can have it in its first code and load the flight when it likes: it imports only types, so no React, no three and nothing
 * of the flight comes with it. A command answers what the ref's answers, and false while no `<Rocket>` is mounted.
 */
import type { RocketCue, RocketEvent, RocketEventName, RocketHandle, RocketPhase } from './flight/rig';

export type { RocketCue, RocketEvent, RocketEventName, RocketPhase };

/** One step of a flight plan: `launch`, `home`, a cue's name, or a number: a wait in seconds. */
export type RocketPlanStep = 'launch' | 'home' | RocketCue | number;
/**
 * Why a plan is over: every step has had its turn; its stop function was called; a new plan took its place; the reader scrolled during the flight home;
 * the ship was brought home at once (your panel, a hidden tab, the window); the panel was opened with the ship on the pad; the tab was hidden; or
 * `<Rocket>` unmounted.
 */
export type RocketPlanEnd = 'flown' | 'stopped' | 'replaced' | 'scrolled' | 'snapped' | 'panel' | 'hidden' | 'unmounted';
/** What a plan says as it goes. `at`: the step's place in the list, from 0. `refused` is said once a step, however often it is asked again. */
export type RocketPlanNote = { state: 'refused' | 'done' | 'skipped'; at: number; step: RocketPlanStep } | { state: 'ended'; why: RocketPlanEnd };

const ASK = 'data-rocket-ask';
const PLAN = 'data-rocket-plan';
/** Seconds a step is given before it is skipped, where `--rocket-plan-wait` sets none, and the most it may set. */
const WAIT = 60, WAIT_MOST = 300;
/**
 * Every step there is by name, and the moment that tells of it. `gear` and `barge` have none (a turn of the gear is never told, a barge is word for later):
 * they are done once taken.
 */
const TOLD: Record<Exclude<RocketPlanStep, number>, RocketEventName | null> = { launch: 'liftoff', home: 'landed', satellites: 'satellites', rocks: 'rocks', gear: null, barge: null, roll: 'quiet-lap', look: 'quiet-lap', turn: 'polar-turn', salute: 'salute' };
const known = (step: RocketPlanStep) => typeof step === 'number' || Object.prototype.hasOwnProperty.call(TOLD, step);
/**
 * Seconds an act goes on after it is told: its moment is its beginning. A plan's `home` waits this long, or the flight home would cut the act short: a
 * batch is still coming out of the hatch, the rocks are on their way in, the hull is in the middle of its move. (No other step waits: the flight itself
 * holds an act back until there is room for it.)
 */
const PLAYS: Partial<Record<RocketPlanStep, number>> = { satellites: 8, rocks: 8, roll: 6, look: 6, turn: 8, salute: 3 };

/**
 * How long the flight has yet to keep an act waiting, ms (0: not at all): the quiet stretch between the satellites and the turn up over the poles, or a turn
 * it has taken and not yet made. Asking, while it does, holds the ship out.
 */
type Waits = (act: 'satellites' | 'turn') => number;
type Mounted = { handle: RocketHandle; phase: () => RocketPhase; waits?: Waits };
// The mounted flights, the latest last: the latest is the one that answers.
const mounted: Mounted[] = [];
const live = () => mounted[mounted.length - 1];

export const launch = (): boolean => live()?.handle.launch() ?? false;
export const home = (): boolean => live()?.handle.home() ?? false;
export const cue = (name: RocketCue): boolean => live()?.handle.cue(name) ?? false;
/** Where the flight is; null while no `<Rocket>` is mounted. */
export const phase = (): RocketPhase | null => live()?.phase() ?? null;

/** Calls `fn` at each moment of that name, from now on, whether the flight is up yet or not. Returns what ends it. */
export const on = (name: RocketEventName, fn: (e: RocketEvent) => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}; // (a server render)
  const hear = (e: Event) => {
    const told = (e as CustomEvent<RocketEvent>).detail;
    if (told?.name === name) fn(told);
  };
  window.addEventListener('rocket:event', hear);
  return () => window.removeEventListener('rocket:event', hear);
};

// What a plan has to know of the stay under way. Whether it has had its batch of satellites: the flight would take a second `cue('satellites')` once
// the first batch is gone, and a plan does not ask. And whether its ship is lost: the phase stays the orbit's until the pad is clear, with no ship up.
let batch = false, lost = false;
const count = (e: Event) => {
  const name = (e as CustomEvent<RocketEvent>).detail?.name;
  if (name === 'satellites') batch = true;
  else if (name === 'ship-lost') lost = true;
  else if (name === 'liftoff') batch = lost = false;
  else if (name === 'landed') batch = false; // (a go-around is the same stay: it tells neither)
};

// The plan under way: what ends it. One at a time.
let ending: ((why: RocketPlanEnd) => void) | null = null;

/** Calls `fn` with each thing a plan says, `fly`'s and a button's alike (the window event `rocket:plan`). Returns what ends it. */
export const onPlan = (fn: (note: RocketPlanNote) => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  const hear = (e: Event) => fn((e as CustomEvent<RocketPlanNote>).detail);
  window.addEventListener('rocket:plan', hear);
  return () => window.removeEventListener('rocket:plan', hear);
};

/**
 * Flies a plan: the steps in order, each asked for when the one before has been told as done. Nothing is forced: a step is asked of the flight as the
 * ref's commands are, a refused one is asked again about once a second, and one that has not come `--rocket-plan-wait` seconds after it was first asked
 * is skipped (a `turn` or `satellites` the flight itself keeps waiting has its seconds from when that is over). A step by no name there is gets skipped
 * at once. Returns what stops it. A new plan ends the one before.
 */
export const fly = (steps: readonly RocketPlanStep[]): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  const set = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rocket-plan-wait'));
  const wait = Number.isFinite(set) ? Math.min(WAIT_MOST, set) : WAIT;
  if (wait <= 0) return () => {}; // (plans are ignored)
  ending?.('replaced');
  // `at`: the step it is on. `taken`: the flight has said it will come. `due`: when the step is skipped, or a number's wait is over. `played`: when the
  // last act has been seen through. `away`: this flight is on its way home, or lost, without the plan having asked: it has no more acts to give.
  // `latest`: as far as the flight's keeping an act waiting may put `due` off.
  let at = -1, step: RocketPlanStep = 0, taken = false, refused = false, due = 0, latest = 0, played = 0, away = false, over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const say = (note: RocketPlanNote) => queueMicrotask(() => window.dispatchEvent(new CustomEvent('rocket:plan', { detail: note })));
  const act = () => typeof step === 'string' && step !== 'launch' && step !== 'home';
  const next = () => {
    step = steps[++at]!;
    if (at >= steps.length) return end('flown');
    if (!known(step)) {
      if (process.env.NODE_ENV !== 'production') console.warn(`scroll-rocket: a flight plan has no step ${JSON.stringify(step)}; skipped`);
      return pass('skipped');
    }
    taken = refused = false;
    // (a number waits its own seconds; every other step has the limit from when it is first asked, which for `home` is once the last act is seen through)
    due = typeof step === 'number' ? Date.now() + (step > 0 ? step * 1000 : 0) : Math.max(Date.now(), step === 'home' ? played : 0) + wait * 1000;
    latest = due + (WAIT_MOST - wait) * 1000;
    look();
  };
  const pass = (state: 'done' | 'skipped') => {
    say({ state, at, step });
    next();
  };
  // Looks at the step it is on, asks for it if it is still to be asked, and sets the one timer there is.
  const look = () => {
    clearTimeout(timer);
    // (a panel opened with the ship on the pad tells no moment: the button's own open mark, which the stylesheet reads too, does)
    if (document.querySelector('.rocket-pill[data-open]')) return end('panel');
    const now = Date.now(), early = step === 'home' && !taken && now < played;
    // (an orbit takes its time over a turn, and keeps a long quiet between it and the satellites: a step's seconds do not run out while the flight does that)
    const held = step === 'turn' || (step === 'satellites' && !batch) ? (live()?.waits?.(step) ?? 0) : 0;
    if (held > 0) due = Math.max(due, Math.min(latest, now + held + wait * 1000));
    if (typeof step === 'number') {
      if (now >= due) return pass('done');
    } else if (!taken) {
      const where = phase();
      if (step === 'launch' ? !lost && (where === 'climb' || where === 'orbit') : step === 'home' && where === 'pad') return pass('done');
      if (now >= due || (away && act())) return pass('skipped');
      // (on its way already, by the idle call or your own: there is nothing to ask)
      if (step === 'home' && where === 'home') taken = true;
      else if (!early) {
        taken = step === 'launch' ? launch() : step === 'home' ? home() : !(step === 'satellites' && batch) && cue(step);
        if (taken && !TOLD[step]) return pass('done');
        if (!taken && !refused) { refused = true; say({ state: 'refused', at, step }); }
      }
    } else if (now >= due) return pass('skipped');
    timer = setTimeout(look, Math.min(1000, (early && !taken ? played : due) - now));
  };
  const heard = (e: Event) => {
    const told = (e as CustomEvent<RocketEvent>).detail;
    if (!told) return;
    count(e); // (before the next step is looked at: a plan given before the flight was up hears the moment first)
    if (told.name === 'go-around') return end('scrolled');
    if (told.name === 'landed' && told.detail === 'snapped') return end('snapped');
    if (told.name === 'liftoff') away = false;
    else if (told.name === 'ship-lost' || (told.name === 'heading-home' && step !== 'home')) away = true;
    // (the step's moment counts whoever asked for it, the flight's own batch or rocks too; a quiet lap only with that very move, a salute only if asked)
    if (typeof step !== 'number' && told.name === TOLD[step] && (told.name !== 'quiet-lap' || told.detail === step) && (told.name !== 'salute' || told.detail === 'host')) {
      const plays = PLAYS[step];
      if (plays) played = Date.now() + plays * 1000;
      pass('done');
    } else if (away && act()) pass('skipped');
  };
  // A scroll during the flight home is the reader's: it calls a flight home off, one the plan asked for and that has not yet begun too.
  const scrolled = () => { if (phase() === 'home' || (step === 'home' && taken)) end('scrolled'); };
  const hidden = () => { if (document.hidden) end('hidden'); };
  const end = (why: RocketPlanEnd) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    window.removeEventListener('rocket:event', heard);
    window.removeEventListener('scroll', scrolled);
    document.removeEventListener('visibilitychange', hidden);
    if (ending === end) ending = null;
    say({ state: 'ended', why });
  };
  ending = end;
  if (document.hidden) end('hidden');
  else {
    window.addEventListener('rocket:event', heard);
    window.addEventListener('scroll', scrolled, { passive: true });
    document.addEventListener('visibilitychange', hidden);
    next();
  }
  return () => end('stopped');
};

// One listener for every button there is, those added later too. A native button makes a click of Enter and Space itself.
const click = (e: Event) => {
  const asker = e.target instanceof Element ? e.target.closest(`[${ASK}], [${PLAN}]`) : null;
  if (!asker || asker.matches(':disabled')) return;
  const plan = asker.getAttribute(PLAN);
  if (plan !== null) {
    // (words apart by spaces or commas; a number is a wait)
    fly((plan.match(/[^\s,]+/g) ?? []).map((word) => (Number.isFinite(Number(word)) ? Number(word) : (word as RocketPlanStep))));
    return;
  }
  const ask = asker.getAttribute(ASK);
  if (ask === 'launch') launch();
  else if (ask === 'home') home();
  else cue(ask as RocketCue); // (a name the flight does not have is refused there)
};

/** @internal `<Rocket>` joins here while it is mounted. Returns what takes it out again. */
export const register = (handle: RocketHandle, phase: () => RocketPhase, waits?: Waits) => {
  const one: Mounted = { handle, phase, waits };
  if (!mounted.length) {
    document.addEventListener('click', click);
    window.addEventListener('rocket:event', count);
  }
  mounted.push(one);
  return () => {
    const i = mounted.indexOf(one);
    if (i < 0) return;
    mounted.splice(i, 1);
    if (mounted.length) return;
    document.removeEventListener('click', click);
    window.removeEventListener('rocket:event', count);
    batch = lost = false;
    // (a beat later: React's strict mode takes a flight out and puts it straight back, and a plan given before it was up is to live through that)
    queueMicrotask(() => { if (!mounted.length) ending?.('unmounted'); });
  };
};
