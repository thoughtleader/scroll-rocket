import { type PadEvent, type PadMode, type PadState, initialPad, mayLand, mayLaunch, padStep } from '../core/pad';

/**
 * The pad sequencer's hands (core/pad.ts decides): the one place the tower is written to the page (html[data-tower], and
 * data-tower-snap for a change with no transition) and the one timer for the wait the sequencer asks for. With a booster the pad's
 * stage (stage/padStage) makes it and the flight is handed it; without one the flight makes its own.
 */
export function createPadHost({ root, booster, mode }: { root: HTMLElement; booster: boolean; mode?: PadMode }) {
  let s = initialPad({ booster, mode }), timer = 0, snapRaf = 0;
  // Where events are written and how slow the clock runs: the flight's, once it is up (dev checks).
  let log: (ev: string) => void = () => {}, timeScale = () => 1;
  const watchers = new Set<(s: PadState, was: PadState) => void>();
  /** Hand the sequencer an event and show what changed; false if nothing did. */
  const send = (e: PadEvent): boolean => {
    const was = s;
    s = padStep(was, e);
    if (s === was) return false;
    const snap = s.snaps !== was.snaps;
    if (snap) {
      root.setAttribute('data-tower-snap', '');
      cancelAnimationFrame(snapRaf);
      snapRaf = requestAnimationFrame(() => { snapRaf = requestAnimationFrame(() => root.removeAttribute('data-tower-snap')); });
    }
    if (snap || s.tower !== was.tower) {
      root.dataset.tower = s.tower;
      log(`tower ${s.tower}${snap ? ' (snap)' : ''}`);
    }
    if (s.wake !== was.wake) {
      if (timer) { clearTimeout(timer); timer = 0; }
      const wake = s.wake;
      if (wake) timer = window.setTimeout(() => { timer = 0; send({ type: 'wake', id: wake.id }); }, wake.ms / timeScale());
    }
    for (const w of watchers) w(s, was);
    return true;
  };
  return {
    send,
    get s() { return s; },
    get timeScale() { return timeScale(); },
    /** A launch is wanted: may it go now? (With a booster the sequencer hurries what is in the way.) */
    askLaunch: () => { send({ type: 'launchWanted' }); return mayLaunch(s); },
    /** A landing is wanted: may it begin now? */
    askLand: () => { send({ type: 'landWanted' }); return mayLand(s); },
    attach(to: { log: (ev: string) => void; timeScale: () => number }) { log = to.log; timeScale = to.timeScale; },
    /** Told of every change; returns what stops it. */
    watch(w: (s: PadState, was: PadState) => void) { watchers.add(w); return () => { watchers.delete(w); }; },
    dispose: () => {
      cancelAnimationFrame(snapRaf);
      if (timer) { clearTimeout(timer); timer = 0; }
      watchers.clear();
      root.removeAttribute('data-tower');
    },
  };
}
export type PadHost = ReturnType<typeof createPadHost>;
