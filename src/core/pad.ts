/**
 * The pad sequencer: the only writer of what the catch tower and the pad show. Pure: no DOM and no timers of its own, time is passed
 * in, and a wait it needs is handed to the host as `wake` (the host times it and sends 'wake' back with its id).
 *
 * With `booster: false` (what the rocket runs today) it is the tower alone: off, ready, open, caught, the scroll launch's pre-launch
 * beat, the stow after a catch and the arms closing again once a climbing ship is clear of the pill. With `booster: true` it also
 * holds where the booster, the transporter and the mount are, and its two gates say when the ship may launch and when it may land.
 */
export type Tower = 'off' | 'ready' | 'open' | 'caught';
/** Where the ship is: on its pad (or on the booster there), flying, coming down, or hanging in the arms (booster on only). */
export type ShipAt = 'pad' | 'flight' | 'landing' | 'arms';
export type BoosterAt = 'none' | 'truck' | 'pad' | 'flight' | 'arms';
/** A finite piece of pad work: the stack driven in at load, the caught booster driven off, the next one driven in under the ship. */
export type PadWork = 'delivery' | 'clear' | 'restack';
export type Truck = 'away' | 'in' | 'out';
/** 'fly' lifts off; 'static' (reduced motion) shows the stack and never launches; 'compact' (narrow or touch) shows the ship alone. */
export type PadMode = 'fly' | 'static' | 'compact';

/** How much faster pad work (and the booster's way home) runs while the ship is waiting on it. */
export const HURRY = 2.5;
/**
 * How many times as fast as written a piece of pad work is played at the pad's `rate`, when it is written `pace` times as long as a waiting ship can afford
 * (core/scene restackAt): as written while nobody waits, and HURRY times the pace as well once somebody does. So the wait is the same at any pace: an unhurried
 * truck never holds a launch up.
 */
export const workSpeed = (rate: number, pace = 1) => (rate > 1 ? rate * pace : rate);
/** A scroll mid-landing this close to the pad (px) is a whole new liftoff, but only without a booster: there is none to launch on. */
export const RELIFT_PX = 14;

export type PadState = {
  booster: boolean;
  mode: PadMode;
  tower: Tower;
  /** Counts the changes that are shown with no transition. */
  snaps: number;
  /** The scroll launch's pre-launch beat: begun at t0, ignition due at go. v, y, t: the scroll speed sampled during it. */
  pre: null | { t0: number; go: number; v: number; y: number; t: number };
  /** Since when the ship has been clear of the pill in this chase (-1: it is not). */
  clearT: number;
  wake: null | { id: number; ms: number };
  wakes: number;
  ship: ShipAt;
  boosterAt: BoosterAt;
  /** The ship and the booster are joined. */
  stacked: boolean;
  work: PadWork | null;
  truck: Truck;
  /** The piers that hold the booster off the button while the truck is under it. */
  mount: boolean;
  /** 'folded': nothing is due, so the arms lie against the mast (which always stands). */
  mast: 'up' | 'folded';
  /** Playback rate of the pad work and the booster's flight. */
  rate: number;
  launchQueued: boolean;
  landQueued: boolean;
  /**
   * A launch asked for once the arms have the ship. It joins the queue when the new booster is under the ship: any sooner the flight would call it off
   * (still coming down), or start a second frame loop (queued from the very frame that parks it).
   */
  launchHeld: boolean;
};

export type PadEvent =
  | { type: 'preStart'; t: number; beat: number; scrollY: number }
  | { type: 'preScroll'; t: number; beat: number; scrollY: number }
  | { type: 'preCancel' }
  /** A launch, or a landing, that was waiting on pad work is off (the page went back to the top, or scrolled on again). */
  | { type: 'launchCancel' }
  | { type: 'landCancel' }
  /** A frame of the hover countdown, `el` ms into it; `shown`: the host's sheet shows a tower at this width. */
  | { type: 'countdown'; el: number; countT: number; towerDur: number; shown: boolean }
  | { type: 'countCancel' }
  | { type: 'ignition' }
  /** A frame of the chase: whether the ship is above the pill. */
  | { type: 'chase'; t: number; clear: boolean; delay: number }
  | { type: 'landBegin' }
  | { type: 'armsReach' }
  | { type: 'touchdown' }
  | { type: 'relight' }
  /** Parked after a catch: the tower folds `stowMs` later. */
  | { type: 'home'; stowMs: number }
  | { type: 'wake'; id: number }
  /** Home at once (the pill's panel opened, the tab hidden): no half states left behind. */
  | { type: 'snap' }
  /** The window crossed a breakpoint or the motion setting changed: home at once, as the new mode shows it. */
  | { type: 'mode'; mode: PadMode }
  // the booster's own (ignored with booster: false)
  | { type: 'work'; work: 'delivery' | 'restack' }
  /** The load changes hands: truck to mount and pad, arms to truck, or the ship set down on the new booster. */
  | { type: 'handover' }
  | { type: 'workDone' }
  | { type: 'launchWanted' }
  /** The booster parts: for the arms, or for the barge at sea (flight/sea), which leaves the arms nothing to wait for. */
  | { type: 'staged'; to?: 'barge' }
  /** It stands on the barge: gone from the pad until the truck brings a fresh one for the next stack. */
  | { type: 'boosterLanded' }
  | { type: 'boosterCaught' }
  | { type: 'landWanted' };

const stacks = (booster: boolean, mode: PadMode) => booster && mode !== 'compact';

export const initialPad = ({ booster = false, mode = 'fly' }: { booster?: boolean; mode?: PadMode } = {}): PadState => ({
  booster, mode, tower: 'off', snaps: 0, pre: null, clearT: -1, wake: null, wakes: 0,
  ship: 'pad', boosterAt: stacks(booster, mode) ? 'pad' : 'none', stacked: stacks(booster, mode),
  work: null, truck: 'away', mount: false, mast: 'up', rate: 1, launchQueued: false, landQueued: false, launchHeld: false,
});

/** May the ship launch now? Without a booster the host's own rules decide; with one it must stand on it with the pad at rest. */
export const mayLaunch = (s: PadState) => !s.booster || (s.mode === 'fly' && s.ship === 'pad' && s.boosterAt === 'pad' && s.stacked && s.work === null);
/** May the ship land now? Not while a booster is under it, in the air or in the arms. */
export const mayLand = (s: PadState) => !s.booster || (!s.stacked && s.boosterAt !== 'flight' && s.boosterAt !== 'arms');
/** A landing is wanted while still stacked in flight: the booster parts first. */
export const mustStage = (s: PadState) => s.booster && s.stacked && s.boosterAt === 'flight';
/** The pre-launch beat is over. */
export const preDue = (s: PadState, t: number) => !!s.pre && t >= s.pre.go;
/**
 * A scroll mid-landing: climb from where it is, or (no booster, all but down) lift off from the pad again. With a booster, once the
 * arms have it (`down`) it is committed: it waits, and launches on the booster that is brought in under it.
 */
export const goAround = (s: PadState, distToPad: number, down = false): 'liftoff' | 'climb' | 'wait' =>
  s.booster ? (down ? 'wait' : 'climb') : distToPad < RELIFT_PX ? 'liftoff' : 'climb';
/** The staging height (window y, downward): as planned, but at least one booster length above the arms when the planet hangs low. */
export const stagingY = (wantY: number, armsY: number, boosterLen: number) => Math.min(wantY, armsY - boosterLen);

/** Parked and whole, with nothing under way. */
const home = (s: PadState): PadState => {
  const stacked = stacks(s.booster, s.mode);
  // A snap counts when something shown changes at once: the tower, or with a booster anything about the pad.
  const moved = s.tower !== 'off' || (s.booster && (s.ship !== 'pad' || s.work !== null || s.stacked !== stacked || s.truck !== 'away' || s.mount));
  return {
    ...s, ship: 'pad', tower: 'off', snaps: moved ? s.snaps + 1 : s.snaps, pre: null, clearT: -1, wake: null,
    boosterAt: stacked ? 'pad' : 'none', stacked, work: null, truck: 'away', mount: false, mast: 'up', rate: 1, launchQueued: false, landQueued: false, launchHeld: false,
  };
};

const withPre = (s: PadState, e: { t: number; beat: number; scrollY: number }): PadState => {
  const p = s.pre;
  if (!p) return s;
  let { v, y, t } = p;
  const dt = e.t - t;
  if (dt >= 8) { v = Math.max(v, Math.abs(e.scrollY - y) / (dt / 1000)); y = e.scrollY; t = e.t; }
  // Fast scrolling shortens the beat, never below 40%, so the tower always shows.
  const f = Math.min(1, Math.max(0.4, 1 - Math.max(0, v - 1500) / 4000));
  return { ...s, pre: { t0: p.t0, go: Math.min(p.go, p.t0 + e.beat * f), v, y, t } };
};

export function padStep(s: PadState, e: PadEvent): PadState {
  switch (e.type) {
    case 'preStart':
      return { ...s, tower: 'ready', pre: { t0: e.t, go: e.t + e.beat, v: 0, y: e.scrollY, t: e.t } };
    case 'preScroll':
      return withPre(s, e);
    case 'launchCancel':
      // Handover may already have stood the tower up for it: it goes as after any other launch that is called off.
      return s.launchQueued ? { ...s, launchQueued: false, launchHeld: false, rate: s.landQueued ? s.rate : 1, tower: s.ship === 'pad' && s.tower === 'ready' && !s.pre ? 'off' : s.tower } : s;
    case 'landCancel': {
      if (!s.landQueued) return s;
      // Arms kept out for that landing after the booster left fold away again.
      const fold = s.ship === 'flight' && s.boosterAt === 'none' && s.work === null;
      return { ...s, landQueued: false, rate: s.launchQueued ? s.rate : 1, ...(fold ? { tower: 'ready' as const, mast: 'folded' as const } : {}) };
    }
    case 'preCancel':
      return s.pre ? { ...s, pre: null, tower: s.ship === 'pad' && s.tower === 'ready' ? 'off' : s.tower } : s;
    case 'countdown':
      // The tower stands up under the numbers and is whole by "1".
      return s.tower === 'off' && e.shown && e.el >= Math.max(0, Math.min(0.5 * e.countT, 2 * e.countT - 1.15 * e.towerDur)) ? { ...s, tower: 'ready' } : s;
    case 'countCancel':
      return s.ship === 'pad' && s.tower === 'ready' && !s.pre ? { ...s, tower: 'off' } : s;
    case 'ignition':
      // A tower that is up lets go: its arms swing clear (and close again once the ship is past the pill).
      return {
        ...s, ship: 'flight', tower: s.tower === 'off' ? 'off' : 'open', pre: null, wake: null, clearT: -1, launchQueued: false, launchHeld: false,
        boosterAt: s.booster ? 'flight' : s.boosterAt,
      };
    case 'chase': {
      // With a booster the cycle's own events move the arms. Without one they close (or the tower rises) a beat after the ship is clear.
      // clearT is not reset once that has happened, so arms opened again later in the same chase close on the very next frame.
      // On a booster the arms stay down at its shoulder until the whole stack is past the tower, then go up to wait for it.
      if (s.booster) return s.stacked && e.clear && s.clearT < 0 ? { ...s, clearT: e.t } : s;
      if (s.tower !== 'off' && s.tower !== 'open') return s;
      if (!e.clear) return s.clearT === -1 ? s : { ...s, clearT: -1 };
      const clearT = s.clearT < 0 ? e.t : s.clearT;
      if (e.t - clearT >= e.delay) return { ...s, clearT, tower: 'ready' };
      return clearT === s.clearT ? s : { ...s, clearT };
    }
    case 'landBegin':
      return { ...s, ship: 'landing', tower: 'open', wake: null, mast: 'up', landQueued: false, launchHeld: false };
    case 'armsReach':
      return s.tower === 'open' ? { ...s, tower: 'caught' } : s;
    case 'touchdown':
      return s.tower === 'caught' ? s : { ...s, tower: 'caught' };
    case 'relight':
      // With a booster already gone the arms fold away again, as they were while the ship was out.
      return { ...s, ship: 'flight', tower: s.tower === 'off' ? 'off' : 'ready', ...(s.booster && s.boosterAt === 'none' ? { mast: 'folded' as const } : {}) };
    case 'home':
      // With a booster the ship hangs in the arms and the next booster is driven in under it; the tower stays.
      // With a launch held since the catch that work hurries, as it does for any launch waiting on it.
      if (s.booster) return { ...s, ship: 'arms', clearT: -1, wake: null, work: 'restack', boosterAt: 'truck', truck: 'in', stacked: false, ...(s.launchHeld ? { rate: HURRY } : {}) };
      return { ...s, ship: 'pad', clearT: -1, wake: { id: s.wakes + 1, ms: e.stowMs }, wakes: s.wakes + 1 };
    case 'wake':
      return s.wake?.id === e.id ? { ...s, wake: null, tower: s.ship === 'pad' ? 'off' : s.tower } : s;
    case 'snap':
      return home(s);
    case 'mode':
      return e.mode === s.mode ? s : home({ ...s, mode: e.mode });
    default:
      return s.booster ? boosterStep(s, e) : s;
  }
}

type BoosterEvent = Extract<PadEvent, { type: 'work' | 'handover' | 'workDone' | 'launchWanted' | 'staged' | 'boosterLanded' | 'boosterCaught' | 'landWanted' }>;

function boosterStep(s: PadState, e: BoosterEvent): PadState {
  switch (e.type) {
    case 'work':
      return { ...s, work: e.work, boosterAt: 'truck', truck: 'in', mount: false, stacked: e.work === 'delivery', ship: e.work === 'delivery' ? 'pad' : 'arms' };
    case 'handover':
      if (s.work === 'clear') return { ...s, boosterAt: 'truck', truck: 'out', tower: 'open' };
      if (s.work === 'restack') return { ...s, ship: 'pad', boosterAt: 'pad', stacked: true, mount: true, truck: 'out', tower: 'open', ...(s.launchHeld ? { launchHeld: false, launchQueued: true } : {}) };
      // A launch waiting on the delivery gets its tower while the truck drives off.
      if (s.work === 'delivery') return { ...s, boosterAt: 'pad', mount: true, truck: 'out', tower: s.launchQueued ? 'ready' : s.tower };
      return s;
    case 'workDone': {
      if (!s.work) return s;
      const done = { ...s, work: null, truck: 'away', mount: false, rate: 1 } satisfies PadState;
      // The booster is gone: while the ship is out the arms close and the mast folds; a ship already waiting to land keeps them out.
      if (s.work === 'clear') return { ...done, boosterAt: 'none', ...(s.ship === 'flight' && !s.landQueued ? { tower: 'ready' as const, mast: 'folded' as const } : {}) };
      // The tower folds after a restack, unless the next launch is already waiting on it.
      return s.work === 'restack' ? { ...done, tower: s.launchQueued ? 'ready' : 'off' } : done;
    }
    case 'launchWanted':
      // Coming down: the flight asks only once the arms have the ship, and it is held until the ship is home.
      if (s.mode === 'fly' && s.ship === 'landing') return s.launchHeld ? s : { ...s, launchHeld: true };
      // During a delivery or restack the work runs faster and the launch follows it (the host launches once mayLaunch holds).
      return s.mode === 'fly' && (s.work === 'delivery' || s.work === 'restack') && !s.launchQueued ? { ...s, rate: HURRY, launchQueued: true } : s;
    case 'staged':
      // The arms open to wait for it, whether or not the tower stood up for the launch. A barge-bound one leaves them folded,
      // unless a landing is already waiting.
      if (!s.stacked) return s;
      return { ...s, stacked: false, ...(e.to === 'barge' && !s.landQueued ? { tower: 'ready' as const, mast: 'folded' as const } : { tower: 'open' as const, mast: 'up' as const }) };
    case 'boosterLanded':
      if (s.stacked || s.boosterAt !== 'flight') return s;
      return { ...s, boosterAt: 'none', rate: 1, ...(s.ship === 'flight' && !s.landQueued ? { tower: 'ready' as const, mast: 'folded' as const } : {}) };
    case 'boosterCaught':
      return { ...s, boosterAt: 'arms', stacked: false, tower: 'caught', mast: 'up', work: 'clear', truck: 'in' };
    case 'landWanted':
      return mayLand(s) || s.landQueued ? s : { ...s, rate: HURRY, landQueued: true };
  }
}
