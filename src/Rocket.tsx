/// <reference path="./env.d.ts" />
'use client';

import { type Ref, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { RocketFlame, RocketHalo, RocketPlasma, RocketRollBody } from './RocketArt';
import { scrollTarget } from './ScrollTarget';
import type { RocketAnchors } from './anchors';
import { eventFlight, heldHome, homeOwed, shipWhole } from './core/asks';
import { shipFrames } from './core/frames';
import { createGeometry } from './core/geometry';
import { QUIET_MS, orbitDrop, orbitSettled, orbitTurning } from './core/orbit';
import { clamp } from './core/math';
import { pageFlies } from './core/tune';
import { GROUNDED, GROUND_SETTLE, groundedHolds, groundedHome, orGrounded } from './grounded';
import { mayLand, mayLaunch } from './core/pad';
import { createPhysics } from './core/physics';
import { createCount, createMind, createShip, createVapor, createWorld } from './core/state';
import { lastTurn } from './core/swarm';
import { createAlien } from './flight/alien';
import { BoosterAlone, BoosterRide, BoosterRim, createBooster } from './flight/booster';
import { arcLow, arcPlanet } from './core/arc';
import { createAtmos } from './flight/atmos';
import { createPadDepth } from './flight/padDepth';
import { createCountdown } from './flight/countdown';
import { createCrew } from './flight/crew';
import { createDraw } from './flight/draw';
import { createFlight } from './flight/flight';
import { createInput } from './flight/input';
import { createPage } from './flight/page';
import { endTouches, stepTouches } from './flight/touches';
import { LOST_MS, createSats } from './flight/sats';
import { PUFFS, createParticles } from './flight/particles';
import { primePaints } from './flight/prime';
import { type Dbg, type Moment, type Rig, type RocketEvent, type RocketHandle, type RocketPhase, momentNamed, momentOf } from './flight/rig';
import { Sea, createSea } from './flight/sea';
import { createSections } from './flight/sections';
import { createVaporFx } from './flight/vapor';
import { register } from './remote';
import { type PadHost, createPadHost } from './stage/padHost';

export type { RocketAnchors };
export type { RocketCue, RocketEvent, RocketEventName, RocketHandle, RocketPhase } from './flight/rig';
export { ROCKET_CUES, ROCKET_EVENTS } from './flight/rig';

const REDUCED = '(prefers-reduced-motion: reduce)';
/** With no rocket there is no orbit for the planet's track to keep clear of the button (ScrollTarget `drop`). */
const noDrop = (_r: number) => 0;
/** The flights on the page, the latest last, each by what says its marks on <html> again: one is what the page is meant for, and two overlap only for a moment. */
const flightsUp: (() => void)[] = [];

/**
 * A launcher button's rocket. At rest it is the pill's icon (the pill is its landing pad). Scroll and it lifts off from the pad, climbs
 * the window's right edge, just left of the scrollbar, and chases the scrollbar's thumb on a loose spring, never quite catching it.
 * Two regimes, blended by where it is between the thumb and the pad: around the thumb is SPACE (no gravity, no drag: momentum carries,
 * RCS puffs are tiny and vanish, the plume is wide and faint, no smoke); near the pad is EARTH (gravity, drag, lingering smoke, a tight
 * bright plume, coughs). The main engine only pushes along the body (it stays nose-up); small RCS thrusters at the nose and tail
 * translate it without turning. When the page has stood still a good while it hangs near the thumb, drifting, then comes home like
 * Starship: belly-flop, plasma along the underside, a late violent flip and landing burn, a small bounce, and it is the icon again.
 * It is shy of the pointer (RCS jinks), flinches on the pad, and does a manoeuvre when clicked in flight. One rAF loop, only while it moves.
 * It flies at any window width from the breakpoint up (even over content); below it, or under reduced motion, it is the icon alone.
 */
export function Rocket({ open, pill, arrived, pathname, anchors, onMount, pad, onEvent, grounded = false, ref }: {
  /** Whatever the pill opens is open: the rocket is home. */
  open: boolean;
  /** The pill has grown round the glyph. */
  pill: boolean;
  /** The resting icon is on its pad. */
  arrived: boolean;
  /** The current route: a change of page re-targets the flight, it does not land it. */
  pathname: string;
  anchors: RocketAnchors;
  onMount?: () => void;
  /** The pad's sequencer, where the host put a booster on the pad (stage/padStage). Without one the rocket stands on the button alone. */
  pad?: PadHost;
  /** Told of each public moment of a flight (flight/rig `ROCKET_EVENTS`; experimental), just after the frame it happened in. The window event `rocket:event` carries the same. */
  onEvent?: (e: RocketEvent) => void;
  /**
   * The reader's own switch: a ship that is out flies home at its own pace and no scroll calls it back; once it is down and the pad is quiet the page is as
   * under reduced motion (the native scrollbar, no planet or stars, the stack standing still, no timer), marked `html[data-rocket-grounded]`. Off again, the
   * next scroll launches. Nothing is stored: keeping the reader's choice is the host's. A host that keeps it may set that mark on <html> itself before the
   * flight is up, so the page is so from its first paint: the flight takes the mark for its own when it comes up with `grounded` on.
   */
  grounded?: boolean;
  /** `launch()`, `home()` and `cue(name)` (experimental). The `./remote` entry asks the same of the mounted flight, with no ref. */
  ref?: Ref<RocketHandle>;
}) {
  const layer = useRef<HTMLDivElement>(null);
  // The barge's sea lies under the flight's own layer: it has a layer of its own, there only while there is a sea.
  const [sea] = useState(createSea);
  const rocket = useRef<HTMLDivElement>(null);
  const flame = useRef<SVGGElement>(null);
  const plasma = useRef<SVGGElement>(null);
  const hull = useRef<SVGGElement>(null);
  const splash = useRef<HTMLDivElement>(null);
  const clip = useRef<HTMLDivElement>(null);
  const puffEls = useRef<Array<HTMLSpanElement | null>>([]);
  const openRef = useRef(open);
  // The rocket is up from the start; the pill (fuelling, the countdown, the catch tower, the flame fan along its top) only once it has grown, and the rocket
  // flies only once it has rolled onto its pad. Both are mirrored here for the loop, and padSync re-measures when either changes.
  const pillRef = useRef(pill);
  const arrivedRef = useRef(arrived);
  const padSync = useRef<(() => void) | null>(null);
  const halt = useRef<(() => void) | null>(null);
  const groundedRef = useRef(grounded);
  const ground = useRef<(() => void) | null>(null);
  const routed = useRef<(() => void) | null>(null);
  const cued = useRef<(() => void) | null>(null);
  // What the host asks through the ref goes to the flight once it is up (before then, and where it never flies, each answers false).
  const asks = useRef<RocketHandle | null>(null);
  // The one handle, for the ref and for the `./remote` entry alike.
  // (a host may call from inside a frame callback of its own: a start there takes no other loop's frame back, core/frames)
  const [handle] = useState((): RocketHandle => ({
    launch: () => shipFrames.fromHost(() => asks.current?.launch() ?? false),
    home: () => shipFrames.fromHost(() => asks.current?.home() ?? false),
    cue: (name) => shipFrames.fromHost(() => asks.current?.cue(name) ?? false),
  }));
  useImperativeHandle(ref, () => handle, [handle]);
  const at = useRef(anchors);
  const padRef = useRef(pad);
  const [hasBooster] = useState(() => !!pad?.s.booster);
  const rim = useRef<SVGGElement>(null), ride = useRef<SVGGElement>(null), rideFlame = useRef<SVGGElement>(null), alone = useRef<HTMLDivElement>(null), aloneFlame = useRef<SVGGElement>(null);
  const boostRefs = { halo: rim, stack: ride, flame: rideFlame, fall: alone, fallFlame: aloneFlame };
  const lastPath = useRef(pathname);
  // The section cues are told of a page change as soon as the new page is in the document, ahead of their own report of what was added to it.
  const cuePath = useRef(pathname);
  useLayoutEffect(() => {
    if (cuePath.current === pathname) return;
    cuePath.current = pathname;
    cued.current?.();
  }, [pathname]);
  // A client-side page change is more activity, never a reason to land: the rocket (this same instance) carries on and re-targets the new page's thumb.
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    routed.current?.();
  }, [pathname]);

  useEffect(() => {
    openRef.current = open;
    if (open) halt.current?.();
  }, [open]);
  useEffect(() => {
    pillRef.current = pill; arrivedRef.current = arrived;
    padSync.current?.();
  }, [pill, arrived]);
  useEffect(() => {
    groundedRef.current = grounded;
    ground.current?.();
  }, [grounded]);

  // The parent's `onMount` is a new function each render; read fresh, it is not a dependency, so the rocket below is built
  // once and never rebuilt (listeners, rAF, flight state) when the parent re-renders.
  const mounted = useEffectEvent(() => { onMount?.(); });
  const heard = useEffectEvent((e: RocketEvent) => { onEvent?.(e); });
  useEffect(() => {
    const layerEl = layer.current, rocketEl = rocket.current, flameEl = flame.current, plasmaEl = plasma.current, splashEl = splash.current, clipEl = clip.current, hullEl = hull.current;
    if (!layerEl || !rocketEl || !flameEl || !plasmaEl || !splashEl || !clipEl || !hullEl) return;
    const docEl = document.documentElement;
    // What keeps it on the pad. `cannot`: reduced motion (or the grounded mark, which stands for it) or a touch screen. `blocked` (the rig's): that, or
    // grounded with the ship home, before the mark is set. A grounded ship that is out is not blocked: its flight home is flown like any other.
    const calm = orGrounded(matchMedia(REDUCED), docEl);
    const cannot = () => calm.matches || matchMedia('(hover: none)').matches;
    const blocked = () => cannot() || (groundedRef.current && ship.phase === 'pad');
    const dbg = window as unknown as Dbg;

    // A clock that dev checks can slow down (window.__rocketTimeScale), so a 300ms flip can be photographed.
    const time = { clock: 0 };
    let realPrev = performance.now();
    const now = () => {
      const r = performance.now();
      const k = dbg.__rocketTimeScale;
      time.clock += (r - realPrev) * (typeof k === 'number' && k > 0 ? k : 1);
      realPrev = r;
      return time.clock;
    };
    // The one teller of the public moments (flight/rig): the phase goes on <html>, the moment to the host's `onEvent` and to the window as `rocket:event`.
    // It is called at a moment, never by the frame, and the host hears of it once the frame's own work is done, so nothing of the host's runs inside the flight.
    let flights = 0, phase: RocketPhase = 'pad', live = true;
    const say = (m: Moment) => {
      if (m.phase && m.phase !== phase) docEl.dataset.rocketPhase = phase = m.phase;
      sections.told(m.name, phase);
      if (!m.name) return;
      if (m.name === 'liftoff') flights++;
      // (the clock as it stands at this moment, read without moving it: a moment told on the pad, with the frame loop at rest, is not given the last frame's time)
      const k = dbg.__rocketTimeScale;
      const e: RocketEvent = { name: m.name, flight: eventFlight(m.name, flights), phase, t: Math.round(time.clock + (performance.now() - realPrev) * (typeof k === 'number' && k > 0 ? k : 1)) };
      if (m.detail) e.detail = m.detail;
      queueMicrotask(() => { if (live) { dispatchEvent(new CustomEvent('rocket:event', { detail: e })); heard(e); } });
    };
    const mlog: { clock: number; wall: number; ev: string }[] = [];
    const logEv = (t: number, ev: string) => { mlog.push({ clock: Math.round(t), wall: Math.round(performance.now()), ev }); if (mlog.length > 200) mlog.shift(); const m = momentOf(ev); if (m) say(m); };

    const ship = createShip(), world = createWorld(innerHeight, docEl.clientWidth, docEl.scrollHeight), mind = createMind(), vap = createVapor(), cnt = createCount();
    const loop = { last: 0, raf: 0 };
    // The headings and sections the host marked `data-rocket-cue` (flight/sections): each asks for its act through the ref's own handle, as the reader reaches it.
    const sections = createSections({
      off: () => cannot() || groundedRef.current,
      // (read as it stands, not from `world.tune`: that is read again only while the flight's loop runs)
      switchedOff: () => parseFloat(getComputedStyle(docEl).getPropertyValue('--rocket-section-cues')) < 0.5,
      page: () => cuePath.current,
      ask: (cue) => handle.cue(cue),
      tell: (name) => say({ name: 'section', phase: null, detail: name }),
    });
    // The pad sequencer (core/pad.ts) is the only writer of the catch tower. With a booster it is the host's, already under way
    // (stage/padStage draws it); without one it is made here and runs the tower alone (RocketArt CatchTower, the stylesheet).
    const seq = padRef.current ?? createPadHost({ root: docEl, booster: false });
    seq.attach({ log: (ev) => logEv(time.clock, ev), timeScale: () => { const k = dbg.__rocketTimeScale; return typeof k === 'number' && k > 0 ? k : 1; } });

    const boost = rim.current && ride.current && rideFlame.current && alone.current && aloneFlame.current
      ? { halo: rim.current, stack: ride.current, flame: rideFlame.current, fall: alone.current, fallFlame: aloneFlame.current } : null;
    sea.use(now);
    // A flight home the host asked for while the booster was still up (when, on the flight's clock; -1: none).
    let homeHeld = -1;
    // The ship is whole: not lost, and not struck and turning before it comes apart (core/asks). Only a whole ship is called home.
    const whole = () => shipWhole(ship.lostT, lastTurn.ms);
    // The parts, each built on the ones before it (they reach the later ones through the rig).
    const rig = {
      els: { layerEl, rocketEl, flameEl, plasmaEl, splashEl, clipEl, hullEl, boost, puffEls: puffEls.current },
      docEl, at, openRef, pillRef, arrivedRef, blocked, dbg, time, now, logEv, tell: (name) => say(momentNamed(name)), cues: {}, ship, world, mind, vap, cnt, loop, seq, sea, start: () => start(),
      homeOwed: () => homeOwed(ship.landWanted, homeHeld >= 0, groundedRef.current, ship.phase !== 'pad'),
    } as Rig;
    const geo = (rig.geo = createGeometry({ ship, world, sky: scrollTarget, booster: () => seq.s.booster, stacked: () => seq.s.stacked }));
    const fx = (rig.fx = createParticles(rig));
    const vapor = (rig.vapor = createVaporFx(rig));
    const draw = (rig.draw = createDraw(rig));
    const page = (rig.page = createPage(rig));
    const phys = (rig.phys = createPhysics({ ship, world, mind, sky: scrollTarget, geo, time, now, seq, burst: fx.burst }));
    const count = (rig.count = createCountdown(rig));
    const flight = (rig.flight = createFlight(rig));
    const booster = (rig.booster = createBooster(rig));
    // (what a flight leaves round the planet, and the sky, go as after any flight, grounded or not; and a grounded reader's scroll reaches no flight, in the air either)
    const leaving = { ...rig, blocked: cannot };
    const crew = createCrew(rig), sats = createSats(leaving), alien = createAlien(leaving, sats);
    const input = createInput({ ...rig, blocked: () => cannot() || groundedRef.current });
    routed.current = () => { input.navigated('route'); };
    cued.current = sections.look;

    const { puffs, anyPuff, renderPuffs } = fx;
    const { pillDist, earthOf, parkY, sPad } = geo;
    const { XF } = phys;
    const { fueling, setShiver, framePad, vaporLive } = vapor;
    const { drop3d, art } = draw;
    const { measure, thumb, MEASURE_MS } = page;
    const { cdCancel, cdTick, preTick, preStart, towerShown } = count;
    const { frameChase, frameLand, finishLand, liftoff } = flight;

    scrollTarget.arcs = seq.s.booster;
    // (the planet's track ends where the ship's lowest orbit is clear of the corner button: the planet asks how low that is)
    scrollTarget.drop = orbitDrop;
    const padDepth = createPadDepth(rig), atmos = createAtmos(leaving);
    // (a flight's first paints, made in the page's quiet moments, with the 3D up, this loop at rest, nothing at work on the pad and a flight possible
    // here; what the way home needs and a flight already up still lacks, in its steady orbit: flight/prime. Not where the layer is never shown, and
    // not while a motion-trace harness drives the page: its pictures stay as they were recorded. The grounded mark does not count here: it can be on
    // <html> before the flight is up and go without a new mount, and the primer waits it out itself)
    const unprime = matchMedia(REDUCED).matches || matchMedia('(hover: none)').matches || '__trace' in window ? () => {} : primePaints(layerEl, plasmaEl, {
      up: () => !!scrollTarget.gl?.ready(), also: atmos.prime,
      flying: () => ship.phase !== 'pad' || !!seq.s.pre,
      rest: () => !loop.raf && world.eligible && !seq.s.work,
      // (satellites that are out and only going round do not hold it, or a batch a host cued early would cost the flight its re-entry paints: core/asks satsCalm)
      steady: () => ship.phase === 'chase' && orbitSettled(ship.orbit) && !orbitTurning(ship.orbit) && !ship.landWanted && !booster.busy() && !sats.acting() && !alien.busy(),
      own: (el) => layerEl.contains(el) || !!el.closest(`${at.current.pill}, .rocket-sea`),
      sea: () => !!seq.s.booster && world.tune.barge > 0,
    });

    // The flight home as a host's ask makes it (a held one is then no longer held).
    const wantHome = (why = 'host') => { homeHeld = -1; ship.landWhy = why; ship.landQuick = false; ship.landWanted = true; };
    // Grounded: whether the mark is on <html> and the flight's to take off, and when the pad last changed. The flight sets the mark; a host that keeps the
    // reader's choice may have set it before the flight was up (`hosted`), so that the page is grounded from its first paint. Coming up grounded, the flight
    // takes that mark for its own, with no beat to wait: nothing has been drawn that could jump. Coming up not grounded, it takes it off: the prop decides.
    const found = docEl.hasAttribute(GROUNDED), hosted = found && groundedRef.current;
    let down = hosted, padAt = 0;
    if (found && !hosted) docEl.removeAttribute(GROUNDED);
    const pace = () => { const k = dbg.__rocketTimeScale; return typeof k === 'number' && k > 0 ? k : 1; };
    const frame = shipFrames.frame((ts: number) => {
      loop.raf = 0;
      const t = now();
      // (how long after the frame's own time the clock was read, on the flight's clock: the ship is drawn where it is at the frame's time, flight/draw `leadTo`)
      art.late = ts > 0 ? clamp(realPrev - ts, 0, 50) * pace() : 0;
      const dt = clamp((t - loop.last) / 1000, 0, 0.05);
      loop.last = t;
      if (t - world.lastMeasure > MEASURE_MS * (dbg.__rocketTimeScale ?? 1)) measure(t);
      preTick(t);
      cdTick(t);
      padDepth.frame(dt);
      booster.frame(t, dt);
      crew.frame();
      alien.frame(t);
      sats.frame(t, dt, alien.busy());
      stepTouches(rig, t); // before the ship is drawn, so the probe's puffs go out in the same frame
      if (homeHeld >= 0) {
        const how = heldHome(homeHeld, ship.phase === 'chase', whole(), ship.landWanted, Math.max(mind.lastScroll, mind.engageT), mayLand(seq.s));
        if (how === 'go') wantHome(); else if (how === 'drop') homeHeld = -1;
      }
      // (a ship that was struck is not sent home: it comes apart where it is, and the stack the truck then brings stays on its pad)
      if (groundedRef.current && groundedHome(ship.phase === 'chase', whole(), ship.landWanted, mayLand(seq.s))) wantHome('grounded');
      // (a ship that has been hit is neither flown nor drawn: flight/sats ends its flight)
      if (ship.phase === 'chase') { if (ship.lostT < 0) frameChase(t, dt); }
      else if (ship.phase === 'land') frameLand(t, dt);
      else framePad(t, dt);
      booster.flush(t);
      atmos.frame(dt);
      scrollTarget.arcs = seq.s.booster;
      scrollTarget.low = seq.s.booster ? arcLow(ship.ctl.ty0, rig.geo.catchY(), world.dims.vh) : 0;
      // (where the planet is on its way in is read at the frame's own time, as the ship is drawn: flight/draw `arcLead`)
      scrollTarget.near = ship.phase === 'chase' && ship.arc.s < 1 ? arcPlanet(art.arc.s) : 1;
      scrollTarget.flying = ship.phase === 'chase' && !(ship.lostT >= 0 && t - ship.lostT > LOST_MS - 800); // the planet (ScrollTarget) is out only while the rocket chases it
      renderPuffs(t, dt);
      if (ship.phase === 'pad' && !anyPuff() && !atmos.busy() && !fueling(t) && cnt.cd === 'idle' && !seq.s.pre && !seq.s.launchQueued && !booster.busy() && !sats.busy() && !alien.busy()) {
        layerEl.dataset.show = '0'; setShiver(false); drop3d(); alien.reset(); sats.reset();
        // Grounded and home: once the pad has stood quiet for a beat the mark goes on <html> and every part is still. This loop keeps that beat's time
        // (no timer); a pad still at work wakes it when it is done (`seq.watch` below).
        if (!groundedRef.current || down || !groundedHolds(seq.s)) return;
        if (performance.now() - padAt < GROUND_SETTLE) { loop.raf = requestAnimationFrame(frame); return; }
        down = true; docEl.setAttribute(GROUNDED, '');
        return;
      }
      // Staying out for good (idle 0) and drifting to a stop: nothing left to animate.
      if (ship.phase === 'chase' && world.tune.idle <= 0 && ship.ctl.station && Math.abs(ship.vy) < 3 && Math.abs(ship.vx) < 3 && world.tune.orbit <= 0 && !anyPuff() && !ship.man && !seq.s.stacked && !booster.busy() && !alien.busy() && !sats.busy()) return;
      if (!loop.raf) loop.raf = requestAnimationFrame(frame); // (a launch queued during this frame has started the loop again already)
    });
    const start = () => {
      if (loop.raf) return;
      loop.last = now();
      loop.raf = requestAnimationFrame(frame);
      // (this loop's frame comes first in a frame the planet's and the stars' loops share, whichever a scroll woke first: core/frames)
      shipFrames.started();
    };

    halt.current = () => {
      if (ship.phase !== 'pad') finishLand('chat open');
      else seq.send({ type: 'snap' });
      cdCancel('chat open'); cnt.cdBlock = true;
      setShiver(false); // the vapor fades out (fueling needs the panel closed)
      ship.landWanted = false;
      crew.reset();
      start();
    };

    // What changes the pad from outside the flight: a launch queued on its work (the loop must be up to take it), and everything being
    // brought home at once (the window crossing a breakpoint) while the rocket is away.
    const unwatch = seq.watch((s, was) => {
      padAt = performance.now();
      if (groundedRef.current && !down && groundedHolds(s)) start(); // (grounded, and the pad is quiet now)
      if (s.snaps !== was.snaps) { booster.reset(); padDepth.near(); if (ship.phase !== 'pad') finishLand('pad reset'); }
      if (s.launchQueued && !was.launchQueued) start();
      if (homeHeld >= 0 && mayLand(s) && !mayLand(was)) start(); // (a held flight home: the pad is clear for the ship now)
      if (s.stacked && s.boosterAt === 'pad' && was.boosterAt === 'truck') say(momentNamed('stack-ready')); // the truck has set a stack down (the first of the visit too, where the flight was up to see it)
    });
    // What the host may ask for through the ref (flight/rig RocketHandle). A launch from the pad, as the countdown makes it (a scrolled page gets the tower's
    // beat first, as a scroll does; pad work in the way is hurried and the launch follows it, which only a scrolled page lets it do). A flight home as a long idle
    // makes it: at its own pace, and a scroll still calls it back. And the cues the parts have put on the rig.
    asks.current = {
      launch: () => {
        if (ship.phase !== 'pad' || openRef.current || blocked() || document.hidden || seq.s.pre || seq.s.launchQueued) return false;
        const t = now();
        measure(t);
        if (!world.eligible || !pageFlies(world.dims.sh, world.dims.vh, world.tune.shortPage) || (scrollY <= 0 && !mayLaunch(seq.s))) return false;
        mind.hoverHold = !!mind.mouse && pillDist(mind.mouse.x, mind.mouse.y) < world.tune.home; // (a pointer at the button does not call it straight home again)
        if (seq.askLaunch()) { if (scrollY > 0 && seq.s.tower === 'off' && world.tune.towerPre > 0 && towerShown()) preStart(t); else liftoff(t); }
        else if (!seq.s.launchQueued) return false;
        start();
        return true;
      },
      home: () => {
        if (ship.phase !== 'chase' || !whole()) return false;
        // (with the booster still up the ask is held and the booster is not hurried home for it: the frame passes it on once the pad is clear, core/asks)
        if (!ship.landWanted) { if (mayLand(seq.s)) wantHome(); else homeHeld = now(); }
        start();
        return true;
      },
      cue: (name) => (Object.hasOwn(rig.cues, name) ? rig.cues[name]!() : false),
    };

    padSync.current = () => { measure(now()); crew.sync(); if (ship.phase !== 'pad') start(); };
    // The switch was turned. On: the loop is up to send a ship that is out home, or to see the pad quiet. Off: the mark goes, and the pad is a pad again.
    ground.current = () => { if (!groundedRef.current && down) { down = false; docEl.removeAttribute(GROUNDED); } sections.look(); measure(now()); crew.sync(); start(); };
    page.readTune();
    rocketEl.style.visibility = 'hidden';
    docEl.dataset.rocketPhase = phase;
    const unlisten = input.listen();
    measure(now());
    // (what a flight plan's `turn` or `satellites` has still to wait on the flight for, ms: the quiet stretch it keeps between the two, core/orbit orbitQuiet,
    // and a turn taken or announced and not yet made, which comes at the orbit's own pass. Meanwhile the long idle does not call the ship home.)
    const waits = (act: 'satellites' | 'turn') => {
      if (ship.phase !== 'chase') return 0; // (what these remember is cleared at the next liftoff only: away from a flight's chase it is stale)
      const t = now(), last = act === 'turn' ? ship.apart.satsT : ship.apart.turnT, quiet = last < 0 ? 0 : Math.max(0, last + QUIET_MS - t);
      const coming = act === 'turn' && (flight.ask.turn || (ship.orbit.on && orbitTurning(ship.orbit)));
      const left = coming ? Math.max(quiet, 1) : quiet;
      if (left > 0) mind.engT = t;
      return left;
    };
    const leave = register(handle, () => phase, waits); // (the `./remote` entry answers from here on, so a host may ask from its `onMount`)
    mounted();
    sections.look(); // (after `onMount`, so a host that listens from there hears of the section it loads in)
    crew.sync(); // the pad may be parked already
    if (seq.s.launchQueued || groundedRef.current) start(); // the page was scrolled before the flight was up, or it is grounded from the start
    // The marks this flight holds on <html>, said again when another flight leaves the page (a page change may mount the new button before the old one has
    // gone): the leaver takes every mark off as it goes, and this one would fly on with none of its own.
    const restamp = () => {
      docEl.dataset.rocketPhase = phase;
      docEl.toggleAttribute('data-rocket-flying', ship.phase !== 'pad');
      docEl.toggleAttribute('data-rocket-fuel', vap.shiver);
      docEl.toggleAttribute('data-rocket-count', cnt.cdUi);
      if (down) docEl.setAttribute(GROUNDED, '');
      scrollTarget.arcs = seq.s.booster;
      scrollTarget.drop = orbitDrop;
    };
    flightsUp.push(restamp);
    // Debug hook for captures and checks: `next dev` only (NODE_ENV is production in every `next build`, previews included).
    // Dev checks only: put a number of flights home on the ship's tiles.
    if (process.env.NODE_ENV !== 'production') dbg.__shipWear = (n: number) => { ship.scorch = ship.scorchTo = n; };
    if (process.env.NODE_ENV !== 'production') dbg.__rocket = () => ({
      phase: ship.phase, stage: ship.stage, eligible: world.eligible, pre: seq.s.pre ? { ms: Math.round(now() - seq.s.pre.t0), left: Math.round(seq.s.pre.go - now()), v: Math.round(seq.s.pre.v) } : null, mouse: mind.mouse && { ...mind.mouse, pillD: Math.round(pillDist(mind.mouse.x, mind.mouse.y)) }, x: ship.x, y: ship.y, vx: ship.vx, vy: ship.vy, ang: ship.ang, thumb: thumb(), s: ship.sCur, man: ship.man ? { kind: ship.man.kind, u: (now() - ship.man.t0) / ship.man.dur } : null,
      e: earthOf(ship.y, ship.phase === 'land' ? ship.anchorY : thumb()), station: ship.ctl.station, vTerm: ship.vTerm, plasma: ship.plasmaCur, yFlip: ship.yFlip, landT: ship.landT,
      idleIn: world.tune.idle - (time.clock - Math.max(mind.lastScroll, mind.engageT, mind.engT)), stayLeft: world.tune.stay - (time.clock - mind.stayFrom), clock: time.clock, log: mlog.slice(), homing: ship.homing,
      dims: { ...world.dims, pad: { ...world.dims.pad } }, tune: world.tune, running: !!loop.raf, puffs: puffs.filter((p) => p.live).length, near: ship.near, hit: rocketEl.dataset.hit,
      burns: { xf: ship.xf.ph, xfName: XF[ship.xf.ph], ang: ship.ang, angV: ship.angV, n: ship.fuel.n, dv: Math.round(ship.fuel.dv), log: ship.fuel.log.slice(-60), bx: ship.bAx.m, by: ship.bAy.m, orbK: ship.orbK, avoid: { ...ship.avoid } }, coughing: time.clock < ship.coughEnd, thr: ship.thrNow, tower: seq.s.tower, padY: parkY(), sPad: sPad(),
      roll: { phi: art.phi, arm: art.rollArm, active: art.rollT0 >= 0 }, cd: { state: cnt.cd, ui: cnt.cdUi, dwellMs: cnt.cd === 'dwell' ? time.clock - cnt.cdDwell0 : null, countMs: cnt.cd === 'count' || cnt.cdUi ? time.clock - cnt.cd0 : null, graceLeft: cnt.cdGraceEnd >= 0 ? cnt.cdGraceEnd - time.clock : null, block: cnt.cdBlock, hold: mind.hoverHold, heat: cnt.heat }, fuel: { hover: mind.hoverPill, lvl: vap.fuelLvl, vm: vap.vm, vapor: vaporLive(), on: fueling(time.clock) },
    });
    return () => {
      leave();
      sections.dispose();
      unlisten();
      routed.current = cued.current = null;
      unwatch();
      cancelAnimationFrame(loop.raf);
      scrollTarget.flying = false;
      scrollTarget.drop = noDrop;
      padDepth.near();
      atmos.dispose();
      unprime();
      booster.reset();
      crew.dispose();
      alien.dispose();
      sats.dispose();
      endTouches();
      // (dev hooks whose makers have no end of their own: the turn's, the sea's, the booster's and its barge's, the frost's, the ship's wear)
      if (process.env.NODE_ENV !== 'production') for (const k of ['__polar', '__sea', '__booster', '__barge', '__frost', '__shipWear']) delete (window as unknown as Record<string, unknown>)[k];
      if (!padRef.current) seq.dispose();
      docEl.removeAttribute('data-rocket-flying');
      docEl.removeAttribute('data-rocket-phase');
      live = false; asks.current = null;
      docEl.removeAttribute('data-rocket-fuel');
      docEl.removeAttribute('data-rocket-count');
      drop3d();
      halt.current = null;
      padSync.current = null;
      ground.current = null;
      // (a mark the host had set is left as it was found while `grounded` is still on: the host's word for the page with no flight up, and for the next one)
      if (down && !(hosted && groundedRef.current)) docEl.removeAttribute(GROUNDED);
      delete dbg.__rocket;
      flightsUp.splice(flightsUp.indexOf(restamp), 1);
      flightsUp[flightsUp.length - 1]?.();
    };
  }, [sea, handle]);

  return (
    <>
    {hasBooster && <Sea sea={sea} />}
    <div ref={layer} className="rocket-layer" aria-hidden="true" data-show="0">
      <div ref={rocket} className="rocket" data-hit="0" data-r3d="0">
        <svg viewBox="0 0 24 40" focusable="false">
          <RocketHalo />
          {hasBooster && <BoosterRim ref={rim} />}
          <g ref={plasma} opacity="0" data-live="0"><RocketPlasma /></g>
          <g ref={flame} className="rocket__flameg" transform="translate(12 28) scale(1 0.001) translate(-12 -28)"><RocketFlame /></g>
          <g ref={hull} className="rocket__hullg"><RocketRollBody /></g>
          {hasBooster && <BoosterRide refs={boostRefs} />}
        </svg>
      </div>
      {hasBooster && <BoosterAlone refs={boostRefs} />}
      <div ref={clip} className="rocket__clip"><div ref={splash} className="rocket__splash" /></div>
      {Array.from({ length: PUFFS }, (_, i) => <span key={i} ref={(e) => { puffEls.current[i] = e; }} className="rocket__puff" />)}
    </div>
    </>
  );
}
