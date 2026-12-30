/**
 * The booster in flight. It rides under the ship, hot-stages early in the climb and flies home on a scripted path (core/boosterPath)
 * into the arms. It is 3D (booster3d, drawn in the planet's canvas) wherever the ship is; where there is no 3D, or it is lost on the
 * way, the flat SVG booster here is drawn from the same path. Either way the pad sequencer hears `staged` and `boosterCaught`.
 */
import type { Ref, RefObject } from 'react';
import { BOOSTER_OUTLINE, BoosterBody, RocketFlame } from '../RocketArt';
import { scrollTarget } from '../ScrollTarget';
import type { BoosterFrame } from '../booster3d';
import { type BoosterPath, type PathInput, PIVOT_GAP, REACH, boosterFromShip, catchPose, createBoosterClock, createBoosterPath, cuePuffs, staging } from '../core/boosterPath';
import { extrasOn, nearMiss } from '../core/extras';
import { clamp, lerp, wrap } from '../core/math';
import { mustStage, stagingY } from '../core/pad';
import { ARMS_CATCH_Y, STACK } from '../core/scene';
import type { Space3D } from '../planet3d';
import { createBoosterCam } from './boosterCam';
import type { Rig } from './rig';

/** Units of the art from the ship's reference point (y 14.6) down to the booster's bells, and the booster's own length. */
const BELLS = 28.2 + STACK - 14.6, LENGTH = 45;
/** The ship holds this far (px) above the lowest height it may part at. */
const HOLD_PX = 24;
const UNDER = `translate(0 ${STACK})`;
/** The throttle-down core/boosterPath's `staging` is written for, ms; the tuned staging length stretches it. */
const LEAD = 300;
/** Window y the engines' flame stops at: the top of the pad art. */
const GROUND_Y = 29.56;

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
  const { ship, world, seq, geo, docEl } = r;
  const els = r.els.boost;
  const cam = createBoosterCam(r);
  const fins = (g: Element, phi: number) => g.querySelector('.rocket__bfins')?.setAttribute('transform', `translate(12 0) scale(${Math.cos((phi * Math.PI) / 180).toFixed(3)} 1) translate(-12 0)`);
  /** The flight home: what it parted with, its path and clock, and the puffs of the stretch just covered. */
  let fall: null | { from: Omit<PathInput, 'arms' | 'mast'>; z: number; key: string; path: BoosterPath; clock: ReturnType<typeof createBoosterClock>; puffs: ReturnType<typeof cuePuffs> } = null;
  /** When it is to part (throttling down until then; -1: not yet) and when it did. */
  let partAt = -1, partedAt = -Infinity;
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
  const reset = () => { partAt = -1; partedAt = -Infinity; ride(false); cam.snap(); drop(); };
  /** px per unit of the art at the ship's present size. */
  const unit = () => (world.tune.size / 24) * ship.sCur * ship.zK;

  /** The highest window y the ship's reference point may be at (it may be higher) to part: the booster's bells a booster length above the arms. */
  const partY = () => {
    const u = unit();
    return stagingY(Number.MAX_SAFE_INTEGER, geo.artY(ARMS_CATCH_Y), LENGTH * u) - BELLS * u;
  };
  /** The height the ship holds at or above while it has a booster to part with, or one falling under it (null: none). */
  const ceiling = () => (els && seq.s.booster && (seq.s.stacked || fall) ? partY() - HOLD_PX : null);

  /** Seconds from parting (negative: still stacked), for `staging`. */
  const since = (t: number) => {
    if (!seq.s.stacked) return partedAt > -Infinity ? (t - partedAt) / 1000 : 1e9;
    const lead = world.tune.stageLead;
    if (partAt < 0 || lead <= 0) return -1e9;
    // Held for height: throttled down, not yet lit.
    if (t >= partAt && ship.y > partY()) return -0.15;
    return Math.min(((t - partAt) * LEAD) / lead / 1000, -0.001);
  };
  /** How far the ship's own flame is lit, 0 to 1: it lights against the booster just before they part. */
  const lit = (t: number) => (seq.s.booster ? staging(since(t)).ship : 1);

  /** Draw it for this frame: under the ship while stacked, on its own on the way home. `now`: the ship's look, when the ship was drawn. */
  const show = (t: number, later = false, now?: ShipLook) => {
    if (!seq.s.booster) return;
    if (now) look = now;
    shownAt = t;
    const gl = world.r3dCfg >= 0.5 ? scrollTarget.gl : null;
    if (seq.s.stacked && ship.phase !== 'pad') {
      hideAlone();
      const st = staging(since(t)), ground = geo.artY(GROUND_Y);
      if (gl && ship.r3d) {
        ride(false);
        send(gl, { stacked: true, finFold: 0, finTilt: 0, throttle: clamp(look.th, 0, 1) * st.throttle, spread: st.spread, flash: st.flash, shade: look.shade, t: t / 1000, ground }, later);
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
    const b = fall.path.at(fall.clock.p);
    cam.show(t, b, fall.path, fall.clock);
    if (gl) {
      hideAlone();
      send(gl, {
        stacked: false, x: b.x, y: b.y, u: b.u, a: b.a, z: b.z, roll: b.roll, finFold: 0, finTilt: b.tilt,
        throttle: b.throttle, spread: b.spread, flash: staging(since(t)).flash, shade: b.shade, t: t / 1000, puffs: fall.puffs, ground: geo.artY(GROUND_Y),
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
  const pathTo = (from: Omit<PathInput, 'arms' | 'mast'>, z: number) => {
    const pose = catchPose(world.dims.pad.x, geo.farY, geo.padUnit() * world.far);
    const key = `${pose.arms.x.toFixed(0)} ${pose.arms.y.toFixed(1)} ${pose.arms.u.toFixed(3)}`;
    return { key, make: () => createBoosterPath({ ...from, arms: { ...pose.arms, z }, mast: pose.mast }) };
  };

  const part = (t: number) => {
    r.page.measurePad();
    const at = boosterFromShip({ x: ship.x + ship.fxNow.ox, y: ship.y + ship.fxNow.oy, vx: ship.vx, vy: ship.vy, a: wrap(look.a), va: ship.angV, u: unit() });
    // It never coasts up past where the ship is heading: in a short window it would otherwise fly over the ship and hide it.
    // (23.5u is the path's own headroom under `top`.)
    const rise = Math.max(24 * at.u, ship.y - ship.ctl.ty - 4 * at.u);
    const from = {
      ...at,
      roll: r.draw.art.phi, shade: look.shade, z: ship.zR,
      miss: extrasOn() ? nearMiss(world.tune.nearMiss) : (0 as const),
      bounds: { left: scrollTarget.glLeft, right: docEl.clientWidth, top: Math.max(0, at.y - 23.5 * at.u - rise), bottom: innerHeight },
    };
    const way = pathTo(from, ship.zN), path = way.make(), clock = createBoosterClock();
    const { p0, p1 } = clock.step(0, 1, path.duration);
    fall = { from, z: ship.zN, key: way.key, path, clock, puffs: path.cuesBetween(p0, p1).flatMap((c) => cuePuffs(c, path.at(clock.p))) };
    partAt = -1; partedAt = t;
    ride(false);
    seq.send({ type: 'staged' });
    r.fx.burst(t, ship.x, ship.y + (28 - 14.6) * unit(), 8, 90, 16);
    r.logEv(t, 'staging: the booster parts');
  };

  /** Each frame, before the ship moves (so the planner knows the booster has gone in the same frame). */
  const frame = (t: number, dt: number) => {
    if (!seq.s.booster) return;
    if (seq.s.stacked) {
      if (ship.phase !== 'chase' || ship.launchT < -1e8) return;
      // Early in the climb, on the clock; sooner if a landing is waiting. Either way only high enough above the arms.
      const lead = world.tune.stageLead, urgent = mustStage(seq.s) && seq.s.landQueued, at = ship.launchT + world.tune.stageAt;
      if (partAt < 0) {
        if ((urgent || t >= at - lead) && ship.y + (Math.min(0, ship.vy) * lead) / 1000 <= partY()) partAt = urgent ? t + lead : Math.max(at, t + lead - 20);
        return;
      }
      if (t >= partAt && ship.y <= partY()) part(t);
      return;
    }
    if (!fall) return;
    if (seq.s.boosterAt !== 'flight') { cam.snap(); drop(); return; }
    r.page.measurePad();
    const way = pathTo(fall.from, fall.z);
    if (way.key !== fall.key) { fall.key = way.key; fall.path = way.make(); }
    const { p0, p1 } = fall.clock.step(dt, seq.s.rate / (world.tune.homePace / 100), fall.path.duration);
    fall.puffs = fall.path.cuesBetween(p0, p1).flatMap((c) => cuePuffs(c, fall!.path.at(fall!.clock.p)));
    if (fall.clock.p >= 1) { cam.caught(fall.path); seq.send({ type: 'boosterCaught' }); drop(); }
  };
  /**
   * A press at a window point: on the falling booster (a forgiving 68 px round it: it moves) it turns over once more before its landing burn, once a
   * flight and only with the time and height to finish. It only listens, so what is under the pointer gets the press as ever.
   */
  const press = (x: number, y: number) => {
    if (!fall || fall.from.flip || world.tune.boosterFlip < 0.5 || !extrasOn()) return;
    const b = fall.path.at(fall.clock.p);
    if (Math.hypot(x - b.x, y - b.y) > Math.max(34, REACH * b.u)) return;
    const flip = fall.path.flipFrom(fall.clock.p);
    if (!flip) return;
    fall.from.flip = flip;
    fall.path = pathTo(fall.from, fall.z).make();
    r.logEv(r.now(), 'booster: one more flip');
  };
  // Dev checks only: where the falling booster is and which extras it has.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __booster?: () => unknown }).__booster = () =>
    fall && { ...fall.path.at(fall.clock.p), p: fall.clock.p, duration: fall.path.duration, miss: fall.from.miss, flip: fall.from.flip ?? null };
  /** After the ship has moved: a frame it was not drawn in still shows the booster on its way. */
  const flush = (t: number) => { if (fall && shownAt !== t) show(t); };
  return { frame, show, flush, lit, ceiling, reset, press, busy: () => !!fall };
}
export type Booster = ReturnType<typeof createBooster>;
