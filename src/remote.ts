/// <reference path="./env.d.ts" />
/**
 * The rocket from anywhere (experimental: the names may still change). A menu, a command palette, a script that never sees React: what has no `ref` to
 * `<Rocket>` asks for the same things here, and listens for the same moments. A button in plain HTML needs no script of its own:
 * `<button data-rocket-ask="launch">`, `home`, or a cue's name.
 *
 * It is small so that a page can have it in its first code and load the flight when it likes: it imports only types, so no React, no three and nothing
 * of the flight comes with it. A command answers what the ref's answers, and false while no `<Rocket>` is mounted.
 */
import type { RocketCue, RocketEvent, RocketEventName, RocketHandle, RocketPhase } from './flight/rig';

export type { RocketCue, RocketEvent, RocketEventName, RocketPhase };

const ASK = 'data-rocket-ask';

type Mounted = { handle: RocketHandle; phase: () => RocketPhase };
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

// One listener for every button there is, those added later too. A native button makes a click of Enter and Space itself.
const click = (e: Event) => {
  const asker = e.target instanceof Element ? e.target.closest(`[${ASK}]`) : null;
  if (!asker || asker.matches(':disabled')) return;
  const ask = asker.getAttribute(ASK);
  if (ask === 'launch') launch();
  else if (ask === 'home') home();
  else cue(ask as RocketCue); // (a name the flight does not have is refused there)
};

/** @internal `<Rocket>` joins here while it is mounted. Returns what takes it out again. */
export const register = (handle: RocketHandle, phase: () => RocketPhase) => {
  const one: Mounted = { handle, phase };
  if (!mounted.length) document.addEventListener('click', click);
  mounted.push(one);
  return () => {
    const i = mounted.indexOf(one);
    if (i < 0) return;
    mounted.splice(i, 1);
    if (!mounted.length) document.removeEventListener('click', click);
  };
};
