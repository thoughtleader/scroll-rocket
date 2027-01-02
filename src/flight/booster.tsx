/**
 * The booster in flight. It rides under the ship, hot-stages early in the climb and flies home on a scripted path (core/boosterPath)
 * into the arms. It is 3D (booster3d, drawn in the planet's canvas) wherever the ship is; where there is no 3D, or it is lost on the
 * way, the flat SVG booster here is drawn from the same path. Either way the pad sequencer hears `staged` and `boosterCaught`.
 */
import type { Ref, RefObject } from 'react';
import { BOOSTER_OUTLINE, BoosterBody, RocketFlame } from '../RocketArt';
import { scrollTarget } from '../ScrollTarget';
import { lookAheadMs } from '../assets/fins';
import { partMs as STAGE_MS } from '../assets/staging-light';
import type { BoosterFrame } from '../booster3d';
import { BELLS, type BoosterPath, CARRY_STEP, type Carry, HOLD_PX, type PathInput, PIVOT_GAP, REACH, boosterFromShip, carried, carryCap, carryOver, catchPose, createBoosterClock, createBoosterPath, cuePuffs, STAGING, staging, ventPuffs } from '../core/boosterPath';
import { bargePlan, extrasOn, nearMiss } from '../core/extras';
import { clamp, lerp, smooth, wrap } from '../core/math';
import { stagingY } from '../core/pad';
import { ARMS_CATCH_Y, STACK } from '../core/scene';
import { BOX as SEA_BOX, seaRoom, seaRoomAt } from '../core/sea';
import type { Space3D } from '../planet3d';
import { type TextScan, createBoosterCam, textRight, textScan } from './boosterCam';
import type { Rig } from './rig';

/** The booster's own length, units of the art. */
const LENGTH = 45;
const UNDER = `translate(0 ${STACK})`;
/** The throttle-down core/boosterPath's `staging` is written for, ms; the tuned staging length stretches it. */
const LEAD = 300;
/** Window y the engines' flame stops at: the top of the pad art. */
const GROUND_Y = 29.56;
/** After the window changes size the page may go on settling for this long, ms; a move of the arms or the deck of more than MOVED px in a frame is the window's doing until then. */
const SETTLE_MS = 600, MOVED = 2;
/** How far ahead of the body the grid fins look, s (the 3D booster's steering). */
const FIN_AHEAD = lookAheadMs / 1000;

export type BoosterEls = { halo: SVGGElement; stack: SVGGElement; flame: SVGGElement; fall: HTMLDivElement; fallFlame: SVGGElement };
type Refs = { [K in keyof BoosterEls]: RefObject<BoosterEls[K] | null> };

/** Under the ship's hull: the paper rim that parts the booster from what it passes over. */
export const BoosterRim = ({ ref }: { ref: Ref<SVGGElement> }) => (
  <g ref={ref} transform={UNDER} display="none"><path className="pad__outline pad__outline--fly" d={BOOSTER_OUTLINE} /></g>
);
/** Over the ship's hull: the booster it rides on, with its flame. */
export const BoosterRide = ({ refs }: { refs: Refs }) => (
  <g ref={refs.stack} transform={UNDER} display="none">
    <g ref={refs.flame} transform="translate(12 28) scale(1 0.001) translate(-12 -28)" opacity="0"><RocketFlame /></g>
    <BoosterBody />
  </g>
);
/** The booster on its own, in the same box as the ship so that it parts without a step. */
export const BoosterAlone = ({ refs }: { refs: Refs }) => (
  <div ref={refs.fall} className="rocket rocket--booster" data-show="0">
    <svg viewBox="0 0 24 40" focusable="false">
      <g transform={UNDER}>
        <path className="pad__outline pad__outline--fly" d={BOOSTER_OUTLINE} />
        <g ref={refs.fallFlame} transform="translate(12 28) scale(1 0.001) translate(-12 -28)"><RocketFlame /></g>
        <BoosterBody />
      </g>
    </svg>
  </div>
);

const flameAt = (sx: number, sy: number) => `translate(12 28) scale(${sx.toFixed(2)} ${sy.toFixed(3)}) translate(-12 -28)`;

/** What the ship's draw knows and the booster under it shares: heading, the 3D look's weight, the throttle and the plume. */
export type ShipLook = { a: number; shade: number; th: number; sx: number; sy: number; op: number };

export function createBooster(r: Rig) {
  const { ship, world, seq, geo, docEl, sea } = r;
  const els = r.els.boost;
  const cam = createBoosterCam(r);
  const fins = (g: Element, phi: number) => g.querySelector('.rocket__bfins')?.setAttribute('transform', `translate(12 0) scale(${Math.cos((phi * Math.PI) / 180).toFixed(3)} 1) translate(-12 0)`);
  /** The flight home: what it parted with, its path and clock, and the puffs of the stretch just covered. */
  let fall: null | {
    from: Omit<PathInput, 'arms' | 'mast'>; z: number; sea: boolean; key: string; path: BoosterPath; clock: ReturnType<typeof createBoosterClock>; puffs: ReturnType<typeof cuePuffs>;
    /** The window's size and where the path ends, as last seen; until when a move of that end is the window's doing; what is left of the plan before it (core/boosterPath carryOver). */
    w: number; h: number; ax: number; ay: number; settleBy: number; carry: Carry | null;
  } = null;
  /** This flight's barge: whether it is to go there, and the page's text read ahead for it (null: it is not, so nothing is read), with the strip and window width it was read at. */
  let barge: null | { scan: TextScan; left: number; cw: number; forced: boolean } = null;
  /** The launch (its clock ms) the barge was decided for, and whether a dev check has asked for the next one. */
  let plannedFor = -1, asked = false;
  /** When it is to part (throttling down until then; -1: not yet) and when it did. */
  let partAt = -1, partedAt = -Infinity;
  /** The shots its ring's vents have blown this time (STAGING.vent). */
  let vented = 0;
  let look: ShipLook = { a: 0, shade: 0, th: 0, sx: 1, sy: 1, op: 1 };
  /** The planet that has a booster frame of ours, and the frame's time once shown. */
  let space: Space3D | null = null, shownAt = -1;
  let riding = false;

  const ride = (on: boolean) => {
    if (on === riding || !els) return;
    riding = on;
    for (const g of [els.halo, els.stack]) g.setAttribute('display', on ? 'inline' : 'none');
  };
  const hideAlone = () => { if (els && els.fall.dataset.show !== '0') els.fall.dataset.show = '0'; };
  /** To the planet: `later` when the ship's own frame follows and draws both at once. */
  const send = (gl: Space3D | null, f: BoosterFrame | null, later = false) => {
    if (space && space !== gl) space.setBooster(null);
    space = f ? gl : null;
    gl?.setBooster(f, later);
  };
  const drop = () => { fall = null; hideAlone(); send(scrollTarget.gl, null); };
  const reset = () => { partAt = -1; partedAt = -Infinity; vented = 0; ride(false); cam.snap(); drop(); sea.drop(); barge?.scan.stop(); barge = null; };
  /** px per unit of the art at the ship's present size. */
  const unit = () => (world.tune.size / 24) * ship.sCur * ship.zK;

  /** The highest window y the ship's reference point may be at (it may be higher) to part: the booster's bells a booster length above the arms. */
  const partY = () => {
    const u = unit();
    return stagingY(Number.MAX_SAFE_INTEGER, geo.artY(ARMS_CATCH_Y), LENGTH * u) - BELLS * u;
  };
  /** The height the ship holds at or above while it has a booster to part with, or one falling under it (null: none). */
  const ceiling = () => (els && seq.s.booster && (seq.s.stacked || fall) ? partY() - HOLD_PX : null);
  /** Held against the top of the window: a window too short for the climb. It parts there, when its time comes (the page calls the ship home: flight/page). */
  const pinned = () => ship.y <= geo.bodyHalf() + 2.5;
  /** The falling booster as it is shown: its path's pose, with what is left of an earlier plan laid over it. */
  const where = (f: NonNullable<typeof fall>, p = f.clock.p) => carried(f.path.at(p), f.carry, p);

  /** Seconds from parting (negative: still stacked), for `staging`. */
  const since = (t: number) => {
    if (!seq.s.stacked) return partedAt > -Infinity ? (t - partedAt) / 1000 : 1e9;
    const lead = world.tune.stageLead;
    if (partAt < 0 || lead <= 0) return -1e9;
    // Held for height: throttled down, not yet lit.
    if (t >= partAt && ship.y > partY() && !pinned()) return -0.15;
    return Math.min(((t - partAt) * LEAD) / lead / 1000, -0.001);
  };
  /** How far the ship's own flame is lit, 0 to 1: it lights against the booster just before they part. */
  const lit = (t: number) => (seq.s.booster ? staging(since(t)).ship : 1);

  /** The vents' shots that are due, `s` seconds from parting: from the ring as the ship is drawn now. */
  const vent = (t: number, s: number) => {
    while (vented < STAGING.vent.length && s >= STAGING.vent[vented]!) {
      vented++;
      // (emit takes the depth on the speed itself)
      const z = ship.zK;
      for (const q of ventPuffs({ x: ship.x + ship.fxNow.ox, y: ship.y + ship.fxNow.oy, vx: ship.vx, vy: ship.vy, a: look.a, u: unit() }))
        r.fx.emit(t, q.x, q.y, q.vx / z, q.vy / z, q.life * 1000, q.s0 / z, q.s1 / z, q.a, r.fx.RCS);
    }
  };

  /** Draw it for this frame: under the ship while stacked, on its own on the way home. `now`: the ship's look, when the ship was drawn. */
  const show = (t: number, later = false, now?: ShipLook) => {
    if (!seq.s.booster) return;
    if (now) look = now;
    shownAt = t;
    const gl = world.r3dCfg >= 0.5 ? scrollTarget.gl : null;
    if (seq.s.stacked && ship.phase !== 'pad') {
      hideAlone();
      const s = since(t), st = staging(s), ground = geo.artY(GROUND_Y);
      vent(t, s);
      if (gl && ship.r3d) {
        ride(false);
        send(gl, { stacked: true, finFold: 0, finTilt: 0, throttle: clamp(look.th, 0, 1) * st.throttle, spread: st.spread, flash: st.flash, stage: STAGE_MS + 1000 * s, light: world.tune.stageLight, glint: world.tune.stageGlint, shade: look.shade, t: t / 1000, ground }, later);
        return;
      }
      send(gl, null, later);
      ride(true);
      if (!els) return;
      fins(els.stack, r.draw.art.phi);
      fins(els.halo, r.draw.art.phi);
      els.flame.setAttribute('transform', flameAt(look.sx * lerp(0.6, 1, st.spread), Math.max(0.001, look.sy * st.throttle)));
      els.flame.setAttribute('opacity', (look.op * Math.min(1, st.throttle * 2)).toFixed(2));
      return;
    }
    ride(false);
    if (!fall) { send(gl, null, later); return; }
    let b = where(fall);
    // The camera looks down on the arms: not at sea.
    if (!fall.sea) cam.show(t, b, fall.path, fall.clock);
    const ground = (fall.sea && sea.rest()?.deck) || geo.artY(GROUND_Y);
    if (fall.sea) {
      // the path ends on the barge at rest: the last of it takes up the swell, so it touches down on the deck as it is
      const rest = sea.rest(), deck = sea.deck(), k = smooth(clamp((fall.clock.p - 0.8) / 0.2, 0, 1));
      if (rest && deck) b = { ...b, x: b.x + (deck.x - rest.x) * k, y: b.y + (deck.y - rest.y) * k, a: b.a + deck.a * k };
    }
    if (gl) {
      hideAlone();
      send(gl, {
        stacked: false, x: b.x, y: b.y, u: b.u, a: b.a, z: b.z, roll: b.roll, finFold: 0, finTilt: b.tilt,
        throttle: b.throttle, spread: b.spread, flash: staging(since(t)).flash, shade: b.shade, t: t / 1000, puffs: fall.puffs, ground,
        // for the 3D booster's own looks: the staging light's clock, and what its fins steer by (the turn a moment ahead, the clock, the burn's time)
        stage: STAGE_MS + 1000 * since(t), light: world.tune.stageLight, glint: world.tune.stageGlint,
        turn: fall.path.turnRate(fall.clock.p, FIN_AHEAD), flown: fall.clock.p * fall.path.duration * 1000, burnAt: fall.path.burnAt * 1000, steer: world.tune.finSteer,
      }, later);
      return;
    }
    send(null, null);
    if (!els) return;
    // No 3D: the flat booster, on the same path.
    for (const q of fall.puffs.splice(0)) r.fx.emit(t, q.x, q.y, q.vx, q.vy, q.life * 1000, 0.4, 0.8, 0.85, r.fx.RCS);
    const size = world.tune.size, H = (size * 40) / 24, d = PIVOT_GAP * b.u, rad = (b.a * Math.PI) / 180;
    // The box is the ship's: its pivot sits PIVOT_GAP up the booster's own axis from the booster's middle.
    const x = b.x + Math.sin(rad) * d, y = b.y - Math.cos(rad) * d;
    els.fall.dataset.show = '1';
    els.fall.style.width = `${size}px`;
    els.fall.style.transform = `translate3d(${(x - size / 2).toFixed(2)}px, ${(y - 0.365 * H).toFixed(2)}px, 0) rotate(${b.a.toFixed(2)}deg) scale(${((b.u * 24) / size).toFixed(3)})`;
    fins(els.fall, b.roll);
    els.fallFlame.setAttribute('transform', flameAt(lerp(0.8, 1.4, b.spread), Math.max(0.001, b.throttle * 1.2 * (0.9 + 0.2 * Math.sin(t / 23)))));
  };

  /** The way home from where it parted to where the arms are now (the pill may still be making room for the tower). */
  const pathTo = (from: Omit<PathInput, 'arms' | 'mast'>, z: number, atSea: boolean) => {
    const rest = atSea ? sea.rest() : null;
    // At sea there is no mast: one far off to the right only sets how high above the deck it is upright.
    const pose = rest ? { arms: { x: rest.x, y: rest.y, u: rest.u }, mast: { x: docEl.clientWidth + 400, top: rest.y - 70 } } : catchPose(geo.farX(), geo.farY, geo.padUnit() * world.far);
    const key = `${pose.arms.x.toFixed(0)} ${pose.arms.y.toFixed(1)} ${pose.arms.u.toFixed(3)}`;
    return { key, x: pose.arms.x, y: pose.arms.y, make: () => createBoosterPath({ ...from, arms: { ...pose.arms, z }, mast: pose.mast, deck: !!rest }) };
  };

  /** Where the sea goes now (null: there is no room for it). */
  const room = () => {
    const sel = r.at.current.pill, pill = document.querySelector(sel);
    if (!pill) return null;
    // (only the page's text that is where the sea would be now, along the foot of the window, is in its way: not the whole page's, and not what is pinned there)
    const strip = scrollTarget.glLeft, foot = scrollY + innerHeight;
    return seaRoom(docEl.clientWidth, strip, pill.getBoundingClientRect().left, textRight(strip, sel, { t: foot - SEA_BOX - 8, b: foot }).map((q) => q.r));
  };

  /**
   * Whether this flight's booster is to go to the barge, decided as the stack leaves: never under a trace harness or reduced motion, never the visit's first,
   * and by chance (core/extras). Only then is the page's text read, for the sea's room, and in idle time on the way up: the parting itself reads nothing.
   */
  const plan = () => {
    plannedFor = ship.launchT;
    barge?.scan.stop();
    const forced = asked, left = scrollTarget.glLeft;
    barge = bargePlan.take(world.tune.barge, extrasOn() && !r.blocked()) ? { scan: textScan(left, r.at.current.pill), left, cw: docEl.clientWidth, forced } : null;
    if (barge) asked = false;
  };
  /** Where the sea goes for the barge planned (null: none was, the read is not done or the window has changed since, or there is no room). After `measurePad`. */
  const planned = () => {
    const b = barge, pill = world.dims.pill;
    barge = null;
    if (!b) return null;
    b.scan.stop();
    const place = !sea.busy() && b.scan.done && b.left === scrollTarget.glLeft && b.cw === docEl.clientWidth && pill.r > pill.l
      ? seaRoomAt(b.cw, b.left, pill.l, b.scan.boxes, scrollY + innerHeight) : null;
    // (a dev check's "next" is the next that has room)
    if (!place && b.forced) { asked = true; bargePlan.next(); }
    return place;
  };

  const part = (t: number) => {
    r.page.measurePad();
    const at = boosterFromShip({ x: ship.x + ship.fxNow.ox, y: ship.y + ship.fxNow.oy, vx: ship.vx, vy: ship.vy, a: wrap(look.a), va: ship.angV, u: unit() });
    // It never coasts up past where the ship is heading: in a short window it would otherwise fly over the ship and hide it.
    // (23.5u is the path's own headroom under `top`.)
    const rise = Math.max(24 * at.u, ship.y - ship.ctl.ty - 4 * at.u);
    // To the barge on the flights planned for it, and only with room for a sea.
    const place = planned(), atSea = !!place;
    if (place) sea.call(room, place, geo.padUnit(), getComputedStyle(docEl).getPropertyValue('--booster-wear').trim());
    const miss = extrasOn() ? nearMiss(world.tune.nearMiss) : (0 as const);
    const from = {
      ...at,
      roll: r.draw.art.phi, shade: look.shade, z: ship.zR,
      miss: atSea ? (0 as const) : miss,
      bounds: { left: scrollTarget.glLeft, right: docEl.clientWidth, top: Math.max(0, at.y - 23.5 * at.u - rise), bottom: innerHeight },
    };
    const way = pathTo(from, ship.zN, atSea), path = way.make(), clock = createBoosterClock();
    if (atSea) sea.expect((path.duration * 1000 * world.tune.homePace) / 100);
    const { p0, p1 } = clock.step(0, 1, path.duration);
    fall = {
      from, z: ship.zN, sea: atSea, key: way.key, path, clock, puffs: path.cuesBetween(p0, p1).flatMap((c) => cuePuffs(c, path.at(clock.p))),
      w: innerWidth, h: innerHeight, ax: way.x, ay: way.y, settleBy: -1, carry: null,
    };
    partAt = -1; partedAt = t; vented = 0;
    ride(false);
    seq.send({ type: 'staged', to: atSea ? 'barge' : undefined });
    r.fx.burst(t, ship.x, ship.y + (28 - 14.6) * unit(), 8, 90, 16);
    r.logEv(t, 'staging: the booster parts');
  };

  /** Each frame, before the ship moves (so the planner knows the booster has gone in the same frame). */
  const frame = (t: number, dt: number) => {
    if (!seq.s.booster) return;
    if (seq.s.stacked) {
      if (ship.phase !== 'chase' || ship.launchT < -1e8) return;
      if (plannedFor !== ship.launchT) plan();
      // Early in the climb, on the clock, and only high enough above the arms (or as high as the window lets it get). A landing that is waiting waits for
      // this too: parting sooner and lower would make the ship and the clouds jump in size.
      const lead = world.tune.stageLead, at = ship.launchT + world.tune.stageAt;
      if (partAt < 0) {
        if (t >= at - lead && (ship.y + (Math.min(0, ship.vy) * lead) / 1000 <= partY() || pinned())) partAt = Math.max(at, t + lead - 20);
        return;
      }
      if (t >= partAt && (ship.y <= partY() || pinned())) part(t);
      return;
    }
    if (!fall) return;
    if (seq.s.boosterAt !== 'flight') { if (fall.sea) sea.drop(); cam.snap(); drop(); return; }
    // The window lost its room for the sea on the way: the booster is away all the same.
    if (fall.sea && !sea.busy()) { seq.send({ type: 'boosterLanded' }); drop(); return; }
    r.page.measurePad();
    // The window changed size: its edges are the new window's. (Read just after the pad's own measure, so no layout is done for it.)
    const resized = innerWidth !== fall.w || innerHeight !== fall.h;
    if (resized) {
      fall.w = innerWidth; fall.h = innerHeight; fall.settleBy = t + SETTLE_MS; fall.key = '';
      fall.from = { ...fall.from, bounds: { ...fall.from.bounds, left: scrollTarget.glLeft, right: docEl.clientWidth, bottom: innerHeight } };
    }
    const way = pathTo(fall.from, fall.z, fall.sea);
    if (way.key !== fall.key) {
      const path = way.make(), p = fall.clock.p;
      // The deck or the arms went with the window: the rest of the way is planned from where the booster is, at the speed it has, with no jump.
      if (resized || (t < fall.settleBy && Math.hypot(way.x - fall.ax, way.y - fall.ay) > MOVED))
        fall.carry = carryOver(p, where(fall), where(fall, p - CARRY_STEP), path.at(p), path.at(p - CARRY_STEP), path.duration / fall.path.duration);
      fall.key = way.key; fall.path = path;
      // (the sea counts down to touchdown for its wash, and let go of the count when the window changed: what is left of the new way)
      if (fall.sea) sea.expect(((1 - p) * path.duration * 1000 * world.tune.homePace) / 100, true);
    }
    fall.ax = way.x; fall.ay = way.y;
    // Nothing hurries a landing at sea.
    const { p0, p1 } = fall.clock.step(dt, (fall.sea ? 1 : seq.s.rate) / (world.tune.homePace / 100), fall.path.duration, carryCap(fall.carry, fall.clock.p, fall.path.duration));
    fall.puffs = fall.path.cuesBetween(p0, p1).flatMap((c) => cuePuffs(c, where(fall!)));
    if (fall.clock.p < 1) return;
    if (fall.sea) { sea.land(); seq.send({ type: 'boosterLanded' }); }
    else { cam.caught(fall.path); seq.send({ type: 'boosterCaught' }); }
    r.tell(fall.sea ? 'booster-on-barge' : 'booster-caught');
    drop();
  };
  /**
   * A press at a window point: on the falling booster (a forgiving 68 px round it: it moves) it turns over once more before its landing burn, once a
   * flight and only with the time and height to finish. It only listens, so what is under the pointer gets the press as ever.
   */
  const press = (x: number, y: number) => {
    if (!fall || fall.from.flip || world.tune.boosterFlip < 0.5 || !extrasOn()) return;
    const b = where(fall);
    if (Math.hypot(x - b.x, y - b.y) > Math.max(34, REACH * b.u)) return;
    const flip = fall.path.flipFrom(fall.clock.p);
    if (!flip) return;
    fall.from.flip = flip;
    fall.path = pathTo(fall.from, fall.z, fall.sea).make();
    r.logEv(r.now(), 'booster: one more flip');
  };
  // Dev checks only: where the falling booster is and which extras it has.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __booster?: () => unknown }).__booster = () =>
    fall && { ...where(fall), p: fall.clock.p, duration: fall.path.duration, miss: fall.from.miss, flip: fall.from.flip ?? null };
  // A host's cue (Rocket's ref): the next booster that has room for the sea goes to the barge. Not where there is no booster or no sea to be had.
  r.cues.barge = () => { if (!seq.s.booster || seq.s.mode !== 'fly' || !extrasOn() || r.blocked()) return false; asked = true; bargePlan.next(); return true; };
  // Dev checks only: the next booster goes to the barge.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __barge?: { next(): void } }).__barge = { next: () => { asked = true; bargePlan.next(); } };
  /** After the ship has moved: a frame it was not drawn in still shows the booster on its way. */
  const flush = (t: number) => { if (fall && shownAt !== t) show(t); };
  return { frame, show, flush, lit, ceiling, reset, press, busy: () => !!fall, since };
}
export type Booster = ReturnType<typeof createBooster>;
