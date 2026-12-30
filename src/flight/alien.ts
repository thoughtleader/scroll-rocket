/**
 * The visitor from elsewhere. Rarely (--rocket-alien: chance per flight; never the first flight, once a flight at most) a little flying saucer
 * peeks from behind the planet, slides over, keeps pace beside the ship, tipping as it tips, blinks its lamps and zips off the screen.
 * A ship in its slow orbit it tries to take: it stops over it and puts its beam on it, the ship is held and shudders, lights its engine and
 * breaks away, and the saucer is left blinking. It startles if the pointer comes near, and leaves as the ship heads home. But for that pull
 * on the orbit (core/orbit orbitTug) it only reads the ship. Drawn in the planet's 3D scene (saucer3d); with no 3D planet there is no visit.
 * It rides the flight's frame and takes no pointer.
 */
import { scrollTarget } from '../ScrollTarget';
import { createAlienPlan } from '../core/extras';
import { orbitSettled, orbitTug } from '../core/orbit';
import { clamp, easeOut, lerp, smooth } from '../core/math';
import type { Space3D } from '../planet3d';
import type { SaucerFrame } from '../saucer3d';
import type { Rig } from './rig';

/** The ring's outer edge in disc radii, and half the saucer's width (px). */
const REACH = 1.56, HALF = 10;
/** The visit, s: out from behind the planet, the peek, the slide over, keeping pace (the lamps blink in it), the zip away. */
const T = { out: 0.7, peek: 1.4, slide: 2.7, blink: [3.4, 4.5], zip: 5.1 } as const;
/** With its beam, s: the beam comes on, the ship is held, it breaks away, the beam is gone, the saucer goes. And how far over the ship it stops, px. */
const BEAM = { on: 3, held: 3.25, away: 4.4, off: 4.7, zip: 5.9 } as const, OVER = 34;
/** How long a startled hop and a zip take, s. */
const HOP = 0.18, ZIP = 0.5, ZIP_HOME = 0.32;
/** The pointer this near (px) startles it. */
const SHY = 40;

type Visit = { t0: number; front: boolean; tilt: number; last: number; at: SaucerFrame; beam: boolean; step: number; post: null | { x: number; y: number }; exit: null | { t0: number; ms: number; hop: null | { x: number; y: number }; from: SaucerFrame } };

export function createAlien(r: Rig, rand: () => number = Math.random) {
  const { ship, world, mind, seq, openRef, blocked } = r;
  // A motion-trace harness replays the rocket's motion with its own stepped chance: nothing here may run or draw a number under it.
  const off = '__trace' in window;
  const plan = createAlienPlan(rand);
  let visit: Visit | null = null, space: Space3D | null = null, readyT = -1, wait = 0, forced = false;

  const send = (f: SaucerFrame | null) => {
    const gl = f ? scrollTarget.gl : null;
    if (space && space !== gl) space.setSaucer(null);
    space = gl;
    gl?.setSaucer(f);
  };
  const reset = () => { if (visit && visit.step > 0 && visit.step < 3) orbitTug(ship.orbit, 0); visit = null; readyT = -1; if (space) send(null); };

  /**
   * Its place beside the ship: left and above (below, where the ship is at the top of the window). Never further left than the lane the ship
   * holds, clear of the page's column. The ship steps further out round a moon; the saucer does not follow it there.
   */
  const beside = () => {
    const x = ship.x + ship.fxNow.ox, y = ship.y + ship.fxNow.oy;
    const lane = r.geo.xBand() - world.tune.size / 2 + HALF;
    return { x: Math.max(lane, x - 24), y: lerp(y + 30, y - 28, smooth(clamp((y - 40) / 30, 0, 1))) };
  };
  /** Its place over the ship for the beam (under it, where the ship is at the top of the window). */
  const over = () => { const x = ship.x + ship.fxNow.ox, y = ship.y + ship.fxNow.oy; return { x: x - 5, y: y < OVER + 26 ? y + OVER : y - OVER }; };

  /** Where it is `u` seconds in; the planet and the ship move, so it is worked out afresh each frame. */
  const along = (v: Visit, u: number, dt: number): SaucerFrame => {
    const p = scrollTarget.pos;
    const hid = { x: p.cx - 0.3 * p.r, y: p.cy - 0.2 * p.r };
    const peek = { x: p.cx - 0.87 * (p.r + 4), y: p.cy - 0.5 * (p.r + 4) };
    // Once the ship has broken away it stays where it was left.
    const near = v.post ?? (v.beam ? over() : beside());
    v.tilt += ((v.beam ? 0 : ship.ang) - v.tilt) * (1 - Math.exp(-dt / 0.14)); // (a ship in orbit points the way it goes: nothing to tip with)
    const bob = Math.sin(u * 6.5);
    let x: number, y: number, a: number, s: number;
    if (u < T.peek) {
      const k = easeOut(clamp(u / T.out, 0, 1));
      x = lerp(hid.x, peek.x, k); y = lerp(hid.y, peek.y, k) + (u > T.out ? bob * 1.2 : 0); a = -12 + bob * 4; s = 0.82;
    } else {
      const k = smooth(clamp((u - T.peek) / (T.slide - T.peek), 0, 1)), arc = Math.sin(Math.PI * k);
      x = lerp(peek.x, near.x, k); y = lerp(peek.y, near.y, k) - 14 * arc + bob * 1.4 * k; a = lerp(-12, v.tilt, k) - 16 * arc; s = lerp(0.82, 1, k);
    }
    // Behind the planet and the ring until it is clear of the ring on screen, in front from then on.
    if (!v.front && u > T.peek && (Math.hypot(x - p.cx, y - p.cy) > REACH * p.r + HALF || u >= T.slide)) v.front = true;
    const Rw = (p.r * (scrollTarget.camD - scrollTarget.zp)) / scrollTarget.camD;
    const z = scrollTarget.zp + (v.front ? 1.9 : -1.9) * Rw;
    if (v.beam) {
      // The beam: on, flickering as the ship pulls on it, gone; the saucer shows its belly while it is lit and blinks when it has lost the ship.
      const pull = u > BEAM.away ? (0.55 + 0.45 * Math.sin(u * 70)) * (1 - smooth(clamp((u - BEAM.away) / (BEAM.off - BEAM.away), 0, 1))) : 1;
      const k = smooth(clamp((u - BEAM.on) / 0.25, 0, 1)) * pull, lost = u > BEAM.off && u < BEAM.zip - 0.3;
      const belly = smooth(clamp((u - BEAM.on + 0.4) / 0.4, 0, 1)) * (1 - smooth(clamp((u - BEAM.off) / 0.4, 0, 1)));
      return { x, y, z, a: u > BEAM.on ? a * (1 - belly) + (u > BEAM.away ? Math.sin(u * 30) * 7 * pull : 0) : a, s, lights: !lost || Math.floor((u - BEAM.off) / 0.16) % 2 === 1, streak: 0, heading: 0,
        tip: lerp(24, -30, belly), beam: k > 0.01 ? { x: ship.x + ship.fxNow.ox, y: ship.y + ship.fxNow.oy, k } : undefined };
    }
    const blink = u > T.blink[0] && u < T.blink[1];
    return { x, y, z, a, s, lights: !blink || Math.floor((u - T.blink[0]) / 0.18) % 2 === 1, streak: 0, heading: 0 };
  };

  const leave = (t: number, ms: number, hop: { x: number; y: number } | null = null) => {
    if (visit && !visit.exit) visit.exit = { t0: t, ms, hop, from: { ...visit.at } };
  };
  /** The way out: up off the top of the window, drifting toward the edge (never over the page's text), a streak behind. */
  const exit = (v: Visit, t: number): SaucerFrame | null => {
    const e = v.exit!, hopT = e.hop ? HOP * 1000 : 0, f = e.from;
    let dt = t - e.t0;
    const h = e.hop;
    if (h && dt < hopT) {
      const k = easeOut(dt / hopT);
      return { ...f, x: f.x + h.x * k, y: f.y + h.y * k, a: f.a + Math.sin(k * Math.PI * 3) * 22, lights: true };
    }
    dt -= hopT;
    const k = dt / e.ms;
    if (k >= 1) return null;
    const x0 = f.x + (h?.x ?? 0), y0 = f.y + (h?.y ?? 0), q = k * k * k;
    const dx = Math.min(30, world.dims.cw - HALF - x0), dy = -(y0 + 60);
    return { ...f, x: x0 + dx * q, y: y0 + dy * q, a: 14 * Math.min(1, k * 3), lights: true, streak: Math.min(70, Math.hypot(dx, dy) * 3 * k * k * 0.12), heading: (Math.atan2(dx, -dy) * 180) / Math.PI };
  };

  /** May it set out now? Only in a settled chase with the planet out and room beside the ship. */
  const ready = () => ship.phase === 'chase' && !ship.landWanted && ship.r3d && !seq.s.stacked && !r.booster.busy() && !!scrollTarget.gl && scrollTarget.shown && scrollTarget.pos.r > 1;
  /** A ship in orbit is settled once it has slowed, and worth going after as it comes round in front, out to the left of the planet: the slow end of its orbit is ahead of it. */
  const settled = () => (ship.orbit.on ? orbitSettled(ship.orbit) && !scrollTarget.stow.busy && ship.orbit.z > 0 && ship.x < scrollTarget.pos.cx - 0.7 * scrollTarget.pos.r : ship.ctl.station);
  const near = (x: number, y: number) => !!mind.mouse && Math.hypot(mind.mouse.x - x, mind.mouse.y - y) < SHY;

  /** Each frame, before the ship is drawn, so that one render takes both. */
  const frame = (t: number) => {
    if (off) return;
    if (ship.phase === 'pad' || blocked() || openRef.current || document.hidden) { reset(); return; }
    if (!visit) {
      if (!(plan.due || forced) || !ready() || !(ship.orbit.on ? settled() : forced || (settled() && t - ship.launchT > 3000))) { readyT = -1; return; }
      if (readyT < 0) { readyT = t; wait = forced ? 0 : 600 + rand() * 2000; }
      const spot = beside();
      if (t - readyT < wait || near(spot.x, spot.y)) return;
      plan.spend(); forced = false; readyT = -1;
      visit = { t0: t, front: false, tilt: ship.orbit.on ? 0 : ship.ang, last: t, at: { x: spot.x, y: spot.y, z: 0, a: 0, s: 1, lights: true, streak: 0, heading: 0 }, exit: null, beam: ship.orbit.on, step: 0, post: null };
      r.logEv(t, 'a saucer peeks out');
    }
    const v = visit, dt = clamp((t - v.last) / 1000, 0, 0.05), u = (t - v.t0) / 1000;
    v.last = t;
    if (!scrollTarget.gl) { reset(); return; }
    if (ship.phase !== 'chase' || ship.landWanted) leave(t, ZIP_HOME * 1000);
    let f: SaucerFrame | null;
    if (v.exit) f = exit(v, t);
    else {
      f = along(v, u, dt);
      v.at = f;
      // Not while it is still behind the planet's disc, where there is nothing to see.
      if (u > T.out * 0.7 && near(f.x, f.y)) {
        const m = mind.mouse!, d = Math.hypot(f.x - m.x, f.y - m.y) || 1;
        r.logEv(t, 'the saucer startles');
        leave(t, ZIP * 1000, { x: clamp(((f.x - m.x) / d) * 8, 0, 8), y: ((f.y - m.y) / d) * 8 - 3 });
      } else if (u >= (v.beam ? BEAM.zip : T.zip)) leave(t, ZIP * 1000);
      else if (v.beam) {
        // What the beam does to the ship: held back and shuddering, then away on its engine, then its own pace again.
        if (v.step === 0 && u >= BEAM.held) { v.step = 1; orbitTug(ship.orbit, -0.6); ship.jinkT = t; r.logEv(t, 'the saucer has the ship in its beam'); }
        else if (v.step === 1 && u >= BEAM.away) { v.step = 2; v.post = { x: f.x, y: f.y }; orbitTug(ship.orbit, 1.3); ship.jinkT = t; r.logEv(t, 'the ship breaks away'); }
        else if (v.step === 2 && u >= BEAM.off + 0.8) { v.step = 3; orbitTug(ship.orbit, 0); }
      }
    }
    if (!f) { reset(); return; }
    send(f);
  };

  const unwatch = off ? () => {} : seq.watch((s, was) => {
    if (was.ship === 'pad' && s.ship === 'flight') { r.page.readTune(); plan.liftoff(world.tune.alien); readyT = -1; }
  });
  const hidden = () => { if (document.hidden) reset(); };
  document.addEventListener('visibilitychange', hidden);
  // Debug hook for checks: `next dev` only. `go()` calls one in at the next chance, whatever the slider and the flight count say.
  const dbg = window as unknown as { __alien?: unknown };
  if (process.env.NODE_ENV !== 'production') dbg.__alien = { go: () => { forced = true; r.start(); }, state: () => (visit ? { ...visit.at, u: (r.time.clock - visit.t0) / 1000, front: visit.front, leaving: !!visit.exit } : null), due: () => plan.due };

  const dispose = () => {
    unwatch();
    reset();
    document.removeEventListener('visibilitychange', hidden);
    delete dbg.__alien;
  };
  return { frame, reset, dispose, busy: () => !!visit };
}
