'use client';

import { LEAVE_GATHER, planetLeave, planetSize, planetWay } from './core/arc';
import type { Seen } from './core/geometry';
import { useEffect, useRef } from 'react';
import { TargetMoon, TargetPlanet } from './RocketArt';
import type { Space3D, FrameMoon } from './planet3d';
import { DAY_DAWN, DAY_FLOOR, DAY_LIFT, DAY_PALE, DAY_SOFT, dayEase, dayLift, dayLight, dayPale, dayShade, lightDir } from './assets/planet-day';
import { readSky, SKY } from './core/tune';
import { BLAST, DUST_STRIDE, SHARD_STRIDE, cloudAt, createBlast, createFx, dustAlpha, dustLoose, dustOff, eulerXYZ, flashAt, moonGone, moonLife, shardAt, type Blast, type ShardNow } from './moonBlast';
import { createMoonCursor } from './MoonCursor';
import { quietTicker } from './flight/atmos';
import type { RocketAnchors } from './anchors';

/**
 * Where the rocket flies (the stylesheet uses the same query), the native scrollbar is hidden from first paint and this target stands
 * in for its thumb: a ringed planet most of the way past the window's right edge, whose height follows the scroll position. It is out
 * only while the rocket is up: it slides in from past the edge at liftoff and back out when the rocket heads home. It eases after the
 * scroll position (a soft, critically damped follow, never 1:1), and it turns: slowly at rest, faster while the page scrolls. The
 * rocket (Rocket) chases where it is drawn and keeps station just short of it. Drag the part in view and the page scrolls,
 * as a thumb would; the empty column round it does nothing. It is mounted on its own, not behind what the pill opens, so it outlives page changes.
 *
 * Two small moons orbit it: tilted ellipses seen at an angle, close in (inner 50-72 px, outer 80-100 px from the planet's centre, never past about 110 px on the screen). Each is a sibling of the
 * planet in the same stacking context, so it sits behind the planet on the far half of its orbit and in front on the near half (the near half
 * is the lower one, like the ring's), bigger and stronger-toned when near, smaller and paler when far. They follow the planet's spin (the
 * same eased spin, softened so a hard scroll never whips them), and they come out of the planet as it slides in and fold back into it as
 * it leaves. The rocket (Rocket) asks `scrollTarget.moonAt` where they will be and keeps clear.
 *
 * 3D: when --target-3d is on (the default) the planet, ring and moons (and, with its own switch, the rocket: Rocket)
 * are drawn by three.js (planet3d, loaded lazily after first paint) on ONE transparent strip canvas down the window's right edge (so they share a depth
 * buffer: the rocket passes in front of or behind the ring). This file still owns every motion state (follow, slide, spin,
 * drift, moon phases) and feeds it to the renderer each frame; the SVG planet stays underneath as the fallback (no WebGL, chunk failed, context
 * lost, panel switch off) and its grab circle is still the hit area. The moons' 3D positions are projected to the screen here for the rocket.
 */
export const TARGET_MQ = '(min-width: 768px) and (prefers-reduced-motion: no-preference) and (hover: hover)';

/**
 * Shared with Rocket. ScrollTarget writes: whether the target stands in for the scrollbar (on), whether the page can scroll
 * (shown), the height the rocket chases (y, from the planet as drawn) and the line its lane keeps 4 px short of (left, window px), and
 * whether it is being dragged. Rocket writes `flying`: true while it chases (the planet is out), false on the pad and once it heads home.
 */
export const scrollTarget = {
  on: false, shown: false, y: 0, left: 0, dragging: false, flying: false,
  /** The planet is on show and staying, not on its way in or out: its grab circle is live, and so is a press on a satellite (flight/sats). */
  ready: false,
  /**
   * The planet is on show and has not yet gathered in what goes round it for its leaving. What a flight has left there (satellites, rocks, wreckage) stays
   * with it while this holds, drawn in behind it as it goes, and is cleared only after (flight/sats).
   */
  holds: false,
  /** Where each satellite was last drawn (written by sats3d): a press is tested against this, not the plain orbit place. */
  satsSeen: [] as Seen[],
  /** How far the planet has come up on a launch (Rocket, core/arc): 0 out of sight, 1 where it stays. A planet already on show stays as it is. */
  near: 1,
  /** How far up the rocket is, px: the star field sinks past it. */
  climb: 0,
  /** How close by the pad the planet's place is (Rocket, core/arc): 0 well above it, 1 right by it. It then comes in from high up. */
  low: 0,
  /** The rocket flies on a booster (Rocket): the planet comes from far off and goes back there, rather than sliding in and out at the window's edge. */
  arcs: false,
  /**
   * How far below the middle of a planet of radius `r` the ship comes on the lowest of its orbits, px (Rocket writes it: core/orbit orbitDrop; nothing before
   * the rocket is there, and with no orbit there is nothing to keep clear). The planet's track ends where that is clear of the corner button.
   */
  drop: (_r: number): number => 0,
  /** How many obstacle slots `moonAt` answers for (0 while the moons are hidden, hidden by --target-moons, or still folded into the planet): slot i is moon i; slot MOONS.length + i is
   * the cloud of debris from moon i when it has been clicked (radius 0 when there is none, so the rocket's planner skips it). */
  moonN: 0,
  /** The 3D space (null while the flat SVG planet is in charge: no WebGL, the chunk is loading, or --target-3d is off), the camera's distance, and the strip's left edge in window px. */
  gl: null as Space3D | null, camD: 1300, glLeft: 0, zp: 0,
  /** Where moon `i` will be `tau` seconds from now, in window px (x, y), with its radius r: the orbit as it turns now. Written by ScrollTarget. */
  moonAt: (_i: number, _tau: number, out: { x: number; y: number; r: number; z?: number }) => { out.r = 0; },
  /** Blow moon `i` up, as a click on it does (a piece of a satellite has run into it). Written by ScrollTarget. */
  blastMoon: (_i: number) => {},
  /** The planet's settled centre and drawn radius, window px (the slide is not in it): the rocket's depth reads its distance from the lane against this. 0 until the first frame. */
  pos: { cx: 0, cy: 0, r: 0 },
  /** How many times their resting pace the moons go round at: above 1 while a scroll has spun the planet up. What orbits it goes quicker with it (core/orbit). */
  whirl: 1,
  /** The rocket's attached deployables (rocketParts3d): `req` is written by Rocket when it wants to leave (stow now, start nothing new); `busy` is written by planet3d each frame, true while the hatch is open or anything attached is out. Rocket does not begin its landing burn until busy is false. */
  stow: {
    req: false, busy: false,
    /** The bay for the satellites (flight/sats writes it): 0 free, 1 spoken for (the gear does not start), 2 open the hatch. */
    cargo: 0,
    /** Written by planet3d: the hatch is wide open for them, its mouth (window px) and the way out of it (a unit vector). */
    open: false, x: 0, y: 0, dx: 0, dy: -1,
    /** Written by planet3d: how often the probe has pushed off, and the way that pushed the ship (window px, unit); flight/touches answers it with its thrusters. */
    kick: null as null | { n: number; x: number; y: number },
    /** Written by flight/alien: how often the ship has got away from the visitor's beam; the 3D ship glances back (rocketParts3d). */
    escapes: 0,
  },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** The drawing (RocketArt TargetPlanet) in disc radii: the box is 1.6 wide, the ring's outer edge reaches 1.484 from the centre. */
const BOX = 1.6, REACH = 1.56, MARGIN = 8;
/** Room above the planet at the top of the page: the ship goes round it there too. */
const HEADROOM = 66;
/** The planet's size (its --target-size) the moons' numbers below are drawn for; they grow with it. */
const DRAWN = 64;
/** The 3D camera's distance (px): the moons' screen positions are projected with it. A mild perspective with the "3D perspective" switch on, nearly flat with it off. */
const CAM_D_PERSP = 620, CAM_D_FLAT = 1300;
/** The strip canvas's width (px): the planet's column, the rocket's lane and the pad. */
const STRIP_W = 300;
/** How long the planet takes to go back into the distance when the rocket heads home, ms. */
const AWAY_MS = 2900;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** The rocket keeps station level with the planet's lower left limb, a few px off it: the ring's left reach is above the centre and
 * inside the disc below it, so there the rocket is never on the disc or the ring, and it sits as far right as the gutter allows. */
const CHASE_DY = 0.45, GAP = 3;
/** In the hand the follow is this many times stiffer, so a drag stays crisp (lag about 2 x speed / stiffness). */
const DRAG_K = 8;
/** The spin: the features repeat every 200 drawing units (the disc is 100 across); scroll speed (px/s) to spin (% of the width a second), its cap, and how fast it winds up and down (s). */
const PERIOD = 200, SPIN_PER_PX = 0.04, SPIN_MAX = 240, SPIN_UP = 0.25, SPIN_DOWN = 0.9;
/** Glint travel per unit of spin, and its dash period (the stylesheet's .target__glint). */
const GLINT_K = 1.6, GLINT_P = 352;
/** The drift: two slow swells (s, at drift speed 1) that never line up, their mix, and how scrolling widens it (the boost, eased in and out over BOOST_T s). */
const SWELL_A = 7, SWELL_B = 11.3, MIX_A = 0.62, MIX_B = 0.38, BOOST_PX = 2500, BOOST_AMP = 0.7, BOOST_T = 0.8;
/** The colour band's weather: its two layers run at their own multiples of the planet's spin (jet and counter-drift, scaled by the churn slider). */
const ZONE_A = 0.9, ZONE_B = -0.3;
/** The moons. `axis` turns the orbit on the screen, `incl` scales the tuned tilt (the near moon runs nearly in the ring's plane, the far one is tipped more),
 * `size` scales the tuned moon size, `ph` is where on the orbit it starts, `seed` shapes the rock. Orbit radii are tuned (inner, outer). */
const MOONS = [
  { seed: 3, axis: 14, incl: 0.6, size: 1, ph: 0.7 },
  { seed: 11, axis: -28, incl: 1.4, size: 0.78, ph: 3.9 },
];
/** The farthest a moon may go from the planet's centre, and the room the column keeps for it (px). */
const ORBIT_MAX = 110, MOON_ROOM = 14;
/** A moon never shows farther than this from the planet's centre on the screen (px, after perspective and tilt): past CAP0 the distance is eased in toward CAP1. */
const CAP0 = 92, CAP1 = 110;
/** The orbit radii a host may set (px): the inner moon sits 1.6-2.2 planet radii out, the outer 2.5-3.2. */
const IN_MIN = 50, IN_MAX = 72, OUT_MIN = 80, OUT_MAX = 100;
/** Orbit speed: rad/s per unit of resting spin, plus how much hard scrolling adds (soft-capped, so it is at most ~3.4x the resting pace), over a `tanh` of the spin above rest. */
const ORBIT_PER_SPIN = 0.1, ORBIT_BOOST = 0.72, ORBIT_KNEE = 40;
/** Nearer moons are bigger by up to this share, and far ones paler: opacity from FAR_OP (far) to 1 (near). */
const NEAR_SCALE = 0.33, FAR_OP = 0.62;

/**
 * The section marks: one short dash at the window's right edge for each heading of the page, at the height the planet has when that heading is at
 * the top of the window, so the planet's lane reads as a ruler of the page: the planet passes a dash as its heading passes the top. Held in the hand
 * (a drag), the planet also gets a small label beside it with the name of the section the reader would land in. Plain DOM, written when the page is
 * measured again (never in the frame) and when the reader crosses into another section (the scroll event).
 */
/** The headings a page is marked by, unless the host passes its own selector. */
export const MARKS_SEL = 'h2, [data-rocket-mark]';
/** The most dashes drawn (a longer page keeps every so-many-th heading), the most headings read for the label's names, and the least room between two dashes (px). */
export const MARKS_MAX = 24, MARKS_READ = 240, MARK_GAP = 4;
/** How far a heading may still be below the window's top and count as reached (px: scroll positions are not whole numbers on every screen). */
const MARK_SLACK = 2;
/** The room between the label and the moons' reach, and the room it keeps from the window's left edge (px). */
const LABEL_GAP = 10, LABEL_EDGE = 12;
/**
 * What the planet's height is taken from: its resting radius, the line its track ends above, the lowest its middle may stand for the ship's orbits to stay
 * clear of the corner button (`rest`: Infinity where nothing asks for that), and the approach (off, or from `far` to `near` along `curve`, never past `cap`).
 */
export type MarkTrack = { r: number; bottom: number; rest: number; appr: boolean; far: number; near: number; curve: number; cap: number };
/** How near the planet has come at scroll progress `p` (1 = its resting size): the frame's own rule, settled. */
export const markAppr = (p: number, t: MarkTrack) => (t.appr ? Math.min(t.far + (t.near - t.far) * ((1 - t.curve) * p + t.curve * p ** 2.4), t.cap) : 1);
/** The height (window px) the planet's centre settles at with the page at scroll progress `p`: the same progress-to-height rule the frame and the drag use. */
export function markY(p: number, t: MarkTrack) {
  const a = markAppr(p, t), top = HEADROOM + t.r * a, end = Math.max(top, Math.min(t.bottom - t.r * a, t.rest));
  return top + p * (end - top);
}
/** Which of `n` things stand when only `max` are kept: spread evenly through them, the first always. */
export function thinMarks(n: number, max: number) {
  const out: number[] = [];
  if (n <= max) { for (let i = 0; i < n; i++) out.push(i); return out; }
  for (let k = 0; k < max; k++) out.push(Math.floor((k * n) / max));
  return out;
}
/** A dash: the heading it is named for and goes to (`i`), the first heading it stands for (`from`: every heading from there to the next dash's is under it), its scroll progress and its height. */
export type MarkDash = { i: number; from: number; p: number; y: number };
/**
 * The dashes for headings at `offsets` (px from the top of the page, in order) on a page that scrolls `scrollMax` px: at most `max` of them, each at the
 * height of the scroll progress that brings its heading to the top (a heading the page's end comes before stays at the end). Two that would come closer
 * than `gap` px are one dash: the earlier heading's, but at the page's end the last one's (the end of the page is its last section).
 */
export function markHeights(offsets: readonly number[], scrollMax: number, t: MarkTrack, max = MARKS_MAX, gap = MARK_GAP) {
  const out: MarkDash[] = [];
  for (const i of thinMarks(offsets.length, max)) {
    const p = clamp(offsets[i] / Math.max(1, scrollMax), 0, 1), y = markY(p, t), prev = out[out.length - 1];
    if (prev && y - prev.y < gap) { if (p >= 1) { prev.i = i; prev.p = p; prev.y = y; } continue; }
    out.push({ i, from: i, p, y });
  }
  return out;
}
/**
 * How far below the window's top a heading already counts as reached, px: `share` of the window's height (a reader who lets go with a heading in the top
 * of the window has landed in its section, not in the tail of the one before), but never so far that the planet's disc has not yet come to that heading's dash.
 */
export function markLead(share: number, vh: number, scrollMax: number, t: MarkTrack) {
  return Math.max(0, Math.min(share * vh, (t.r * scrollMax) / Math.max(1, markY(1, t) - markY(0, t))));
}
/** The heading the reader is in with the page scrolled to `top`: the last one within `lead` px of the window's top or above it (or that the page's end has come to), -1 above the first. */
export function markNow(offsets: readonly number[], top: number, scrollMax: number, lead = 0) {
  let lo = 0, hi = offsets.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (Math.min(offsets[mid] - lead, scrollMax) <= top + MARK_SLACK) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}

export function ScrollTarget({ pathname, anchors, resnapEvent, ignore, marks = MARKS_SEL }: {
  /** The current route: the target is re-measured when the page changes. */
  pathname: string;
  /** The pill the planet stays clear of. */
  anchors: Pick<RocketAnchors, 'pill'>;
  /** A window event the host sends when the tuned custom properties have changed, to have them read again. */
  resnapEvent?: string;
  /** The host's own overlays (a selector) that the star field clears no space round. */
  ignore?: string;
  /** The headings the planet's lane is marked by (a selector; '' for none). Read once. */
  marks?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const glHostRef = useRef<HTMLDivElement>(null);
  const update = useRef<(() => void) | null>(null);
  const host = useRef({ pill: anchors.pill, resnapEvent, ignore });
  const marksRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const marksSel = useRef(marks);

  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger: the target is re-measured when the page changes
  useEffect(() => { update.current?.(); }, [pathname]);

  // Starts after the first frame the page has painted, at idle: the mount reads (matchMedia, scrollY, the root's tuned
  // custom properties, the pill's box) each forced a recalc of the whole document inside the hydration task,
  // and the planet is out of sight until the visitor scrolls, so nothing is lost by waiting. The rAF puts the idle request after that
  // frame's style and layout, so the reads find the tree clean; the timeout keeps a busy page from holding it back for good. Until it
  // runs `update` is null (the pathname effect above ignores it) and the rocket sees `scrollTarget.on` false, as on a page without a planet.
  // biome-ignore lint/correctness/useExhaustiveDependencies: start reads only refs and module state; it runs once per mount
  useEffect(() => {
    let stop: (() => void) | undefined, cancelled = false, raf = 0, idle = 0;
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    const run = () => { if (!cancelled) stop = start(); };
    raf = requestAnimationFrame(() => { idle = ric ? ric(run, { timeout: 1500 }) : window.setTimeout(run, 200); });
    return () => { cancelled = true; cancelAnimationFrame(raf); if (ric && cic) cic(idle); else clearTimeout(idle); stop?.(); };
  }, []);

  /** The planet's whole setup; returns its cleanup. */
  const start = (): (() => void) | undefined => {
    const node = el.current, art = body.current, glHost = glHostRef.current;
    const hit = node?.querySelector<SVGElement>('.target__hit');
    const spinEl = node?.querySelector<SVGGElement>('.target__spin');
    const glint = node?.querySelector<SVGPathElement>('.target__glint');
    const zoneA = node?.querySelector<SVGGElement>('.target__zone-a');
    const zoneB = node?.querySelector<SVGGElement>('.target__zone-b');
    const moonEls = node ? Array.from(node.querySelectorAll<HTMLDivElement>('.scroll-target__moon')) : [];
    if (!node || !art || !glHost || !hit || !spinEl || !glint || !zoneA || !zoneB) return;
    const docEl = document.documentElement;
    const mq = matchMedia(TARGET_MQ);
    let raf = 0, last = 0, grabDy = 0;
    // Motion state: the drawn centre and its speed; the slide (0 out, 1 in) and where it started; the spin.
    let nearK = 1;
    /** Going back into the distance: since when, and from how near. */
    let awayT0 = 0, awayFrom = 1, leaving = false;
    let cy = -1, vy = 0, slide = 0, slideFrom = 0, slideT0 = 0, slideTo = 0, spinPos = 0, spinV = -1, scrollV = 0, scrolled = 0, lastY = scrollY, driftPh = 0, boost = 0;
    // The colour band's two layers, the moons' orbit phases and how far they are folded out of the planet (0 in, 1 out), and the planet's centre in window px.
    let zoneAPos = 0, zoneBPos = 0, moonK = 0, moonOn = 0, omega = 0, pcx = 0, pcy = 0, spinExcess = 0;
    // The three.js planet: loaded lazily, switched on only while the planet is hidden (or by --target-3d), never mid-show.
    let dead = false, gl: Space3D | null = null, glLoading = false, glFailed = false, glOn = false, glCfgSeen = 1, glPalKey = '', glT = 0, planetDrawn = false;
    // The camera as set for this frame: its distance, the planet's depth (zp) and world radius (Rw). With perspective on the swell is a dolly: the planet comes nearer.
    let camDNow = CAM_D_FLAT, zpNow = 0, RwNow = 32;
    const glMoons: FrameMoon[] = [{ x: 0, y: 0, z: 0, r: 0 }, { x: 0, y: 0, z: 0, r: 0 }];
    const th = MOONS.map((m) => m.ph), far = MOONS.map(() => -1);
    // Clicked moons. A click breaks the moon: moonBlast has the closed-form debris, the dust and the re-form; this file owns the clock (glT, so the debug time
    // scale holds a blast still), the hit test (the moons' projected centres, the same ones the rocket plans round) and the bullseye cursor (MoonCursor).
    let p3d: typeof import('./planet3d') | null = null;
    const blasts: (Blast | null)[] = MOONS.map(() => null);
    const fx = createFx(MOONS.length);
    const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
    const reducedNow = () => reduceMq.matches || !!(window as unknown as { __moonReduced?: boolean }).__moonReduced;
    const cursor = createMoonCursor(reducedNow);
    const cur = { x: 0, y: 0, ok: false, blocked: false };
    const scr = MOONS.map(() => ({ x: 0, y: 0, r: 0, wz: 0, ok: false }));
    let aim = -1, lock = 0, swallowUntil = 0;
    // Tuned values (CSS custom properties) and the geometry, refreshed on resize, page change and the events that change them (the pill, the host's resnap event), not every frame.
    const cfg = { size: 92, show: 0.4, follow: 9, spin: 3, gain: 1, inMs: 700, outMs: 450, drift: 3, driftSpeed: 1, scale: 0.03, moons: 1, moonSize: 9, orbitIn: 60, orbitOut: 92, tilt: 26, orbitK: 1, churn: 1, blastN: 16, blastForce: 1, reform: 12, gl: 1, light: 35, ringTilt: 15, ringContrast: 1, toon: 3, persp: 1, tiltOn: 1, termOn: 1, shadowOn: 1, limbOn: 1, glintOn: 1, appr: 1, apprNear: 1.7, apprFar: 1, apprCurve: 0.5, clear: 6 };
    let geo = { r: 32, cx: 0, cw: 0, col: 0, slideD: 0, top: 0, end: 0, top0: 0, end0: 0, bottom: 0, ey: 60, floor: Infinity, rMost: 32 };
    // Where the track ends for the ship's orbits to stay out of the corner button (`restsAt`), and what that was worked out for: the layout, and the rocket's own measure.
    let keep = Infinity, keepFor: typeof geo | null = null, keepBy: ((r: number) => number) | null = null;
    /** The lowest the planet's middle may stand on a flight with a booster (the only kind that goes into orbit): worked out again only when the layout or the rocket has changed. */
    const restsAt = () => {
      if (!scrollTarget.arcs) return Infinity;
      if (keepFor !== geo || keepBy !== scrollTarget.drop) { keepFor = geo; keepBy = scrollTarget.drop; const drop = keepBy(geo.rMost); keep = drop > 0 ? geo.floor - drop : Infinity; }
      return keep;
    };
    // Approach on scroll: the planet's nearness S (1 = its resting size) follows the scroll progress pS through the same follow spring as its height; the bottom of the page is its closest point.
    let pS = -1, pV = 0, appr = 1, apprMax = 1;
    // The day: the planet's light follows the reader down the page (assets/planet-day). Its values (the angle, the ring's shadow, the morning's paleness) ease
    // straight to those of the place the reader is now at, so a jump is a small turn of the light, never a pop and never a sweep through the whole day.
    // `dayPin`, `dayFloor`, `dayDawn`, `dayLiftK` and `daySoftK` are the dev hook's (window.__day): a held progress, and the limits that keep the planet light beside the text.
    const sky = { ...SKY };
    // The planet's line work (planet3d): the ink line round its edge and how solid the near ring is over the disc, each 0 to 1 (0: as it was drawn without).
    const lineWork = { line: 0.6, ringSolid: 0.7 };
    let dayPin: number | null = null, dayFloor = DAY_FLOOR, dayDawn = DAY_DAWN, dayLiftK = DAY_LIFT, daySoftK = DAY_SOFT, dayDeg = 35, dayRing = 1, dayMorn = 0;
    const readCfg = () => {
      const cs = getComputedStyle(docEl);
      const num = (n: string, d: number) => { const v = parseFloat(cs.getPropertyValue(n)); return Number.isFinite(v) ? v : d; };
      cfg.size = num('--target-size', 92);
      cfg.show = clamp(num('--target-show', 40), 5, 100) / 100;
      cfg.follow = Math.max(0.5, num('--target-follow', 9));
      cfg.spin = Math.max(0, num('--target-spin', 3));
      cfg.gain = Math.max(0, num('--target-spin-gain', 1));
      cfg.inMs = Math.max(1, num('--target-in', 700));
      cfg.outMs = Math.max(1, num('--target-out', 450));
      cfg.drift = Math.max(0, num('--target-drift', 3));
      cfg.driftSpeed = Math.max(0, num('--target-drift-speed', 1));
      cfg.scale = clamp(num('--target-scale', 3), 0, 20) / 100;
      cfg.moons = num('--target-moons', 1) >= 0.5 ? 1 : 0;
      cfg.moonSize = clamp(num('--target-moon-size', 9), 3, 20);
      cfg.orbitIn = clamp(num('--target-orbit-in', 60), IN_MIN, IN_MAX);
      cfg.orbitOut = clamp(num('--target-orbit-out', 92), OUT_MIN, OUT_MAX);
      cfg.tilt = clamp(num('--target-moon-tilt', 26), 0, 55);
      cfg.orbitK = Math.max(0, num('--target-orbit-speed', 1));
      cfg.churn = Math.max(0, num('--target-churn', 1));
      cfg.blastN = clamp(Math.round(num('--moon-blast-count', 16)), 12, BLAST.maxShards);
      if (gl) warmShards();
      cfg.blastForce = clamp(num('--moon-blast-force', 1), 0.2, 3);
      cfg.reform = clamp(num('--moon-reform', 12), 3, 60);
      cfg.gl = num('--target-3d', 1) >= 0.5 ? 1 : 0;
      cfg.light = clamp(num('--target-light', 35), 0, 90);
      readSky(num, sky);
      cfg.ringTilt = clamp(num('--target-ring-tilt', 15), 3, 45);
      cfg.ringContrast = clamp(num('--target-ring-contrast', 1), 0, 1.5);
      cfg.toon = clamp(Math.round(num('--target-toon', 3)), 2, 8);
      const sw = (n: string) => (num(n, 1) >= 0.5 ? 1 : 0);
      cfg.persp = sw('--target-3d-persp'); cfg.tiltOn = sw('--target-3d-tilt'); cfg.termOn = sw('--target-3d-term');
      cfg.shadowOn = sw('--target-3d-shadow'); cfg.limbOn = sw('--target-3d-limb'); cfg.glintOn = sw('--target-3d-glint');
      cfg.clear = clamp(num('--target-orbit-clear', 6), 0, 80);
      lineWork.line = clamp(num('--target-3d-line', 0.6), 0, 1); lineWork.ringSolid = clamp(num('--target-ring-solid', 0.7), 0, 1);
      cfg.appr = sw('--target-approach'); cfg.apprNear = clamp(num('--target-approach-near', 1.7), 1, 2.5); cfg.apprFar = clamp(num('--target-approach-far', 1), 0.6, 1.5); cfg.apprCurve = clamp(num('--target-approach-curve', 0.5), 0, 1);
    };
    // The planet's centre sits (100 - show)% of its diameter past the window's edge. Its track runs a margin plus a radius in from the
    // top and bottom, or ends just above the pill when it sits under the column, so the part in view never clips at either end.
    const layout = () => {
      readCfg();
      const r = cfg.size / 2, vh = innerHeight, cw = docEl.clientWidth;
      const cx = cw - cfg.size * cfg.show + r;
      // The most it can grow (approach on scroll): never wider than 15% of the window.
      apprMax = cfg.appr ? Math.max(1, Math.min(Math.max(cfg.apprNear, cfg.apprFar), (0.15 * cw) / cfg.size)) : 1;
      const left = cx - REACH * r * apprMax;
      let bottom = vh - MARGIN, floor = Infinity;
      const pill = document.querySelector(host.current.pill);
      if (pill) {
        const p = pill.getBoundingClientRect();
        // The rocket and its tower stand on the pill's top edge (--rocket-stand-room, set by the stylesheet: the room above the pill they take) and are kept clear too.
        const room = parseFloat(getComputedStyle(pill).getPropertyValue('--rocket-stand-room')) || 0;
        if (p.width > 0 && p.right > left - 8) {
          bottom = Math.min(bottom, p.top - 8 - room);
          // The ship's orbits come lower than the planet does (the one up over the poles nearly a radius lower): the track also ends where the lowest of them, on
          // the planet at its biggest (its closest approach, swollen, spun up by a scroll), stays --target-orbit-clear px above the pill's top edge (`restsAt`).
          floor = p.top - cfg.clear;
        }
      }
      // The column is only as wide as the drawing's reach (with room for the drift and the swell) and clips it at the window's edge.
      const sway = (1 + BOOST_AMP) * (cfg.drift + REACH * r * apprMax * cfg.scale) + 8;
      // The planet slides by its own reach; with the moons on the column is wider, so their orbits are not clipped at its edge (off, it is the planet's own width, as before).
      const slideD = Math.ceil(cw - left + sway) + 2;
      const moonsOut = cfg.moons || moonOn > 0.001;
      // The 3D canvas covers only the column, and as tall as the planet's reach (ring, or the moons' orbits when they are out).
      geo = { r, cx, cw, col: moonsOut ? Math.max(slideD, Math.ceil(ORBIT_MAX * (cfg.size / DRAWN) * apprMax + MOON_ROOM + sway - (cx - cw))) : slideD, slideD, top: HEADROOM + r * appr, end: Math.max(HEADROOM + r * appr, bottom - r * appr), top0: HEADROOM + r, end0: Math.max(HEADROOM + r, bottom - r), bottom, ey: 0, floor, rMost: r * apprMax * (1 + (1 + BOOST_AMP) * cfg.scale) };
      geo.end = Math.max(geo.top, Math.min(geo.end, restsAt()));
      // The 3D strip: a fixed canvas down the window's right edge, full height (planet column, rocket lane, pad).
      const stripW = Math.min(cw, STRIP_W);
      glHost.style.width = `${stripW}px`;
      scrollTarget.glLeft = cw - stripW;
      node.style.width = `${geo.col}px`;
      art.style.width = art.style.height = `${BOX * cfg.size}px`;
      art.style.left = `${(cx - BOX * r - (cw - geo.col)).toFixed(2)}px`;
      scrollTarget.left = cx - r - GAP + 4;
      if (gl) gl.resize(stripW, vh, cw - stripW);
      if (cfg.gl && !gl && !glLoading && !glFailed && mq.matches) loadGL();
      if (gl && cfg.gl) refreshPalette();
      layMarks();
    };
    // Where the scroll position puts the centre.
    const goal = () => {
      const sh = docEl.scrollHeight, vh = innerHeight;
      const p = clamp(scrollY / Math.max(1, sh - vh), 0, 1);
      return geo.top + p * Math.max(0, geo.end - geo.top);
    };
    const easeOut = (k: number) => 1 - (1 - k) ** 3;
    const easeIn = (k: number) => k * k * k;
    const easeIO = (k: number) => k * k * (3 - 2 * k);
    // A moon on its orbit at phase `p`: a tilted circle (radius R, inclination incl, turned on the screen by axis), window px. z runs -1 (far) to 1 (near).
    // In 3D mode the depth is R sin(p) cos(incl) and the screen position is the camera's perspective of it (camDNow, with the planet's own depth zpNow), so the
    // rocket's avoidance sees the moons where the renderer draws them. wx/wy/wz/wr are the planet-relative world values the renderer gets (y down).
    // However the orbit tips, a moon is never drawn farther than CAP1 from the planet's centre on the screen (eased in from CAP0), and a wider orbit gets a slightly bigger moon.
    const moonPlace = (i: number, p: number, out: { x: number; y: number; r: number; z: number; wx: number; wy: number; wz: number; wr: number }) => {
      const m = MOONS[i], big = cfg.size / DRAWN, R0 = i === 0 ? cfg.orbitIn : cfg.orbitOut, R = R0 * big, incl = (clamp(cfg.tilt * m.incl, 0, 80) * Math.PI) / 180, ax = (m.axis * Math.PI) / 180;
      const u = R * Math.cos(p), w = R * Math.sin(p) * Math.sin(incl), ca = Math.cos(ax), sa = Math.sin(ax);
      const grow = (0.9 + 0.3 * clamp((R0 - IN_MIN) / (OUT_MAX - IN_MIN), 0, 1)) * big ** 0.6;
      out.z = Math.sin(p);
      out.wx = (u * ca - w * sa) * moonK;
      out.wy = (u * sa + w * ca) * moonK;
      out.wz = R * Math.sin(p) * Math.cos(incl) * moonK;
      const f = glOn ? camDNow / (camDNow - zpNow - out.wz) : 1;
      const d = Math.hypot(out.wx, out.wy) * f;
      const c0 = CAP0 * big * appr, c1 = CAP1 * big * appr; // the cap grows with the planet's nearness: its orbit is in proportion to its size
      if (d > c0) { const k = (c0 + (c1 - c0) * Math.tanh((d - c0) / (c1 - c0))) / d; out.wx *= k; out.wy *= k; }
      out.x = pcx + out.wx * f; out.y = pcy + out.wy * f;
      if (glOn) {
        out.wr = m.size * cfg.moonSize * 0.5 * grow;
        out.r = out.wr * f;
      } else {
        out.r = (m.size * cfg.moonSize * 0.5 * grow) * (1 + NEAR_SCALE * out.z);
        out.wr = out.r;
      }
    };
    const mp = { x: 0, y: 0, r: 0, z: 0, wx: 0, wy: 0, wz: 0, wr: 0 };
    // The break-up's shard pool, built at idle (once per fragment count) so the first click on a moon does not hitch.
    let warmN = 0;
    const warmShards = () => {
      if (!gl || dead || warmN === cfg.blastN) return;
      const n = cfg.blastN; warmN = n;
      const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: object) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
      idle(() => { if (!dead && gl && !scrollTarget.dragging) gl.prewarm(n); }, { timeout: 3000 });
    };
    // The three.js planet, loaded after first paint. Anything that goes wrong leaves the SVG planet in charge.
    const loadGL = () => {
      if (glLoading || gl || glFailed) return;
      glLoading = true;
      requestAnimationFrame(() => setTimeout(() => {
        import('./planet3d').then((m) => {
          if (dead) return; // the effect was cleaned up while the chunk loaded (Strict Mode, Fast Refresh, unmount)
          p3d = m;
          const p = m.createSpace3D(glHost, () => { glFailed = true; glOn = false; gl = null; scrollTarget.gl = null; node.dataset.gl = '0'; glHost.dataset.gl = '0'; });
          if (!p) { glFailed = true; return; }
          gl = p;
          p.setPalette(m.resolvePalette());
          warmShards();
          layout();
          schedule();
        }).catch(() => { glFailed = true; });
      }, 0));
    };
    // The palette follows the CSS tokens (accent, dark mode, the --target-band-* properties): re-resolved when their inputs change.
    const refreshPalette = () => {
      if (!gl) return;
      const cs = getComputedStyle(docEl);
      const key = ['--paper', '--ink', '--muted', '--accent', '--target-band-mix', '--target-band-light'].map((n) => cs.getPropertyValue(n)).join('|');
      if (key === glPalKey) return;
      glPalKey = key;
      import('./planet3d').then((m) => gl?.setPalette(m.resolvePalette())).catch(() => {});
    };
    // Orbit speed from the planet's spin: resting pace from the tuned resting spin, more while the spin is raised (soft-capped); inner moons run faster.
    const kepler = (i: number) => Math.pow(80 / (i === 0 ? cfg.orbitIn : cfg.orbitOut), 0.75);
    const mo2 = { x: 0, y: 0, r: 0, z: 0, wx: 0, wy: 0, wz: 0, wr: 0 };
    const cloud = { x: 0, y: 0, z: 0, r: 0 };
    scrollTarget.moonAt = (i, tau, out) => {
      if (scrollTarget.moonN === 0) { out.r = 0; return; }
      if (i >= MOONS.length) {
        // the debris of a clicked moon, as one obstacle (it thins out, and then there is nothing to avoid)
        const b = blasts[i - MOONS.length];
        if (!b || !cloudAt(b, glT - b.t0 + tau, cloud)) { out.r = 0; return; }
        const f = camDNow / (camDNow - zpNow - cloud.z);
        out.x = pcx + cloud.x * f; out.y = pcy - cloud.y * f; out.r = cloud.r * f; out.z = zpNow + cloud.z;
        return;
      }
      const m = MOONS[i];
      if (!m || (blasts[i] && moonGone(blasts[i]!, glT - blasts[i]!.t0 + tau))) { out.r = 0; return; } // a broken moon is nothing to avoid until it is back
      moonPlace(i, th[i] + omega * kepler(i) * tau, mp);
      out.x = mp.x; out.y = mp.y; out.r = mp.r;
      out.z = glOn ? zpNow + mp.wz : 0; // world z (the planet's own depth is zpNow), the same axis as the 3D rocket's
    };

    // ---- clicked moons ----
    const lifeO = { s: 1, a: 1 }, flO = { k: 0, a: 0 }, shO: ShardNow = { x: 0, y: 0, z: 0, q: [0, 0, 0, 1], s: 0, a: 0 };
    /** Rewrite the renderer's fx for this frame (the moons' scale and opacity, the flash, the shards, the dust); true while anything is broken. */
    const stepFx = (): boolean => {
      let any = false;
      fx.shardN = 0; fx.dustN = 0;
      for (let i = 0; i < MOONS.length; i++) {
        fx.flash[i * 5 + 4] = 0; fx.moonS[i] = 1; fx.moonA[i] = 1;
        const b = blasts[i];
        if (!b) continue;
        const age = glT - b.t0;
        // (with its moons gathered in the planet has nothing round it: by then the pieces have gone in with them, down to nothing, `keep` in moonBlast)
        if (moonK < 0.002 || moonLife(b, age, lifeO)) { blasts[i] = null; continue; }
        any = true;
        fx.moonS[i] = lifeO.s; fx.moonA[i] = lifeO.a; fx.counts[i] = b.n;
        if (flashAt(b, age, flO, moonK)) { const o = i * 5; fx.flash[o] = b.ox; fx.flash[o + 1] = b.oy; fx.flash[o + 2] = b.oz; fx.flash[o + 3] = b.r * flO.k; fx.flash[o + 4] = flO.a; }
        for (const sh of b.shards) {
          if (!shardAt(sh, age, shO, moonK)) continue;
          const o = fx.shardN++ * SHARD_STRIDE;
          fx.shards[o] = i; fx.shards[o + 1] = sh.k; fx.shards[o + 2] = shO.x; fx.shards[o + 3] = shO.y; fx.shards[o + 4] = shO.z;
          fx.shards[o + 5] = shO.q[0]; fx.shards[o + 6] = shO.q[1]; fx.shards[o + 7] = shO.q[2]; fx.shards[o + 8] = shO.q[3]; fx.shards[o + 9] = shO.s; fx.shards[o + 10] = shO.a;
        }
        const da = dustAlpha(b, age, moonK);
        if (da > 0.003) {
          const loose = dustLoose(b, age);
          for (const g of b.dust) {
            moonPlace(i, th[i] + dustOff(b, g, age), mo2); // the dust rides the orbit as it is drawn now: the same cap, tilt and approach as the moon
            const o = fx.dustN++ * DUST_STRIDE;
            fx.dust[o] = mo2.wx + g.jx * loose; fx.dust[o + 1] = -mo2.wy + g.jy * loose; fx.dust[o + 2] = mo2.wz + g.jz * loose; fx.dust[o + 3] = da;
          }
        }
      }
      return any;
    };
    /** The moon under (x, y), if it can be broken: a generous disc (14 px at least) round its projected centre, never one hidden behind the planet's disc, never while a drag is on. */
    const pick = (x: number, y: number, slop: number) => {
      if (!glOn || moonK < 0.9 || scrollTarget.dragging || node.dataset.grab !== '1') return -1;
      let best = -1, bd = 1e9;
      for (let i = 0; i < MOONS.length; i++) {
        const s = scr[i];
        if (!s.ok || blasts[i]) continue;
        if (s.wz < 0 && Math.hypot(s.x - pcx, s.y - pcy) < scrollTarget.pos.r) continue;
        const d = Math.hypot(x - s.x, y - s.y);
        if (d <= Math.max(14, s.r + 8) + slop && d < bd) { best = i; bd = d; }
      }
      return best;
    };
    const evalAim = (dt: number) => {
      const i = cur.ok && !cur.blocked ? pick(cur.x, cur.y, aim >= 0 ? 6 : 0) : -1;
      if (i !== aim) { aim = i; lock = 0; if (i < 0) cursor.hide(); }
      if (aim >= 0) {
        lock += (1 - lock) * (1 - Math.exp(-dt / 0.08));
        cursor.show(cur.x, cur.y, scr[aim].x, scr[aim].y, lock);
      }
    };
    const explode = (i: number) => {
      if (blasts[i] || !p3d || !glOn) return;
      moonPlace(i, th[i], mp);
      const x = mp.wx, y = -mp.wy, z = mp.wz, r = mp.wr;
      const dtv = 0.05;
      moonPlace(i, th[i] + omega * kepler(i) * dtv, mo2);   // its orbital velocity, world px/s
      const plan = p3d.shardPlan(MOONS[i].seed, cfg.blastN);
      blasts[i] = createBlast({
        moon: i, t0: glT, n: cfg.blastN, force: cfg.blastForce, reformS: cfg.reform, reduced: reducedNow(), seed: (Math.floor(glT * 1000) + i * 7919 + 17) | 0,
        x, y, z, vx: (mo2.wx - mp.wx) / dtv, vy: -(mo2.wy - mp.wy) / dtv, vz: (mo2.wz - mp.wz) / dtv, r,
        q: eulerXYZ(glT * (0.35 + 0.2 * i), glT * (0.5 - 0.15 * i), 0.4 * i), cents: plan.cents,
      });
      aim = -1; lock = 0; cursor.hide();
      schedule();
    };
    scrollTarget.blastMoon = explode;
    // Debug hook for captures and checks: `next dev` only (NODE_ENV is production in every `next build`, previews included).
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __moon?: unknown }).__moon = {
      moons: () => scr.map((s) => ({ x: s.x, y: s.y, r: s.r, wz: s.wz, ok: s.ok })), explode, reset: () => { for (let i = 0; i < blasts.length; i++) blasts[i] = null; }, pick: (x: number, y: number) => pick(x, y, 0), aim: () => aim,
      blasts: () => blasts.map((b) => (b ? { age: glT - b.t0, shards: b.shards.length, reduced: b.reduced } : null)), fx, cursor: cursor.overlay,
      /** What the rocket's avoidance sees in slot i (moons first, then each moon's debris cloud) `tau` s ahead. */
      at: (i: number, tau: number) => { const o: { x: number; y: number; r: number; z?: number } = { x: 0, y: 0, r: 0 }; scrollTarget.moonAt(i, tau, o); return { ...o, n: scrollTarget.moonN }; },
    };

    // Dev hook for the day and the moons' shadows: hold the reading progress the light is taken from (null lets it go), try another floor or night lift, read what
    // is in force, and put moon i where its shadow is `lead` radians short of a point of the part of the disc in view.
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __day?: unknown }).__day = {
      pin: (p: number | null) => { dayPin = p; }, floor: (deg = DAY_FLOOR) => { dayFloor = deg; }, dawn: (deg = DAY_DAWN) => { dayDawn = deg; }, lift: (k = DAY_LIFT) => { dayLiftK = k; }, soft: (k = DAY_SOFT) => { daySoftK = k; },
      now: () => ({ pin: dayPin, light: dayDeg, shade: dayRing, pale: DAY_PALE * dayMorn, soft: daySoftK * dayMorn, lift: dayLiftK * dayLift(dayDeg, sky.day, dayFloor), strength: sky.day, moonShadow: sky.moonShadow }),
      shade: (i: number, lead = 0) => {
        const L = lightDir(dayDeg, { x: 0, y: 0, z: 0 }), o = { ...mp };
        let best = 0, miss = Infinity, bx = 0, by = 0;
        for (let k = 0; k < 720; k++) {
          const ph = (k / 720) * 2 * Math.PI;
          moonPlace(i, ph, o);
          // points of the part of the disc in view (its left side), planet radii
          for (const x of [-0.85, -0.65, -0.45]) for (const y of [-0.5, -0.25, 0, 0.25, 0.5]) {
            const z = Math.sqrt(1 - x * x - y * y), vx = o.wx / RwNow - x, vy = -o.wy / RwNow - y, vz = o.wz / RwNow - z, a = vx * L.x + vy * L.y + vz * L.z;
            const d = a > 0 ? Math.hypot(vx - a * L.x, vy - a * L.y, vz - a * L.z) : Infinity;
            if (d < miss) { miss = d; best = ph; bx = x; by = y; }
          }
        }
        th[i] = best - lead;
        return { phase: best, miss, x: bx, y: by };
      },
      phase: (i: number) => th[i],
    };

    // ---- section marks ----
    // Measured and written with the layout (resize, page change, the body's size, the pill, the host's event): the headings' places are read first, then the
    // dashes are written, and only where one has moved. The scroll event keeps the current one and, in the hand, the label; the frame does neither.
    const marksEl = marksRef.current, labelEl = labelRef.current;
    const mk = {
      /** 0 none, 1 dashes, 2 dashes and the label in the hand; the dash's length, px; how far below the window's top a heading counts as reached, px. */
      mode: 0, len: 10, lead: 0,
      /** The headings read, where each reaches the window's top (px of scroll), and how far the page scrolls. */
      heads: [] as Element[], at: [] as number[], max: 1,
      /** The dashes: the heading each stands for, its height and its element; `dashOf[i]` is the dash heading i falls under. */
      dash: [] as MarkDash[], els: [] as HTMLElement[], dashOf: [] as number[],
      /** The heading and the dash the reader is at (-1: above the first), and what was last written. */
      now: -1, lit: -1, key: '', room: -1,
      /** How often the marks have been measured (the dev hook reports it: it must stay a handful a page, never a count of frames). */
      lays: 0,
      track: { r: 46, bottom: 0, rest: Infinity, appr: true, far: 1, near: 1.7, curve: 0.5, cap: 1.7 } as MarkTrack,
    };
    const markName = (i: number) => { const h = mk.heads[i]; return h ? (h.getAttribute('data-rocket-mark') || h.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) : ''; };
    /** The label beside the planet, for the page as it is scrolled now: level with where the planet settles, its right edge clear of the moons' reach there. */
    const placeLabel = () => {
      if (!labelEl || mk.mode < 2 || mk.now < 0) return;
      const p = clamp(scrollY / mk.max, 0, 1), a = markAppr(p, mk.track);
      const reach = (cfg.moons ? CAP1 * (cfg.size / DRAWN) * a + MOON_ROOM : REACH * geo.r * a) + cfg.drift * (1 + BOOST_AMP);
      const x = Math.max(LABEL_EDGE, geo.cx - reach - LABEL_GAP);
      const room = Math.round(Math.max(0, x - LABEL_EDGE));
      if (room !== mk.room) { mk.room = room; labelEl.style.maxWidth = `${room}px`; }
      labelEl.style.transform = `translate3d(${x.toFixed(1)}px, ${markY(p, mk.track).toFixed(1)}px, 0) translate(-100%, -50%)`;
    };
    /** The section the reader is in: its dash is the dark one, and the label names it. Writes only when it changes. */
    const markScroll = () => {
      if (!mk.at.length) return;
      // (where the planet's track ends can change with no layout: the rocket comes in late with its orbit's measure, or leaves. The dashes are laid again then.)
      if (restsAt() !== mk.track.rest) { layMarks(); return; }
      const now = markNow(mk.at, scrollY, mk.max, mk.lead);
      if (now !== mk.now) {
        mk.now = now;
        const lit = now < 0 ? -1 : mk.dashOf[now];
        if (lit !== mk.lit) { mk.els[mk.lit]?.removeAttribute('data-now'); mk.els[lit]?.setAttribute('data-now', ''); mk.lit = lit; }
        // (the name goes in an attribute the stylesheet draws, not in a text node: the star field keeps clear of the page's text, and this is not the page's text)
        if (labelEl && mk.mode === 2) {
          const name = markName(now);
          if (labelEl.dataset.name !== name) labelEl.dataset.name = name;
          labelEl.dataset.on = name ? '1' : '0';
        }
      }
      if (scrollTarget.dragging) placeLabel();
    };
    const layMarks = () => {
      if (!marksEl || !labelEl) return;
      mk.lays++;
      // Reads first: the tuned values, how far the page scrolls, and each heading's place on it.
      const cs = getComputedStyle(docEl);
      const m = parseFloat(cs.getPropertyValue('--target-marks')), l = parseFloat(cs.getPropertyValue('--target-mark-len')), ld = parseFloat(cs.getPropertyValue('--target-mark-lead'));
      const sel = marksSel.current, max = docEl.scrollHeight - innerHeight;
      mk.mode = !sel || !mq.matches || max <= 4 ? 0 : Number.isFinite(m) ? clamp(Math.round(m), 0, 2) : 2;
      mk.len = Number.isFinite(l) ? clamp(l, 2, 40) : 10;
      mk.max = Math.max(1, max);
      const heads: Element[] = [], at: number[] = [];
      if (mk.mode) {
        let found: Element[] = [];
        try { found = Array.from(document.querySelectorAll(sel)); } catch { /* a selector the browser cannot read: no marks */ }
        const top0 = scrollY, read: { el: Element; at: number }[] = [];
        for (const i of thinMarks(found.length, MARKS_READ)) {
          const el = found[i], b = el.getBoundingClientRect();
          if (b.width === 0 && b.height === 0) continue; // not on the page (display: none)
          // (the heading's own scroll-margin-top is where a jump to it stops: that is its place)
          read.push({ el, at: Math.max(0, b.top + top0 - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0)) });
        }
        read.sort((a, b) => a.at - b.at);
        for (const r of read) { heads.push(r.el); at.push(r.at); }
      }
      mk.heads = heads; mk.at = at;
      mk.track.r = geo.r; mk.track.bottom = geo.bottom; mk.track.rest = restsAt(); mk.track.appr = !!cfg.appr; mk.track.far = cfg.apprFar; mk.track.near = cfg.apprNear; mk.track.curve = cfg.apprCurve;
      mk.track.cap = Math.max(1, (0.15 * geo.cw) / cfg.size);
      mk.dash = markHeights(at, mk.max, mk.track);
      mk.lead = markLead(Number.isFinite(ld) ? clamp(ld, 0, 0.5) : 0.25, innerHeight, mk.max, mk.track);
      // Writes: only when a dash has moved, come or gone.
      let key = `${mk.mode}|${mk.len}`;
      for (const d of mk.dash) key += `|${d.i}:${Math.round(d.y)}`;
      if (key !== mk.key) {
        mk.key = key;
        marksEl.dataset.marks = String(mk.mode);
        marksEl.style.setProperty('--mark-len', `${mk.len}px`);
        for (let k = 0; k < mk.dash.length; k++) {
          let el = mk.els[k];
          if (!el) { el = mk.els[k] = document.createElement('div'); el.className = 'scroll-target__mark'; marksEl.appendChild(el); }
          el.hidden = false;
          el.style.top = `${Math.round(mk.dash[k].y)}px`; // (whole px: every dash is drawn alike)
          el.title = markName(mk.dash[k].i);
          el.removeAttribute('data-now');
        }
        for (let k = mk.dash.length; k < mk.els.length; k++) mk.els[k].hidden = true;
        mk.lit = -1;
      }
      mk.dashOf.length = 0;
      for (let i = 0, k = -1; i < at.length; i++) { while (k + 1 < mk.dash.length && mk.dash[k + 1].from <= i) k++; mk.dashOf.push(k); }
      mk.now = -2; // (looked up again against the new places)
      if (mk.mode < 2) { labelEl.dataset.on = '0'; labelEl.dataset.name = ''; }
      if (at.length) markScroll(); else { mk.now = -1; labelEl.dataset.on = '0'; }
    };
    /** A click on a dash takes the reader to its heading (the heading's own scroll-margin is kept). */
    const onMarkClick = (e: MouseEvent) => {
      const d = mk.dash[mk.els.indexOf(e.target as HTMLElement)];
      if (d) mk.heads[d.i]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    /** The planet has just been taken in the hand: the label comes up where the planet is. */
    const onMarkGrab = () => { if (scrollTarget.dragging) placeLabel(); };
    // Dev hook for checks: the dashes as laid out, the section the reader is in, and where the planet is drawn.
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __marks?: unknown }).__marks = () => ({
      mode: mk.mode, len: mk.len, lead: mk.lead, lays: mk.lays, heads: mk.at.length, now: mk.now, lit: mk.lit, name: markName(mk.now), scrollMax: mk.max,
      dashes: mk.dash.map((d) => ({ i: d.i, from: d.from, p: d.p, y: d.y, at: mk.at[d.i], name: markName(d.i) })), planetY: scrollTarget.pos.cy,
    });

    // Its own clock, slowed with the rocket's by the debug time scale (window.__rocketTimeScale), so frames can be held for captures.
    let clock = 0;
    const tick = (frameT: number) => {
      raf = 0;
      const k = (window as unknown as { __rocketTimeScale?: number }).__rocketTimeScale;
      clock += Math.max(0, frameT - last) * (typeof k === 'number' && k > 0 ? k : 1);
      const now = clock;
      const dt = clamp((frameT - last) / 1000 * (typeof k === 'number' && k > 0 ? k : 1), 0, 1 / 20);
      last = frameT;
      scrollTarget.on = mq.matches;
      const can = mq.matches && docEl.scrollHeight > innerHeight + 4;
      scrollTarget.shown = can;
      if (!mq.matches) { scrollTarget.ready = false; node.dataset.show = '0'; aim = -1; cursor.hide(); return; }

      // Follow: a critically damped spring after the scroll position (tighter in the hand), substepped so a long frame cannot overshoot.
      const target = goal();
      if (cy < 0) cy = target;
      const w = cfg.follow * (scrollTarget.dragging ? DRAG_K : 1);
      for (let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n, i = 0; i < n; i++) {
        vy += (w * w * (target - cy) - 2 * w * vy) * h;
        cy += vy * h;
      }
      if (Math.abs(target - cy) < 0.05 && Math.abs(vy) < 0.5) { cy = target; vy = 0; }

      // Slide: in while the rocket is up, out once it heads home. In decelerates, out accelerates.
      const sh0 = docEl.scrollHeight, pRaw = clamp(scrollY / Math.max(1, sh0 - innerHeight), 0, 1);
      // With the approach on, the planet stays at the bottom of the page (its closest point) whether or not the rocket is out.
      const want = (scrollTarget.flying || (cfg.appr && !scrollTarget.arcs && pRaw >= 0.985)) && can ? 1 : 0;
      if (want !== slideTo) { slideTo = want; slideFrom = slide; slideT0 = awayT0 = now; awayFrom = nearK; if (!want) leaving = scrollTarget.arcs && nearK === 1; }
      if (scrollTarget.arcs && !slideTo && slide > 0) {
        // Home. From its place it gathers in what goes round it and goes off the way it came (core/arc planetLeave); caught still on its way in, it
        // goes back that way, smaller and smaller, to a dot.
        const u = clamp(1 - (now - awayT0) / AWAY_MS, 0, 1);
        nearK = awayFrom * u;
        if (nearK < 0.004) { slide = 0; nearK = 1; leaving = false; }
      } else if (slide !== slideTo) {
        const dur = slideTo ? cfg.inMs : cfg.outMs;
        const k = clamp((now - slideT0) / (dur * Math.abs(slideTo - slideFrom) || 1), 0, 1);
        slide = slideTo ? slideFrom + (1 - slideFrom) * easeOut(k) : slideFrom * (1 - easeIn(k));
        if (k >= 1) slide = slideTo;
      }

      // A launch with a booster: it does not slide in. It is out of sight, then comes up from far off as the rocket's arc brings it round (never backward, never at a jump).
      if (scrollTarget.near < 1 && scrollTarget.flying && slideFrom === 0 && slideTo === 1 && (nearK < 1 || slide < 0.5)) { nearK = nearK === 1 ? 0 : Math.max(nearK, scrollTarget.near); slide = 1; }
      else if (nearK < 1) nearK = slide < 0.001 ? 1 : scrollTarget.flying ? Math.min(1, nearK + dt / 1.2) : nearK;
      if (nearK === 1 && slideTo === 1) leaving = false;
      // how far what goes round it has been gathered in for its leaving (0: not at all)
      const gather = leaving ? easeIO(clamp((1 - nearK) / LEAVE_GATHER, 0, 1)) : 0;

      // Spin: resting speed plus scroll speed (smoothed), winding up quickly and down slowly, never snapping.
      const inst = dt > 0 ? scrolled / dt : 0;
      scrolled = 0;
      scrollV += (inst - scrollV) * (1 - Math.exp(-dt / 0.12));
      const spinGoal = Math.min(SPIN_MAX, cfg.spin + cfg.gain * SPIN_PER_PX * scrollV);
      if (spinV < 0) spinV = spinGoal;
      spinV += (spinGoal - spinV) * (1 - Math.exp(-dt / (spinGoal > spinV ? SPIN_UP : SPIN_DOWN)));
      spinPos = (spinPos + spinV * dt) % PERIOD;
      // The colour band's weather: its layers run past (and against) the surface at their own multiples, the more so the higher the churn setting, so the pattern keeps
      // reshaping while the planet turns; it settles to a slow drift at rest. Their contrast rises a little with the spin and falls back with it.
      spinExcess = Math.max(0, spinV - cfg.spin);
      zoneAPos = (zoneAPos + spinV * dt * (1 + ZONE_A * cfg.churn) + PERIOD * 4) % PERIOD;
      zoneBPos = (zoneBPos + spinV * dt * (1 + ZONE_B * cfg.churn) + PERIOD * 4) % PERIOD;

      // Drift and swell: the planet wanders a few px side to side and grows as it comes near, like a slightly inclined orbit seen
      // edge-on. Two slow sines that never line up (x from their sines, nearness from their cosines), on a clock that quickens a
      // little with the spin, widened a little by scrolling through a slow low-pass. Nothing in it is faster than the swells: no jitter.
      driftPh += dt * cfg.driftSpeed * (1 + Math.min(1.5, 0.01 * Math.max(0, spinV - cfg.spin)));
      boost += (Math.min(1, scrollV / BOOST_PX) - boost) * (1 - Math.exp(-dt / BOOST_T));
      const ua = (2 * Math.PI * driftPh) / SWELL_A, ub = (2 * Math.PI * driftPh) / SWELL_B + 1.3;
      const wide = 1 + BOOST_AMP * boost;
      // The approach: pS (the scroll progress through the follow spring) runs the planet from its far size to its near size (a blend of linear and ease-in), clamped to 15% of the window.
      const wS = cfg.follow * (scrollTarget.dragging ? DRAG_K : 1);
      if (pS < 0) pS = pRaw;
      for (let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n, i = 0; i < n; i++) { pV += (wS * wS * (pRaw - pS) - 2 * wS * pV) * h; pS += pV * h; }
      pS = clamp(pS, 0, 1);
      const pc = (1 - cfg.apprCurve) * pS + cfg.apprCurve * Math.pow(pS, 2.4);
      appr = cfg.appr ? Math.min(cfg.apprFar + (cfg.apprNear - cfg.apprFar) * pc, Math.max(1, (0.15 * docEl.clientWidth) / cfg.size)) : 1;
      geo.top = HEADROOM + geo.r * appr; geo.end = Math.max(geo.top, Math.min(geo.bottom - geo.r * appr, restsAt()));
      // The crop at the window's edge stays in proportion as it grows.
      const dx = cfg.drift * wide * (MIX_A * Math.sin(ua) + MIX_B * Math.sin(ub)) + (1 - appr) * (cfg.size * cfg.show - geo.r);
      const sc = (1 + cfg.scale * wide * (MIX_A * Math.cos(ua) + MIX_B * Math.cos(ub))) * appr;

      // The camera for this frame. With perspective on the planet is a real sphere of its resting radius and the swell is a dolly (it comes nearer, so everything
      // on it, the moons and the ring included, grows with it); off, the planet is scaled in place under an almost flat camera.
      if (cfg.persp) { camDNow = CAM_D_PERSP; zpNow = camDNow * (1 - 1 / sc); RwNow = geo.r; } else { camDNow = CAM_D_FLAT; zpNow = 0; RwNow = geo.r * sc; }
      scrollTarget.camD = camDNow; scrollTarget.zp = zpNow;

      // The moons: their orbit follows the spin; they unfold from the planet with its slide (and fold back into it when turned off).
      omega = cfg.orbitK * (ORBIT_PER_SPIN * cfg.spin + ORBIT_BOOST * Math.tanh(spinExcess / ORBIT_KNEE));
      scrollTarget.whirl = cfg.spin > 0 ? 1 + (ORBIT_BOOST * Math.tanh(spinExcess / ORBIT_KNEE)) / (ORBIT_PER_SPIN * cfg.spin) : 1;
      for (let i = 0; i < MOONS.length; i++) th[i] = (th[i] + omega * kepler(i) * dt) % (Math.PI * 2);
      moonOn += ((cfg.moons ? 1 : 0) - moonOn) * (1 - Math.exp(-dt / 0.35));
      if (Math.abs(moonOn - cfg.moons) < 0.002) moonOn = cfg.moons;
      moonK = easeIO(clamp(slide, 0, 1)) * easeIO(moonOn) * (leaving ? 1 - gather : easeIO(clamp(nearK * 2 - 1, 0, 1)));

      const shown = can && slide > 0.001;
      // 3D on/off: a finished load waits for the planet to be hidden; --target-3d applies at once.
      const wantGL = !!gl && cfg.gl === 1;
      if (wantGL !== glOn && (!shown || cfg.gl !== glCfgSeen)) { glOn = wantGL; node.dataset.gl = glOn ? '1' : '0'; }
      glCfgSeen = cfg.gl;
      scrollTarget.gl = glOn ? gl : null;
      glHost.dataset.gl = glOn ? '1' : '0';
      node.dataset.show = shown ? '1' : '0';
      scrollTarget.holds = shown && gather < 0.999;
      // The grab zone is live only while the planet is on show and not heading out (the stylesheet's .target__hit takes pointer-events from this).
      scrollTarget.ready = shown && slideTo === 1 && nearK === 1;
      node.dataset.grab = scrollTarget.ready ? '1' : '0';
      // The rocket chases the planet as drawn: its height, and a lane just short of its limb.
      scrollTarget.y = cy + CHASE_DY * geo.r * sc;
      scrollTarget.left = geo.cx + dx - geo.r * sc - GAP + 4;
      scrollTarget.pos.cx = geo.cx + dx; scrollTarget.pos.cy = cy; scrollTarget.pos.r = geo.r * sc;
      // On its way in or out (core/arc): small, over toward the top right corner, out of sight at the far end.
      const off = leaving && nearK < 1 ? planetLeave(nearK, cy, geo.r * sc) : null;
      const way = off ?? planetWay(nearK, cy, scrollTarget.low), vis = nearK === 1 ? 1 : off ? off.size : planetSize(nearK), farX = nearK < 0.004 ? 400 : way.x, farY = way.y;
      if (vis !== 1) { if (cfg.persp) zpNow = camDNow * (1 - 1 / (sc * vis)); else RwNow = geo.r * sc * vis; }
      pcx = geo.cx + dx + (1 - slide) * geo.slideD + farX; pcy = cy + farY;
      scrollTarget.moonN = shown && moonK > 0.35 ? MOONS.length * 2 : 0;
      if (shown) {
        const x = (1 - slide) * geo.slideD + dx + farX;
        // Sub-pixel on purpose: the drift and swell are slow and continuous, and whole-pixel steps would read as a stutter.
        art.style.transform = `translate3d(${x.toFixed(3)}px, ${(cy + farY - BOX * geo.r).toFixed(3)}px, 0) scale(${(sc * vis).toFixed(5)})`;
        if (glOn && gl) {
          // three.js: the same motion state, drawn as a lit sphere, a real ring and moons on 3D orbits (the SVG body above only keeps the grab circle).
          glT += dt;
          const per = (2 * Math.PI) / PERIOD;
          for (const q of scr) q.ok = false;
          for (let i = 0; i < MOONS.length; i++) {
            if (moonK < 0.002) break;
            moonPlace(i, th[i], mp);
            glMoons[i].x = mp.wx; glMoons[i].y = mp.wy; glMoons[i].z = mp.wz; glMoons[i].r = mp.wr;
            const q = scr[i]; q.x = mp.x; q.y = mp.y; q.r = mp.r; q.wz = mp.wz; q.ok = true;
          }
          const broken = stepFx();
          const dp = dayPin ?? pRaw, dayDt = planetDrawn ? dt : Infinity;   // (just out: it starts at its place, with nothing to ease from)
          dayDeg = dayEase(dayDeg, dayLight(dp, cfg.light, sky.day, dayFloor, dayDawn), dayDt);
          dayRing = dayEase(dayRing, dayShade(dp, sky.day), dayDt);
          dayMorn = dayEase(dayMorn, dayPale(dp, sky.day), dayDt);
          planetDrawn = true;
          gl.setPlanet({
            cx: pcx, cy: pcy, Rw: RwNow, zp: zpNow, camD: camDNow, gather,
            spin: spinPos * per, zoneA: zoneAPos * per, zoneB: zoneBPos * per,
            moons: glMoons, moonsOn: moonK >= 0.002, light: cfg.light, ringTilt: cfg.ringTilt, ringContrast: cfg.ringContrast, steps: cfg.toon,
            tiltOn: !!cfg.tiltOn, termOn: !!cfg.termOn, shadowOn: !!cfg.shadowOn, limbOn: !!cfg.limbOn, glintOn: !!cfg.glintOn, t: glT,
            fx: broken ? fx : undefined,
            dayLight: dayDeg, ringShade: dayRing, pale: DAY_PALE * dayMorn, soft: daySoftK * dayMorn, lift: dayLiftK * dayLift(dayDeg, sky.day, dayFloor),
            moonCast: sky.moonShadow, echo: sky.echo,
            line: lineWork.line, ringSolid: lineWork.ringSolid,
          });
        } else {
          for (let i = 0; i < blasts.length; i++) blasts[i] = null;
        spinEl.setAttribute('transform', `translate(${(-spinPos).toFixed(2)} 0)`);
        glint.style.strokeDashoffset = (40 - ((spinPos * GLINT_K) % GLINT_P)).toFixed(1);
        zoneA.setAttribute('transform', `translate(${(-zoneAPos).toFixed(2)} 0)`);
        zoneB.setAttribute('transform', `translate(${(-zoneBPos).toFixed(2)} 0)`);
        }
        const edge = geo.cw - geo.col; // the column's left edge in window px
        for (let i = 0; i < moonEls.length; i++) {
          if (glOn) break;
          const el = moonEls[i];
          if (moonK < 0.002) { el.style.visibility = 'hidden'; continue; }
          moonPlace(i, th[i], mp);
          const f = mp.z < 0 ? 1 : 0;
          if (far[i] !== f) { far[i] = f; el.dataset.far = String(f); }
          el.style.visibility = 'visible';
          el.style.opacity = (FAR_OP + (1 - FAR_OP) * (mp.z + 1) / 2).toFixed(3);
          el.style.transform = `translate3d(${(mp.x - edge).toFixed(2)}px, ${mp.y.toFixed(2)}px, 0) scale(${((mp.r * 2) / 16).toFixed(4)})`;
        }
      } else { for (const el of moonEls) el.style.visibility = 'hidden'; for (let i = 0; i < blasts.length; i++) blasts[i] = null; }
      evalAim(dt);
      // Planet hidden (or the 3D planet switched off): take it out of the strip (the rocket may still be drawn there).
      if (gl && planetDrawn && !(shown && glOn)) { planetDrawn = false; gl.setPlanet(null); }
      // Keep going while it is out (it turns), sliding, or still settling; otherwise rest until the next scroll, resize or check.
      if (shown || slide !== slideTo || vy !== 0 || cy !== target) raf = requestAnimationFrame(tick);
    };
    const schedule = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const relayout = () => { layout(); schedule(); };
    update.current = relayout;
    const onScroll = () => { scrolled += Math.abs(scrollY - lastY); lastY = scrollY; schedule(); };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !scrollTarget.shown || node.dataset.grab !== '1') return;
      e.preventDefault();
      try { hit.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer tracks: the drag still follows moves over the target */ }
      grabDy = e.clientY - goal();
      scrollTarget.dragging = true;
      docEl.setAttribute('data-target-drag', '');
    };
    const onMove = (e: PointerEvent) => {
      if (!scrollTarget.dragging) return;
      const sh = docEl.scrollHeight;
      const p = clamp((e.clientY - grabDy - geo.top) / Math.max(1, geo.end - geo.top), 0, 1);
      window.scrollTo({ top: p * (sh - innerHeight), behavior: 'instant' });
    };
    const onUp = (e: PointerEvent) => {
      if (!scrollTarget.dragging) return;
      scrollTarget.dragging = false;
      if (hit.hasPointerCapture(e.pointerId)) hit.releasePointerCapture(e.pointerId);
      docEl.removeAttribute('data-target-drag');
    };
    // Moons: the pointer is followed on the window (the strip takes no pointer, and most of a moon's orbit is outside the planet's grab circle); a press on a moon is taken here,
    // before the planet's grab (onDown) or anything else on the page sees it, and the click that follows it is swallowed.
    const BLOCK = `a, button, input, textarea, select, summary, label, [role="button"], [role="dialog"], ${host.current.pill}`;
    const onPtrMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') { cur.ok = false; return; }
      cur.x = e.clientX; cur.y = e.clientY; cur.ok = true;
      cur.blocked = !!(e.target as Element | null)?.closest?.(BLOCK);
      evalAim(0);
    };
    const onPtrOut = () => { cur.ok = false; evalAim(0); };
    const onMoonDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !glOn || scrollTarget.dragging) return;
      if ((e.target as Element | null)?.closest?.(BLOCK)) return;
      const i = pick(e.clientX, e.clientY, 0);
      if (i < 0) return;
      e.preventDefault(); e.stopImmediatePropagation();
      swallowUntil = performance.now() + 700;
      explode(i);
    };
    const onMoonClick = (e: MouseEvent) => {
      if (performance.now() > swallowUntil) return;
      swallowUntil = 0; e.preventDefault(); e.stopImmediatePropagation();
    };
    addEventListener('pointermove', onPtrMove, { capture: true, passive: true });
    addEventListener('pointerdown', onMoonDown, true);
    addEventListener('click', onMoonClick, true);
    addEventListener('blur', onPtrOut);
    docEl.addEventListener('mouseleave', onPtrOut);
    const ro = new ResizeObserver(relayout);
    ro.observe(document.body);
    // What a once-a-second re-read used to catch (it restyled the page 60 times a minute
    // for nothing) is caught where it happens: the pill may come in late and move
    // (a child of <body>, and its box, its attributes and its glides are watched below), and tuned values change when the host says so
    // (it writes the custom properties, then sends `resnapEvent`). A page change re-reads in the effect at the top.
    // The rocket's liftoff is not an event here: a quick check covers it while the planet is in.
    let pillEl: Element | null = null;
    const pillRo = new ResizeObserver(relayout);
    const pillMo = new MutationObserver(relayout);
    const onPillGlide = (e: Event) => { if (e.target === pillEl) relayout(); };
    const watchPill = (first?: boolean) => {
      const p = document.querySelector(host.current.pill);
      if (p === pillEl) return;
      if (pillEl) { pillRo.unobserve(pillEl); pillEl.removeEventListener('transitionend', onPillGlide); pillEl.removeEventListener('transitioncancel', onPillGlide); }
      pillMo.disconnect();
      pillEl = p;
      if (p) {
        pillRo.observe(p);
        pillMo.observe(p, { attributes: true, attributeFilter: ['style', 'class', 'data-pill', 'data-open', 'data-under'] });
        // The footer's lift and the glide aside the page's text are CSS transitions: the box it ends at is the one to fit to.
        p.addEventListener('transitionend', onPillGlide);
        p.addEventListener('transitioncancel', onPillGlide);
      }
      if (!first) relayout();
    };
    const bodyMo = new MutationObserver(() => watchPill());
    bodyMo.observe(document.body, { childList: true });
    watchPill(true);
    const resnap = host.current.resnapEvent;
    if (resnap) addEventListener(resnap, relayout);
    // (no timer at all in a hidden tab or with motion reduced: nothing lifts off then; a change of the motion setting looks once itself)
    const liftCheck = () => { if ((scrollTarget.flying ? 1 : 0) !== slideTo) schedule(); };
    const quick = quietTicker(liftCheck, 100, document, matchMedia('(prefers-reduced-motion: reduce)'), liftCheck);
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', relayout);
    mq.addEventListener('change', relayout);
    hit.addEventListener('pointerdown', onDown);
    hit.addEventListener('pointermove', onMove);
    hit.addEventListener('pointerup', onUp);
    hit.addEventListener('pointercancel', onUp);
    // (after the planet's own listeners: the grab has begun by the time the label is placed)
    addEventListener('scroll', markScroll, { passive: true });
    hit.addEventListener('pointerdown', onMarkGrab);
    marksEl?.addEventListener('click', onMarkClick);
    // Mounted with the rocket already up (it outlives page changes, but a remount can still land mid-flight): the planet is in place at once.
    if (scrollTarget.flying) slide = slideTo = 1;
    layout();
    schedule();
    // The star field: its own lazy chunk and canvas, drawn below the planet; it reads scrollTarget and runs its own loop.
    // Only where the planet flies (TARGET_MQ: wide, hover, no reduced motion): a phone or a reduced-motion visitor never downloads three.js or opens a WebGL context for it.
    let stars: { dispose(): void } | null = null, starsQueued = false;
    const wantStars = () => {
      if (stars || starsQueued || dead || !mq.matches) return;
      starsQueued = true;
      requestAnimationFrame(() => setTimeout(() => {
        if (dead) return;
        import('./starfield3d').then((m) => { if (!dead) stars = m.mountStarfield(host.current.ignore); }).catch(() => {});
      }, 0));
    };
    wantStars();
    mq.addEventListener('change', wantStars);
    return () => {
      update.current = null;
      dead = true;
      removeEventListener('scroll', markScroll);
      hit.removeEventListener('pointerdown', onMarkGrab);
      marksEl?.removeEventListener('click', onMarkClick);
      marksEl?.replaceChildren();
      if (labelEl) { labelEl.dataset.name = ''; labelEl.dataset.on = '0'; }
      delete (window as unknown as { __marks?: unknown }).__marks;
      removeEventListener('pointermove', onPtrMove, true);
      removeEventListener('pointerdown', onMoonDown, true);
      removeEventListener('click', onMoonClick, true);
      removeEventListener('blur', onPtrOut);
      docEl.removeEventListener('mouseleave', onPtrOut);
      cursor.dispose();
      delete (window as unknown as { __moon?: unknown }).__moon;
      delete (window as unknown as { __day?: unknown }).__day;
      stars?.dispose(); stars = null;
      gl?.dispose(); gl = null; scrollTarget.gl = null;
      scrollTarget.on = false; scrollTarget.shown = false; scrollTarget.holds = false; scrollTarget.ready = false; scrollTarget.dragging = false; scrollTarget.moonN = 0;
      ro.disconnect();
      bodyMo.disconnect(); pillMo.disconnect(); pillRo.disconnect();
      pillEl?.removeEventListener('transitionend', onPillGlide); pillEl?.removeEventListener('transitioncancel', onPillGlide);
      if (resnap) removeEventListener(resnap, relayout);
      quick();
      cancelAnimationFrame(raf);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', relayout);
      mq.removeEventListener('change', relayout);
      mq.removeEventListener('change', wantStars);
      hit.removeEventListener('pointerdown', onDown);
      hit.removeEventListener('pointermove', onMove);
      hit.removeEventListener('pointerup', onUp);
      hit.removeEventListener('pointercancel', onUp);
      docEl.removeAttribute('data-target-drag');
    };
  };

  return (
    <>
    <div ref={glHostRef} className="scroll-target__glhost" data-gl="0" aria-hidden="true" />
    <div ref={el} className="scroll-target" data-show="0" data-grab="0" aria-hidden="true">
      <div ref={marksRef} className="scroll-target__marks" data-marks="0" />
      <div ref={body} className="scroll-target__body">
        <svg viewBox="-80 -80 160 160" focusable="false"><TargetPlanet /></svg>
      </div>
      {MOONS.map((m) => (
        <div key={m.seed} className="scroll-target__moon" data-far="0"><svg viewBox="-10 -10 20 20" focusable="false"><TargetMoon seed={m.seed} /></svg></div>
      ))}
    </div>
    <div ref={labelRef} className="scroll-target__label" data-on="0" aria-hidden="true" />
    </>
  );
}
