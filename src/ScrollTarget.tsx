/// <reference path="./env.d.ts" />
'use client';

import { LEAVE_GATHER, lull, planetLeave, planetSize, planetWay, wobbleOpen, WORLD_ACT_S, worldActHold, worldActState, worldActStep } from './core/arc';
import { extrasOn } from './core/extras';
import { askAgain, shipFrames } from './core/frames';
import type { Seen } from './core/geometry';
import { type Keepout, shy } from './core/keepout';
import { CAP1, DRAWN, IN_MAX, IN_MIN, MOONS, type MoonView, OUT_MAX, OUT_MIN, moonEase, moonSpot } from './core/moons';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { HEADROOM, MARKS_SEL, type MarkDash, type MarkTrack, markAppr, markHeights, markLead, markNow, markRests, markTick, markY } from './core/marks';
import { readMarks } from './marksRead';
import { TargetMoon, TargetPlanet } from './RocketArt';
import type { Space3D, FrameMoon, Palette } from './planet3d';
import { DAY_DAWN, DAY_FLOOR, DAY_LIFT, DAY_PALE, DAY_SOFT, dayEase, dayLift, dayLight, dayPale, dayShade, lightDir } from './assets/planet-day';
import { farPadPlace, flyMedia, NARROW, PAGE_END, pageFlies, pageScrolls, readPageEnd, readSky, readWorlds, SHORT_AT, SKY, WORLD_SET, WORLDS, WORLDS_APART, worldOn } from './core/tune';
import { BLAST, DUST_STRIDE, SHARD_STRIDE, cloudAt, createBlast, createFx, dustAlpha, dustLoose, dustOff, eulerXYZ, flashAt, moonGone, moonLife, shardAt, type Blast, type ShardNow } from './moonBlast';
import { createMoonCursor } from './MoonCursor';
import { quietTicker } from './core/ticker';
import { notGrounded } from './grounded';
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
// The planets on the page: the last to leave gives the scrollbar back.
let planets = 0;

/**
 * Where the planet stands in for the scrollbar: the stylesheet's own query. Public, beside `ScrollTarget`: a host may read it. It asks for 768 px whatever
 * the page sets; on a page that sets `--rocket-minw`, ask `targetMedia()`.
 */
export const TARGET_MQ = '(min-width: 768px) and (prefers-reduced-motion: no-preference) and (hover: hover)';
/** `TARGET_MQ` with the page's own width, `--rocket-minw`, in the place of 768. In a browser only. */
export type TargetMedia = {
  readonly matches: boolean;
  addEventListener(type: 'change', heard: () => void): void;
  removeEventListener(type: 'change', heard: () => void): void;
};
/** The width is read at the call, and again at each resize while somebody listens. A listener is told of each change of `matches`, with no event. */
export const targetMedia = (): TargetMedia => flyMedia(TARGET_MQ);

/**
 * Shared with Rocket. ScrollTarget writes: whether the target stands in for the scrollbar (on), whether the rocket may fly here
 * (shown: it does stand in, and the page scrolls, or is too short to and --rocket-short-page is on), the height the rocket chases
 * (y, from the planet as drawn) and the line its lane keeps 4 px short of (left, window px), and whether it is being dragged. Rocket
 * writes `flying`: true while it chases (the planet is out), false on the pad and once it heads home.
 * The package's own parts talk through it; it is exported for them and is no part of what a host may use: its members change without notice.
 * @internal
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
  /**
   * The corner button as last laid out (ScrollTarget writes it when the page is measured, never in the frame): its box in window px, the margin kept round it
   * (--target-button-clear), the stretch over which what passes behind it shrinks away (--target-button-fade), and how far short of its rest the planet begins
   * to draw its moons' orbits in (--target-button-lead). `on`: it is there. Nothing that goes round the planet is drawn in the box or the margin
   * (core/keepout): the moons here, the satellites, rocks and wreckage in sats3d, the visitor in flight/alien.
   */
  button: { l: 0, t: 0, r: 0, b: 0, on: false, clear: 6, fade: 12, lead: 160 } as Keepout,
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
/** The 3D camera's distance (px): the moons' screen positions are projected with it. A mild perspective with the "3D perspective" switch on, nearly flat with it off. */
const CAM_D_PERSP = 620, CAM_D_FLAT = 1300;
/** The strip canvas's width (px): the planet's column, the rocket's lane and the pad. */
const STRIP_W = 300;
/** How long the planet takes to go back into the distance when the rocket heads home, ms. */
const AWAY_MS = 2900;
/** How long another page's planet takes to come up from far off once the one before it has gone, s (a launch brings one up over about as long). */
const WORLD_IN = 3.2;
/** A grain of a broken moon's dust, px across its middle (the renderer's point is 2.2 px wide). */
const DUST_R = 1.1;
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
// A storm on a world whose act it is (core/arc): at its height the weather layers run on as if the planet span this much faster (units of PERIOD, a second), each
// by its own multiple, so they slide past each other; the surface keeps its pace. About what a scroll of 900 px a second adds, and the band's colours and reach are as ever.
const STORM = 36;
/** The moons themselves, their orbits' limits and where each is drawn are core/moons. The farthest a moon may go from the planet's centre, and the room the column keeps for it (px). */
const ORBIT_MAX = 110, MOON_ROOM = 14;
/** Orbit speed: rad/s per unit of resting spin, plus how much hard scrolling adds (soft-capped, so it is at most ~3.4x the resting pace), over a `tanh` of the spin above rest. */
const ORBIT_PER_SPIN = 0.1, ORBIT_BOOST = 0.72, ORBIT_KNEE = 40;
/** Far moons are paler (the flat drawing): opacity from FAR_OP (far) to 1 (near). */
const FAR_OP = 0.62;

/**
 * The section marks: one short dash at the window's right edge for each heading of the page, at the height the planet has when that heading is at
 * the top of the window, so the planet's lane reads as a ruler of the page: the planet passes a dash as its heading passes the top. Held in the hand
 * (a drag), the planet also gets a small label beside it with the name of the section the reader would land in. Plain DOM, written when the page is
 * measured again (never in the frame) and when the reader crosses into another section (the scroll event). Where a dash stands is core/marks.
 *
 * With the ship home on a scrolled page there is no planet to say where the reader is, so the dashes stay (--target-marks-rest), and one short tick stands
 * at the height the planet would have. The tick is written on the scroll event; the stylesheet takes it away when the planet is in and brings it back when
 * the planet goes. Nothing of it at the top of the page, on a page that cannot scroll, with the marks off, or while the rocket is grounded.
 */
/** The room between the label and the moons' reach, and the room it keeps from the window's left edge (px). */
const LABEL_GAP = 10, LABEL_EDGE = 12;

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
  /** The page the planet is for (a world of its own with `--target-worlds`). */
  const route = useRef(pathname);
  route.current = pathname;

  // The mark for a page's own limit (--rocket-minw) is on <html> before the first paint, and follows a resize.
  useLayoutEffect(() => {
    const mq = flyMedia(TARGET_MQ), follow = () => {};
    mq.addEventListener('change', follow);
    return () => mq.removeEventListener('change', follow);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger: the target is re-measured when the page changes
  useEffect(() => { update.current?.(); }, [pathname]);

  // Starts after the first frame the page has painted, at idle: the mount reads (matchMedia, scrollY, the root's tuned
  // custom properties, the pill's box) each forced a recalc of the whole document inside the hydration task,
  // and the planet is out of sight until the visitor scrolls, so nothing is lost by waiting. The rAF puts the idle request after that
  // frame's style and layout, so the reads find the tree clean; the timeout keeps a busy page from holding it back for good. Until it
  // runs `update` is null (the pathname effect above ignores it) and the rocket sees `scrollTarget.on` false, as on a page without a planet.
  // The stylesheet hides the page's own scrollbar from first paint, by its media query alone, before anything here has run. When the planet is taken
  // off the page that leaves a page with nothing to show how far it is scrolled, so the way out marks <html> (data-rocket-gone) and the stylesheet
  // gives the scrollbar back; the next mount takes the mark off again. A page that never mounts the planet is the host's to mark (data-rocket-failed).
  // Two planets overlap for a moment in a page change: only the last to leave marks the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: start reads only refs and module state; it runs once per mount
  useEffect(() => {
    planets++;
    document.documentElement.removeAttribute('data-rocket-gone');
    let stop: (() => void) | undefined, cancelled = false, raf = 0, idle = 0;
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    const run = () => { if (!cancelled) stop = start(); };
    raf = requestAnimationFrame(() => { idle = ric ? ric(run, { timeout: 1500 }) : window.setTimeout(run, 200); });
    return () => { cancelled = true; cancelAnimationFrame(raf); if (ric && cic) cic(idle); else clearTimeout(idle); stop?.(); if (!--planets) document.documentElement.setAttribute('data-rocket-gone', ''); };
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
    // (where the planet flies, and not while the rocket is grounded: the mark on <html> counts as reduced motion does)
    // (in here a query that asks for 768 px asks for the page's own limit, --rocket-minw; any other is as it is)
    const matchMedia = flyMedia;
    const mq = notGrounded(matchMedia(TARGET_MQ));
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
    // The host's colours as the 3D is painted now, and the frame of the ease to a new set of them (0: none under way).
    let inkShown: Partial<Palette> | null = null, inkRaf = 0;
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
    const cfg = { size: 92, show: 0.4, follow: 9, spin: 3, gain: 1, inMs: 700, outMs: 450, drift: 3, driftSpeed: 1, scale: 0.03, moons: 1, moonSize: 9, orbitIn: 60, orbitOut: 92, tilt: 26, orbitK: 1, churn: 1, blastN: 16, blastForce: 1, reform: 12, gl: 1, light: 35, ringTilt: 15, ringContrast: 1, toon: 3, persp: 1, tiltOn: 1, termOn: 1, shadowOn: 1, limbOn: 1, glintOn: 1, appr: 1, apprNear: 1.7, apprFar: 1, apprCurve: 0.5, clear: 6, btnClear: 6, btnFade: 12, btnLead: 160, short: 0 };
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
    // (the planet where its night is widest, and the far pad's place over the corner button, which the moons keep clear of with the button)
    const pageEnd = { ...PAGE_END }, padBox = { l: 0, t: 0, r: 0, b: 0 };
    let padOn = false, padFar = 0.55;
    // The planet's line work (planet3d): the ink line round its edge and how solid the near ring is over the disc, each 0 to 1 (0: as it was drawn without).
    const lineWork = { line: 0.6, ringSolid: 0.7, ringOverMoon: 0.7 };
    // The ring's shadow on the disc: how soft its edges are (planet3d; 0: the fixed, fine edge).
    let shadowSoft = 0.8, poleTrue = true;
    // A planet of its own for each page (core/tune WORLDS, planetFor). `world` is the one drawn; `worldTo` the one the page now asks for (read with the layout).
    // They differ only while a planet on show still has to leave: it gathers in what goes round it and goes off the way a flight's end sends it (`swap`), its
    // values become the other world's while it is out of sight, and that one comes up from far off (`worldIn`, `inK` its way so far). Hidden, it just changes.
    // `worlds` is the table in force (--target-world-apart): its switch changes a planet as a page does, and leaves the first one, which both tables share.
    const worldSet = { ...WORLD_SET };
    let worlds = WORLDS_APART, world = worlds[0], worldTo = 0, swap = false, worldIn = false, inK = 1;
    // The world's own small act (core/arc worldActStep), and its switch (--target-world-act).
    const act = worldActState();
    let acts = true;
    const glMoonsFor = [[glMoons[0]!], glMoons];
    let dayPin: number | null = null, dayFloor = DAY_FLOOR, dayDawn = DAY_DAWN, dayLiftK = DAY_LIFT, daySoftK = DAY_SOFT, dayDeg = 35, dayRing = 1, dayMorn = 0;
    const readCfg = () => {
      const cs = getComputedStyle(docEl);
      const num = (n: string, d: number) => { const v = parseFloat(cs.getPropertyValue(n)); return Number.isFinite(v) ? v : d; };
      cfg.size = num('--target-size', 92);
      // (in a narrow window three quarters as much of it: 30 % for 40)
      cfg.show = (clamp(num('--target-show', 40), 5, 100) / 100) * (innerWidth < NARROW ? 0.75 : 1);
      cfg.follow = Math.max(0.5, num('--target-follow', 9));
      worldTo = worldOn(route.current, readWorlds(num, worldSet));
      worlds = num('--target-world-apart', 1) >= 0.5 ? WORLDS_APART : WORLDS;
      acts = num('--target-world-act', 1) >= 0.5;
      cfg.spin = Math.max(0, num('--target-spin', 3)) * world!.spin;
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
      readPageEnd(num, pageEnd);
      padFar = clamp(num('--rocket-pad-far', 0.55), 0.4, 1);
      cfg.short = num('--rocket-short-page', 0) >= 0.5 ? 1 : 0;
      cfg.ringTilt = world!.tilt ?? clamp(num('--target-ring-tilt', 15), 3, 45);
      cfg.ringContrast = clamp(num('--target-ring-contrast', 1), 0, 1.5);
      cfg.toon = clamp(Math.round(num('--target-toon', 3)), 2, 8);
      const sw = (n: string) => (num(n, 1) >= 0.5 ? 1 : 0);
      cfg.persp = sw('--target-3d-persp'); cfg.tiltOn = sw('--target-3d-tilt'); cfg.termOn = sw('--target-3d-term');
      cfg.shadowOn = sw('--target-3d-shadow'); cfg.limbOn = sw('--target-3d-limb'); cfg.glintOn = sw('--target-3d-glint');
      cfg.clear = clamp(num('--target-orbit-clear', 6), 0, 80);
      cfg.btnClear = clamp(num('--target-button-clear', 6), 0, 40); cfg.btnFade = clamp(num('--target-button-fade', 12), 0, 60); cfg.btnLead = clamp(num('--target-button-lead', 160), 0, 600);
      lineWork.line = clamp(num('--target-3d-line', 0.6), 0, 1); lineWork.ringSolid = clamp(num('--target-ring-solid', 0.7), 0, 1); lineWork.ringOverMoon = clamp(num('--target-ring-over-moon', 0.7), 0, 1);
      shadowSoft = clamp(num('--target-shadow-soft', 0.8), 0, 2);
      poleTrue = !!sw('--target-pole-true');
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
      const pill = document.querySelector(host.current.pill), btn = scrollTarget.button;
      btn.on = false; btn.clear = cfg.btnClear; btn.fade = cfg.btnFade; btn.lead = cfg.btnLead;
      padOn = false;
      if (pill) {
        const p = pill.getBoundingClientRect();
        // What goes round the planet keeps out of the button's box (core/keepout): measured here with the rest, read in the frame.
        if (p.width > 0 && p.height > 0) { btn.l = p.left; btn.t = p.top; btn.r = p.right; btn.b = p.bottom; btn.on = true; }
        // The rocket and its tower stand on the pill's top edge (--rocket-stand-room, set by the stylesheet: the room above the pill they take) and are kept clear too.
        const room = parseFloat(getComputedStyle(pill).getPropertyValue('--rocket-stand-room')) || 0;
        // The far pad stands in part of that room, over the button's right half, and comes and goes: the moons keep clear of its place as they do of the button.
        padOn = btn.on && room > 0 && pageEnd.padKeep > 0;
        if (padOn) farPadPlace(btn, room, padFar, pageEnd.padKeep, padBox);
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
      // The track's end is brought up to date first: the rocket may have come or gone since the last layout or frame (`restsAt` reads what it sets, and
      // nothing lays the planet out again when it does). Left as it was, the first frame after the rocket came aimed at a track without the room over the
      // corner button, and how a flight went on from there hung on whether a layout had happened to fall in between.
      geo.end = Math.max(geo.top, Math.min(geo.bottom - geo.r * appr, restsAt()));
      // A page that cannot scroll has no position to show: where it is flown on all the same, the planet stands at a set height.
      if (cfg.short && !pageScrolls(sh, vh)) return Math.max(geo.top, Math.min(geo.end, vh * SHORT_AT));
      return geo.top + p * Math.max(0, geo.end - geo.top);
    };
    const easeOut = (k: number) => 1 - (1 - k) ** 3;
    const easeIn = (k: number) => k * k * k;
    const easeIO = (k: number) => k * k * (3 - 2 * k);
    // A moon on its orbit at phase `p` (core/moons moonSpot), as things stand this frame: window px, with the planet-relative world values the renderer gets.
    // `fit` is how much of its orbit each moon keeps beside the corner button: 1 nearly everywhere, less where the planet rests low (worked out in the frame).
    const mv: MoonView = { size: 92, orbitIn: 60, orbitOut: 92, tilt: 26, moonSize: 9, k: 0, gl: false, camD: CAM_D_FLAT, zp: 0, appr: 1, cx: 0, cy: 0, fit: MOONS.map(() => 1) };
    const moonsNow = () => {
      mv.size = cfg.size; mv.orbitIn = cfg.orbitIn; mv.orbitOut = cfg.orbitOut; mv.tilt = cfg.tilt; mv.moonSize = cfg.moonSize;
      mv.k = moonK; mv.gl = glOn; mv.camD = camDNow; mv.zp = zpNow; mv.appr = appr; mv.cx = pcx; mv.cy = pcy;
      return mv;
    };
    const moonPlace = (i: number, p: number, out: { x: number; y: number; r: number; z: number; wx: number; wy: number; wz: number; wr: number }) => { moonSpot(i, p, moonsNow(), out); };
    // The same with the planet settled at the end of its track, as near as it comes and with nothing swaying it: what the moons' orbits ease toward on the way there.
    const mvRest: MoonView = { ...mv, fit: MOONS.map(() => 1) };
    const moonsAtRest = () => {
      const a = cfg.appr ? Math.min(cfg.apprNear, Math.max(1, (0.15 * geo.cw) / cfg.size)) : 1, top = HEADROOM + geo.r * a;
      mvRest.size = cfg.size; mvRest.orbitIn = cfg.orbitIn; mvRest.orbitOut = cfg.orbitOut; mvRest.tilt = cfg.tilt; mvRest.moonSize = cfg.moonSize;
      mvRest.k = 1; mvRest.gl = glOn; mvRest.camD = camDNow; mvRest.zp = cfg.persp ? camDNow * (1 - 1 / a) : 0; mvRest.appr = a;
      mvRest.cx = geo.cx + (1 - a) * (cfg.size * cfg.show - geo.r); mvRest.cy = Math.max(top, Math.min(geo.bottom - geo.r * a, restsAt()));
      return mvRest;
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
          refreshPalette();
          warmShards();
          layout();
          schedule();
        }).catch(() => { glFailed = true; });
      }, 0));
    };
    // The palette follows the CSS tokens (accent, dark mode, the --target-band-* properties): re-resolved when their inputs change, and then eased to over
    // --target-ink-fade ms. The first, and one that comes while nothing of the 3D is on show, are taken at once.
    const refreshPalette = () => {
      if (!gl || !p3d) return;
      const cs = getComputedStyle(docEl);
      const key = ['--paper', '--ink', '--muted', '--accent', '--target-band-mix', '--target-band-light'].map((n) => cs.getPropertyValue(n)).join('|');
      if (key === glPalKey) return;
      glPalKey = key;
      const num = (n: string, d: number) => { const v = parseFloat(cs.getPropertyValue(n)); return Number.isFinite(v) ? v : d; };
      const mix = p3d.mixPalette, from = inkShown, to = p3d.resolvePalette(), ms = clamp(num('--target-ink-fade', 400), 0, 2000);
      const paint = (pal: Partial<Palette>) => { inkShown = pal; gl?.setPalette(pal); };
      cancelAnimationFrame(inkRaf); inkRaf = 0;
      if (!from || ms <= 0 || !(planetDrawn || scrollTarget.flying)) { paint(to); return; }
      const t0 = performance.now();
      const step = (t: number) => {
        const k = clamp((t - t0) / ms, 0, 1);
        paint(k < 1 ? mix(from, to, easeIO(k)) : to);
        inkRaf = k < 1 ? requestAnimationFrame(step) : 0;
      };
      inkRaf = requestAnimationFrame(step);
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
      if (!m || i >= world!.moons || (blasts[i] && moonGone(blasts[i]!, glT - blasts[i]!.t0 + tau))) { out.r = 0; return; } // a broken moon is nothing to avoid until it is back
      moonPlace(i, th[i]! + omega * kepler(i) * tau, mp);
      out.x = mp.x; out.y = mp.y; out.r = mp.r;
      out.z = glOn ? zpNow + mp.wz : 0; // world z (the planet's own depth is zpNow), the same axis as the 3D rocket's
    };

    // ---- clicked moons ----
    const lifeO = { s: 1, a: 1 }, flO = { k: 0, a: 0 }, shO: ShardNow = { x: 0, y: 0, z: 0, q: [0, 0, 0, 1], s: 0, a: 0 };
    /**
     * How much of its size a piece of a broken moon (or its flash, or a grain of its dust) is drawn at, `r` px in radius at (x, y, z) from the planet's middle (y up):
     * all of it but beside the corner button, where it passes behind: smaller as it nears, gone before it is there (core/keepout).
     */
    const beside = (x: number, y: number, z: number, r: number) => {
      const b = scrollTarget.button;
      if (!b.on) return 1;
      const f = camDNow / (camDNow - zpNow - z);
      return shy(pcx + x * f, pcy - y * f, r * f, b, b.clear, b.fade);
    };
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
        if (flashAt(b, age, flO, moonK)) { const o = i * 5; fx.flash[o] = b.ox; fx.flash[o + 1] = b.oy; fx.flash[o + 2] = b.oz; fx.flash[o + 3] = b.r * flO.k * beside(b.ox, b.oy, b.oz, b.r * flO.k); fx.flash[o + 4] = flO.a; }
        for (const sh of b.shards) {
          if (!shardAt(sh, age, shO, moonK)) continue;
          const o = fx.shardN++ * SHARD_STRIDE;
          fx.shards[o] = i; fx.shards[o + 1] = sh.k; fx.shards[o + 2] = shO.x; fx.shards[o + 3] = shO.y; fx.shards[o + 4] = shO.z;
          fx.shards[o + 5] = shO.q[0]; fx.shards[o + 6] = shO.q[1]; fx.shards[o + 7] = shO.q[2]; fx.shards[o + 8] = shO.q[3]; fx.shards[o + 9] = shO.s * beside(shO.x, shO.y, shO.z, shO.s); fx.shards[o + 10] = shO.a;
        }
        const da = dustAlpha(b, age, moonK);
        if (da > 0.003) {
          const loose = dustLoose(b, age);
          for (const g of b.dust) {
            moonPlace(i, th[i]! + dustOff(b, g, age), mo2); // the dust rides the orbit as it is drawn now: the same cap, tilt and approach as the moon
            const o = fx.dustN++ * DUST_STRIDE;
            fx.dust[o] = mo2.wx + g.jx * loose; fx.dust[o + 1] = -mo2.wy + g.jy * loose; fx.dust[o + 2] = mo2.wz + g.jz * loose;
            fx.dust[o + 3] = da * beside(fx.dust[o], fx.dust[o + 1]!, fx.dust[o + 2]!, DUST_R);
          }
        }
      }
      return any;
    };
    /** The moon under (x, y), if it can be broken: a generous disc (14 px at least) round its projected centre, never one hidden behind the planet's disc, never while a drag is on. */
    const pick = (x: number, y: number, slop: number) => {
      if (!glOn || moonK < 0.9 || scrollTarget.dragging || !scrollTarget.ready) return -1;
      let best = -1, bd = 1e9;
      for (let i = 0; i < MOONS.length; i++) {
        const s = scr[i]!;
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
        cursor.show(cur.x, cur.y, scr[aim]!.x, scr[aim]!.y, lock);
      }
    };
    const explode = (i: number) => {
      if (blasts[i] || !p3d || !glOn || i >= world!.moons) return;
      moonPlace(i, th[i]!, mp);
      const x = mp.wx, y = -mp.wy, z = mp.wz, r = mp.wr;
      const dtv = 0.05;
      moonPlace(i, th[i]! + omega * kepler(i) * dtv, mo2);   // its orbital velocity, world px/s
      const plan = p3d.shardPlan(MOONS[i]!.seed, cfg.blastN);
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
      moons: () => scr.map((s, i) => ({ x: s.x, y: s.y, r: s.r, wz: s.wz, ok: s.ok, fit: mv.fit[i] })), explode, reset: () => { for (let i = 0; i < blasts.length; i++) blasts[i] = null; }, pick: (x: number, y: number) => pick(x, y, 0), aim: () => aim,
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

    // Dev hook for the worlds: which planet is drawn, which the page asks for, and where a change of planet stands (leaving, coming, how far it has come).
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __world?: unknown }).__world = () => ({ now: world!.name, to: worlds[worldTo]!.name, roll: world!.roll, leaving: swap, coming: worldIn, near: nearK, moons: world!.moons, set: { ...worldSet } });
    // Dev hook for the worlds' acts: where the act stands and what the quiet says; `true` starts this world's now, whatever is going on (the switch still holds).
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __worldact?: unknown }).__worldact = (start = false) => {
      if (start && world!.act && acts) { Object.assign(act, { kind: world!.act, s: 0, off: -1, had: lull.flight, forced: true }); }
      return { ...act, act: world!.act ?? null, world: world!.name, since: lull.since, ahead: lull.ahead, flight: lull.flight };
    };

    // ---- section marks ----
    // Measured and written with the layout (resize, page change, the body's size, the pill, the host's event): the headings' places are read first, then the
    // dashes are written, and only where one has moved. The scroll event keeps the current one and, in the hand, the label; the frame does neither.
    const marksEl = marksRef.current, labelEl = labelRef.current;
    // The dashes stand in one of two layers, each with a tick of its own. Only one is on show. When the track changes under marks standing at rest, the new
    // places are written into the other layer and the stylesheet fades the two across, so no dash jumps; until then the second layer is empty.
    const faces = [0, 1].map((i) => {
      const el = document.createElement('div'), tick = document.createElement('div');
      el.className = 'scroll-target__face'; tick.className = 'scroll-target__tick';
      if (!i) el.setAttribute('data-on', '');
      el.appendChild(tick); marksEl?.appendChild(el);
      return { el, tick, els: [] as HTMLElement[] };
    });
    const mk = {
      /** 0 none, 1 dashes, 2 dashes and the label in the hand; the dash's length, px; how far below the window's top a heading counts as reached, px. */
      mode: 0, len: 10, lead: 0,
      /** The headings read, where each reaches the window's top (px of scroll), and how far the page scrolls. */
      heads: [] as Element[], at: [] as number[], max: 1,
      /** The dashes: the heading each stands for, its height and its element; `dashOf[i]` is the dash heading i falls under. */
      dash: [] as MarkDash[], els: faces[0]!.els, dashOf: [] as number[],
      /** The heading and the dash the reader is at (-1: above the first), and what was last written. */
      now: -1, lit: -1, key: '', room: -1,
      /** At rest: the switch (--target-marks-rest, where there are marks at all), what data-rest says now ('' for no attribute), the tick's height as written, and the layer in use. */
      rest: false, said: '', tickY: NaN, face: 0,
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
    /**
     * The ship home on a scrolled page: the marks stay (data-rest: the stylesheet shows them with no planet out) and the tick stands where the planet's
     * centre would, by the planet's own progress-to-height rule. Written on the scroll event and with the layout, and only when it changes.
     */
    const markRest = () => {
      if (!marksEl) return;
      const on = markRests(mk.rest, scrollY), say = !mk.rest ? '' : on ? '1' : '0';
      if (say !== mk.said) { mk.said = say; if (say) marksEl.dataset.rest = say; else marksEl.removeAttribute('data-rest'); }
      if (!on) return;
      const y = Math.round(markTick(scrollY, mk.max, mk.track)); // (whole px, as the dashes are)
      if (y !== mk.tickY) { mk.tickY = y; faces[mk.face]!.tick.style.transform = `translateY(${y}px)`; }
    };
    /** The section the reader is in: its dash is the dark one, and the label names it. Writes only when it changes. */
    const markScroll = () => {
      if (!mk.at.length && !mk.rest) return;
      // (where the planet's track ends can change with no layout: the rocket comes in late with its orbit's measure, or leaves. The dashes are laid again
      // then, and marks standing at rest cross over to their new places.)
      if (restsAt() !== mk.track.rest) { layMarks(); return; }
      const now = markNow(mk.at, scrollY, mk.max, mk.lead);
      if (now !== mk.now) {
        mk.now = now;
        const lit = now < 0 ? -1 : mk.dashOf[now];
        if (lit !== mk.lit) { mk.els[mk.lit]?.removeAttribute('data-now'); mk.els[lit!]?.setAttribute('data-now', ''); mk.lit = lit!; }
        // (the name goes in an attribute the stylesheet draws, not in a text node: the star field keeps clear of the page's text, and this is not the page's text)
        if (labelEl && mk.mode === 2) {
          const name = markName(now);
          if (labelEl.dataset.name !== name) labelEl.dataset.name = name;
          labelEl.dataset.on = name ? '1' : '0';
        }
      }
      if (scrollTarget.dragging) placeLabel();
      markRest();
    };
    const layMarks = () => {
      if (!marksEl || !labelEl) return;
      mk.lays++;
      const was = mk.track.rest;
      // Reads first: the tuned values, how far the page scrolls, and each heading's place on it.
      const cs = getComputedStyle(docEl);
      const m = parseFloat(cs.getPropertyValue('--target-marks')), l = parseFloat(cs.getPropertyValue('--target-mark-len')), ld = parseFloat(cs.getPropertyValue('--target-mark-lead'));
      const rs = parseFloat(cs.getPropertyValue('--target-marks-rest'));
      const sel = marksSel.current, max = docEl.scrollHeight - innerHeight;
      mk.mode = !sel || !mq.matches || max <= 4 ? 0 : Number.isFinite(m) ? clamp(Math.round(m), 0, 2) : 2;
      mk.rest = mk.mode > 0 && (Number.isFinite(rs) ? rs >= 0.5 : true);
      mk.len = Number.isFinite(l) ? clamp(l, 2, 40) : 10;
      mk.max = Math.max(1, max);
      const heads: Element[] = [], at: number[] = [];
      if (mk.mode) {
        let found: Element[] = [];
        try { found = Array.from(document.querySelectorAll(sel)); } catch { /* a selector the browser cannot read: no marks */ }
        // (each heading's place in the flow of the page: a sticky one is not read where it is held, and one in a fixed box is not read at all: marksRead)
        for (const r of readMarks(found, scrollY, docEl)) { heads.push(r.el); at.push(r.at); }
      }
      mk.heads = heads; mk.at = at;
      mk.track.r = geo.r; mk.track.bottom = geo.bottom; mk.track.rest = restsAt(); mk.track.appr = !!cfg.appr; mk.track.far = cfg.apprFar; mk.track.near = cfg.apprNear; mk.track.curve = cfg.apprCurve;
      mk.track.cap = Math.max(1, (0.15 * geo.cw) / cfg.size);
      mk.dash = markHeights(at, mk.max, mk.track);
      mk.lead = markLead(Number.isFinite(ld) ? clamp(ld, 0, 0.5) : 0.25, innerHeight, mk.max, mk.track);
      // Writes: only when a dash has moved, come or gone.
      let key = `${mk.mode}|${mk.len}`;
      for (const d of mk.dash) key += `|${d.i}:${Math.round(d.y)}`;
      // (the track ends somewhere else under marks on show at rest: the other layer takes the new places, tick and all, and comes up as this one goes)
      if (mk.said === '1' && mk.track.rest !== was) {
        faces[mk.face]!.el.removeAttribute('data-on');
        mk.face ^= 1; mk.els = faces[mk.face]!.els; mk.tickY = NaN; mk.key = '';
        faces[mk.face]!.el.setAttribute('data-on', '');
      }
      if (key !== mk.key) {
        mk.key = key;
        marksEl.dataset.marks = String(mk.mode);
        marksEl.style.setProperty('--mark-len', `${mk.len}px`);
        for (let k = 0; k < mk.dash.length; k++) {
          let el = mk.els[k];
          if (!el) { el = mk.els[k] = document.createElement('div'); el.className = 'scroll-target__mark'; faces[mk.face]!.el.appendChild(el); }
          el.hidden = false;
          el.style.top = `${Math.round(mk.dash[k]!.y)}px`; // (whole px: every dash is drawn alike)
          el.removeAttribute('data-now');
        }
        for (let k = mk.dash.length; k < mk.els.length; k++) mk.els[k]!.hidden = true;
        mk.lit = -1;
      }
      // (a dash's name follows its heading's words, which can change with the dash where it was: written whenever it differs, not only when a dash moves)
      for (let k = 0; k < mk.dash.length; k++) { const name = markName(mk.dash[k]!.i); if (mk.els[k]!.title !== name) mk.els[k]!.title = name; }
      mk.dashOf.length = 0;
      for (let i = 0, k = -1; i < at.length; i++) { while (k + 1 < mk.dash.length && mk.dash[k + 1]!.from <= i) k++; mk.dashOf.push(k); }
      mk.now = -2; // (looked up again against the new places)
      if (mk.mode < 2) { labelEl.dataset.on = '0'; labelEl.dataset.name = ''; }
      if (at.length) markScroll(); else { mk.now = -1; labelEl.dataset.on = '0'; markRest(); }
    };
    /**
     * A click on a dash takes the reader to its heading: to the place the dash was measured for (the heading's own scroll-margin is in it), less the page's own
     * scroll-padding, which is where a jump to a heading in the flow stops. Not to the heading as it is drawn now: a sticky one is drawn where it is held.
     */
    const onMarkClick = (e: MouseEvent) => {
      const d = mk.dash[mk.els.indexOf(e.target as HTMLElement)];
      if (d && d.i < mk.at.length) scrollTo({ top: Math.max(0, mk.at[d.i]! - (parseFloat(getComputedStyle(docEl).scrollPaddingTop) || 0)), behavior: 'smooth' });
    };
    /** The planet has just been taken in the hand: the label comes up where the planet is. */
    const onMarkGrab = () => { if (scrollTarget.dragging) placeLabel(); };
    // Dev hook for checks: the dashes as laid out, the section the reader is in, where the planet is drawn, and the marks at rest (the switch, what
    // data-rest says, the tick's height and the layer in use).
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __marks?: unknown }).__marks = () => ({
      mode: mk.mode, len: mk.len, lead: mk.lead, lays: mk.lays, heads: mk.at.length, now: mk.now, lit: mk.lit, name: markName(mk.now), scrollMax: mk.max,
      rest: mk.rest, said: mk.said, tick: mk.tickY, face: mk.face, trackRest: mk.track.rest,
      dashes: mk.dash.map((d) => ({ i: d.i, from: d.from, p: d.p, y: d.y, at: mk.at[d.i], name: markName(d.i) })), planetY: scrollTarget.pos.cy,
    });

    // Its own clock, slowed with the rocket's by the debug time scale (window.__rocketTimeScale), so frames can be held for captures.
    let clock = 0, ranAt = 0; // (ranAt: the time of the last frame this loop had, core/frames)
    const tick = (frameT: number) => {
      raf = 0;
      ranAt = frameT;
      const k = (window as unknown as { __rocketTimeScale?: number }).__rocketTimeScale;
      clock += Math.max(0, frameT - last) * (typeof k === 'number' && k > 0 ? k : 1);
      const now = clock;
      const dt = clamp((frameT - last) / 1000 * (typeof k === 'number' && k > 0 ? k : 1), 0, 1 / 20);
      last = frameT;
      scrollTarget.on = mq.matches;
      const scrolls = pageScrolls(docEl.scrollHeight, innerHeight), can = mq.matches && pageFlies(docEl.scrollHeight, innerHeight, cfg.short);
      scrollTarget.shown = can;
      // (a page that shrank to the window's size under a drag: there is nothing left to drag, and the planet goes to its set height)
      if (cfg.short && !scrolls && scrollTarget.dragging) { scrollTarget.dragging = false; docEl.removeAttribute('data-target-drag'); }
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
      const sh0 = docEl.scrollHeight, pRaw = cfg.short && !scrolls ? 0 : clamp(scrollY / Math.max(1, sh0 - innerHeight), 0, 1); // (no range: as at the top)
      // With the approach on, the planet stays at the bottom of the page (its closest point) whether or not the rocket is out.
      const want = (scrollTarget.flying || (cfg.appr && !scrollTarget.arcs && pRaw >= 0.985)) && can && !swap ? 1 : 0;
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
      // Another page's planet. Out of sight, it is that one from now on. On show and settled it must leave first (`swap` holds `want` down, above, so it goes
      // as it does when a flight ends); the frame it is gone the values change, and with a ship still out the new one sets off from far away at once.
      if (worlds[worldTo] !== world) {
        if (!can || slide <= 0.001) {
          world = worlds[worldTo]; readCfg();
          act.s = -1; act.k = 0; // (an act of the other world's ends with it, out of sight)
          if (swap && scrollTarget.arcs && scrollTarget.flying && can) { slide = slideTo = 1; nearK = 0; inK = 0; worldIn = true; }
          swap = false;
        } else if (!swap && slideTo === 1 && nearK === 1) swap = true;
      } else swap = false;
      // (its own, slower pace, eased at both ends, in place of the quick rise above. A ship that heads home meanwhile takes it back the way it came, and one
      // that sets out again brings it on from where it then is: `inK` is kept as the way that gives the size it has)
      if (worldIn) {
        if (scrollTarget.flying && slideTo === 1) { inK = Math.min(1, inK + dt / WORLD_IN); nearK = inK < 1 ? easeIO(inK) : 1; }
        else inK = 0.5 - Math.sin(Math.asin(1 - 2 * clamp(nearK, 0, 1)) / 3);
        if (nearK === 1 || slide <= 0.001) worldIn = false;
      }
      // how far what goes round it has been gathered in for its leaving (0: not at all); what a flight left out stays tucked in behind a new page's planet
      // until that is half way up, and comes out with its moons
      const gather = leaving ? easeIO(clamp((1 - nearK) / LEAVE_GATHER, 0, 1)) : worldIn ? 1 - easeIO(clamp(nearK * 2 - 1, 0, 1)) : 0;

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
      // The world's own act: begun on a quiet lap with the planet standing and the page still, never under a motion trace.
      worldActStep(act, dt, world!.act, acts && glOn && scrollTarget.flying && slideTo === 1 && nearK === 1 && !leaving && !swap && !blasts[0] && !blasts[1] && (extrasOn() || act.forced),
        scrollV < 5 && !scrollTarget.dragging && (world!.act !== 'tip' || !cfg.tiltOn || wobbleOpen(glT - act.lag)), lull.flight, lull.since, lull.ahead, lull.hull);
      lull.act = worldActHold(lull.act, act.s >= 0, dt);
      const storm = act.s >= 0 && act.kind === 'storm' ? STORM * act.k * cfg.churn : 0;
      zoneAPos = (zoneAPos + spinV * dt * (1 + ZONE_A * cfg.churn) + storm * ZONE_A * dt + PERIOD * 4) % PERIOD;
      zoneBPos = (zoneBPos + spinV * dt * (1 + ZONE_B * cfg.churn) + storm * ZONE_B * dt + PERIOD * 4) % PERIOD;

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
      for (let i = 0; i < MOONS.length; i++) th[i] = (th[i]! + omega * kepler(i) * dt) % (Math.PI * 2);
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
      // (with no scroll range the planet is no scrollbar: no grab cursor and no drag, though its moons and what goes round it are as ever)
      node.dataset.grab = scrollTarget.ready && scrolls ? '1' : '0';
      // The rocket chases the planet as drawn: its height, and a lane just short of its limb.
      scrollTarget.y = cy + CHASE_DY * geo.r * sc;
      scrollTarget.left = geo.cx + dx - geo.r * sc - GAP + 4;
      scrollTarget.pos.cx = geo.cx + dx; scrollTarget.pos.cy = cy; scrollTarget.pos.r = geo.r * sc;
      // On its way in or out (core/arc): small, over toward the top right corner, out of sight at the far end.
      const off = leaving && nearK < 1 ? planetLeave(nearK, cy, geo.r * sc) : null;
      const way = off ?? planetWay(nearK, cy, scrollTarget.low), vis = nearK === 1 ? 1 : off ? off.size : planetSize(nearK), farX = nearK < 0.004 ? 400 : way.x, farY = way.y;
      if (vis !== 1) { if (cfg.persp) zpNow = camDNow * (1 - 1 / (sc * vis)); else RwNow = geo.r * sc * vis; }
      pcx = geo.cx + dx + (1 - slide) * geo.slideD + farX; pcy = cy + farY;
      // Beside the corner button a moon's orbit is drawn in toward the planet, as far as it takes for the whole of it to stay clear (core/moons moonEase): it
      // follows the planet's place evenly, and next to nothing is worked out while the planet is far above the button, which is nearly always.
      const btn = scrollTarget.button, fits = shown && btn.on && moonK >= 0.002;
      if (fits) { moonsNow(); moonsAtRest(); }
      for (let i = 0; i < MOONS.length; i++) {
        let f = fits && i < world!.moons ? moonEase(i, mv, mvRest, btn, btn.clear, btn.lead) : 1; // (a world with one moon has one orbit to fit)
        if (padOn && fits && i < world!.moons) f = Math.min(f, moonEase(i, mv, mvRest, padBox, btn.clear, btn.lead));
        mv.fit[i] = f;
      }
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
          for (let i = 0; i < world!.moons; i++) {
            if (moonK < 0.002) break;
            moonPlace(i, th[i]!, mp);
            glMoons[i]!.x = mp.wx; glMoons[i]!.y = mp.wy; glMoons[i]!.z = mp.wz; glMoons[i]!.r = mp.wr;
            const q = scr[i]!; q.x = mp.x; q.y = mp.y; q.r = mp.r; q.wz = mp.wz; q.ok = true;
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
            moons: glMoonsFor[world!.moons - 1]!, moonsOn: moonK >= 0.002, light: cfg.light, ringTilt: cfg.ringTilt, ringContrast: cfg.ringContrast, steps: cfg.toon,
            tiltOn: !!cfg.tiltOn, termOn: !!cfg.termOn, shadowOn: !!cfg.shadowOn, limbOn: !!cfg.limbOn, glintOn: !!cfg.glintOn, t: glT,
            fx: broken ? fx : undefined,
            dayLight: dayDeg, ringShade: dayRing, pale: DAY_PALE * dayMorn, soft: daySoftK * dayMorn, lift: dayLiftK * dayLift(dayDeg, sky.day, dayFloor),
            moonCast: sky.moonShadow, echo: sky.echo, dayEdge: pageEnd.dayEdge, moonNight: pageEnd.moonNight,
            line: lineWork.line, ringSolid: lineWork.ringSolid, ringOverMoon: lineWork.ringOverMoon, shadowSoft, poleTrue,
            world,
            acting: act.s >= 0, tip: act.kind === 'tip' ? act.k : 0, wobbleLag: act.lag,
            sweep: act.kind === 'sweep' ? act.k : 0, sweepAt: act.s / WORLD_ACT_S.sweep,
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
          const el = moonEls[i]!;
          if (moonK < 0.002 || i >= world!.moons) { el.style.visibility = 'hidden'; continue; }
          moonPlace(i, th[i]!, mp);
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
    // (in a frame the rocket's loop shares, this one comes after it, whichever of the two a scroll woke first: core/frames)
    const unfollow = shipFrames.follow(() => { raf = askAgain(raf, tick); }, () => ranAt);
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
    // (nor where the planet does not fly at all: the timer is there only while it does)
    // A change of the host's colours is no event either: their few properties are compared on a slow beat of their own, under the same rules.
    let quick = () => {}, inkBeat = () => {};
    const liftWatch = () => {
      quick(); inkBeat();
      quick = mq.matches ? quietTicker(liftCheck, 100, document, matchMedia('(prefers-reduced-motion: reduce)'), liftCheck) : () => {};
      inkBeat = mq.matches ? quietTicker(refreshPalette, 400, document, matchMedia('(prefers-reduced-motion: reduce)'), () => {}) : () => {};
    };
    liftWatch();
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', relayout);
    mq.addEventListener('change', relayout);
    mq.addEventListener('change', liftWatch);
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
    // Only where the planet flies (TARGET_MQ: wide, hover, no reduced motion) and from 768 px, whatever --rocket-minw says: a phone, a narrow window or a
    // reduced-motion visitor never downloads it or opens a WebGL context for it.
    let stars: { dispose(): void } | null = null, starsQueued = false;
    const wantStars = () => {
      if (stars || starsQueued || dead || !mq.matches || innerWidth < NARROW) return;
      starsQueued = true;
      requestAnimationFrame(() => setTimeout(() => {
        if (dead) return;
        import('./starfield3d').then((m) => { if (!dead) stars = m.mountStarfield(host.current.ignore); }).catch(() => {});
      }, 0));
    };
    wantStars();
    mq.addEventListener('change', wantStars);
    addEventListener('resize', wantStars);
    return () => {
      update.current = null;
      dead = true;
      unfollow();
      removeEventListener('scroll', markScroll);
      hit.removeEventListener('pointerdown', onMarkGrab);
      marksEl?.removeEventListener('click', onMarkClick);
      marksEl?.replaceChildren(); marksEl?.removeAttribute('data-rest');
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
      delete (window as unknown as { __world?: unknown }).__world;
      delete (window as unknown as { __worldact?: unknown }).__worldact;
      stars?.dispose(); stars = null;
      gl?.dispose(); gl = null; scrollTarget.gl = null;
      scrollTarget.on = false; scrollTarget.shown = false; scrollTarget.holds = false; scrollTarget.ready = false; scrollTarget.dragging = false; scrollTarget.moonN = 0; scrollTarget.button.on = false;
      ro.disconnect();
      bodyMo.disconnect(); pillMo.disconnect(); pillRo.disconnect();
      pillEl?.removeEventListener('transitionend', onPillGlide); pillEl?.removeEventListener('transitioncancel', onPillGlide);
      if (resnap) removeEventListener(resnap, relayout);
      quick(); inkBeat();
      cancelAnimationFrame(raf); cancelAnimationFrame(inkRaf);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', relayout);
      mq.removeEventListener('change', relayout);
      mq.removeEventListener('change', liftWatch);
      mq.removeEventListener('change', wantStars);
      removeEventListener('resize', wantStars);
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
