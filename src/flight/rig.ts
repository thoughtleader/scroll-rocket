/** What the rocket's parts share: the page elements, the state objects and, once each is built, one another. */
import type { RefObject } from 'react';
import type { RocketAnchors } from '../anchors';
import type { Geometry } from '../core/geometry';
import type { Physics } from '../core/physics';
import type { Count, Mind, Ship, Vapor, World } from '../core/state';
import type { PadHost } from '../stage/padHost';
import type { Booster, BoosterEls } from './booster';
import type { Countdown } from './countdown';
import type { Draw } from './draw';
import type { Flight } from './flight';
import type { Page } from './page';
import type { Particles } from './particles';
import type { SeaControl } from './sea';
import type { VaporFx } from './vapor';

export type Dbg = { __rocketTimeScale?: number; __rocket?: () => unknown; __shipWear?: (n: number) => void; __rocketTraceOn?: boolean; __rocketTrace?: number[][] };

/**
 * What a host is told of and may ask for (experimental: the names may still change). The moments, in the order a flight has them; a flight has only
 * some of them. They are sent to `<Rocket onEvent>` and as the window event `rocket:event` (the same object is its `detail`).
 */
export const ROCKET_EVENTS = ['countdown', 'liftoff', 'staging', 'booster-caught', 'booster-on-barge', 'orbit', 'satellites', 'polar-turn', 'ship-lost', 'heading-home', 'go-around', 'landed', 'stack-ready'] as const;
export type RocketEventName = (typeof ROCKET_EVENTS)[number];
/** Where the flight is, as `html[data-rocket-phase]` has it. */
export type RocketPhase = 'pad' | 'climb' | 'orbit' | 'home';
export type RocketEvent = {
  name: RocketEventName;
  /** Which flight of this visit, counted from 1 at each liftoff (0: before the first). A `countdown` carries the number of the flight it starts. */
  flight: number;
  /** The phase from this moment on. */
  phase: RocketPhase;
  /** Ms on the rocket's own clock, which starts when it mounts: read at the moment itself, on the pad as in flight. */
  t: number;
  /**
   * `heading-home`: 'idle', 'pointer' (it went for the button), 'host' (`home()`) or 'window' (too narrow to fly in now).
   * `landed`: 'caught', or 'snapped' (brought home at once: the panel opened, the tab was hidden).
   */
  detail?: string;
};
/** What `cue` can ask for: the satellites, the two rocks thrown at them, and the next booster to the barge. */
export type RocketCue = 'satellites' | 'rocks' | 'barge';
/** The ref of `<Rocket>`. Each returns false where it cannot be done now, and true only where what it asks for will come of it (core/asks). */
export type RocketHandle = { launch(): boolean; home(): boolean; cue(name: RocketCue): boolean };

/** A moment as the flight's one teller takes it: a public name (null: none, only the phase changes) and the phase it begins (null: the same). */
export type Moment = { name: RocketEventName | null; phase: RocketPhase | null; detail?: string };
const PHASE_OF: Partial<Record<RocketEventName, RocketPhase>> = { liftoff: 'climb', orbit: 'orbit', 'heading-home': 'home', 'go-around': 'climb', landed: 'pad' };
/** The moment of a public name (made once each: telling makes nothing new but the event itself). */
const moment = (name: RocketEventName, detail?: string): Moment => ({ name, phase: PHASE_OF[name] ?? null, detail });
const NAMED = Object.fromEntries(ROCKET_EVENTS.map((n) => [n, moment(n)])) as Record<RocketEventName, Moment>;
export const momentNamed = (name: RocketEventName) => NAMED[name];
/**
 * The log lines that are public moments. The log is the flight's own record and the motion trace compares it line for line, so its wording stays as it is:
 * the public names are mapped from it here and nowhere else. (The moments with no line of their own are told by name: the booster's two landings, the
 * orbit, the new stack; and the satellites, whose line is written when they are asked for, which can be long before the hatch is open and the first is out.)
 */
const LINES = new Map<string, Moment>([
  ['countdown starts', NAMED.countdown],
  // (the countdown's own "liftoff (hover countdown...)" line comes just before this one, for the same liftoff)
  ['liftoff', NAMED.liftoff],
  ['staging: the booster parts', NAMED.staging],
  ['the turn up over the poles is made', NAMED['polar-turn']],
  ['up over the poles, unannounced', NAMED['polar-turn']],
  ['the ship is hit and comes apart', NAMED['ship-lost']],
  ['relight (scrolled mid-landing)', NAMED['go-around']],
  ['pad (home)', moment('landed', 'caught')],
  // (a lost ship does not land: its flight ends with the pad empty, and the new stack is told when it stands)
  ['pad (lost)', { name: null, phase: 'pad' }],
]);
const HOME = { idle: moment('heading-home', 'idle'), pointer: moment('heading-home', 'pointer'), host: moment('heading-home', 'host'), window: moment('heading-home', 'window') };
const SNAPPED = moment('landed', 'snapped');
/** What a line of the flight's log is to a host: null for most of them. */
export const momentOf = (line: string): Moment | null => {
  const m = LINES.get(line);
  if (m) return m;
  if (line.startsWith('land begins (')) return line.startsWith('idle', 13) ? HOME.idle : line.startsWith('cursor', 13) ? HOME.pointer : line.startsWith('host', 13) ? HOME.host : line.startsWith('ineligible', 13) ? HOME.window : NAMED['heading-home'];
  return line.startsWith('pad (') ? SNAPPED : null;
};

export type Rig = {
  els: {
    layerEl: HTMLDivElement; rocketEl: HTMLDivElement; flameEl: SVGGElement; plasmaEl: SVGGElement; splashEl: HTMLDivElement; clipEl: HTMLDivElement; hullEl: SVGGElement;
    puffEls: Array<HTMLSpanElement | null>;
    /** The flat booster's markup, where the rocket has one (flight/booster). */
    boost: BoosterEls | null;
  };
  docEl: HTMLElement;
  at: RefObject<RocketAnchors>;
  openRef: RefObject<boolean>;
  pillRef: RefObject<boolean>;
  arrivedRef: RefObject<boolean>;
  /** Reduced motion or a touch screen: the icon alone. */
  blocked: () => boolean;
  dbg: Dbg;
  time: { clock: number };
  now: () => number;
  logEv: (t: number, ev: string) => void;
  /** Tell the host of a moment that has no log line of its own (the ones that have are told from the log: `momentOf`). */
  tell: (name: RocketEventName) => void;
  /** What `cue` can ask for, put here by the part that can do it. */
  cues: Partial<Record<RocketCue, () => boolean>>;
  ship: Ship;
  world: World;
  mind: Mind;
  vap: Vapor;
  cnt: Count;
  loop: { last: number; raf: number };
  seq: PadHost;
  /** The barge's sea by the pad's button (flight/sea). */
  sea: SeaControl;
  /** Run the frame loop if it is not running. */
  start: () => void;
  geo: Geometry;
  fx: Particles;
  vapor: VaporFx;
  draw: Draw;
  page: Page;
  phys: Physics;
  count: Countdown;
  booster: Booster;
  flight: Flight;
};
