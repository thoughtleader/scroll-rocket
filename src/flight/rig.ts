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
