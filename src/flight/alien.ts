/**
 * The visitor from elsewhere (off unless --rocket-alien is set above 0: its look is not there yet). Rarely (--rocket-alien: chance per flight; never the first flight, once a flight at most) a small white capsule,
 * very shiny, peeks from behind the planet. It does not fly as things fly: it is at a spot by the ship, then at another, with a dead stop at each,
 * and for moments it is not there at all. A ship in its slow orbit it tries to take: it stops over it and puts its beam on it, the ship is held and
 * shudders, lights its engine and breaks away, and the visitor is left flickering. Crowd it with the pointer and it is somewhere else; press on it
 * and it is gone. It leaves as the ship heads home. But for the pull of its beam on the orbit (core/orbit orbitTug) it only reads the ship. Drawn in
 * the planet's 3D scene (saucer3d); with no 3D planet there is no visit. It rides the flight's frame.
 */
import { scrollTarget } from '../ScrollTarget';
import { createAlienPlan } from '../core/extras';
import { orbitSettled, orbitTug, orbitTurning } from '../core/orbit';
import { clamp, easeOut, lerp, smooth } from '../core/math';
import type { Space3D } from '../planet3d';
import type { SaucerFrame } from '../saucer3d';
import { boxGap, stepOut } from '../core/keepout';
import type { Rig } from './rig';

/** The ring's outer edge in disc radii, and half its length (px). */
const REACH = 1.56, HALF = 15;
/** The visit, s: out from behind the planet, the peek, then its stops round the ship (it flickers in `blink`), the zip away. A stop lasts HOLD, the dart to it DART. */
const T = { out: 0.7, peek: 1.4, blink: [3.4, 4.5], zip: 5.1 } as const, HOLD = 0.42, DART = 0.09;
/** With its beam, s: the beam comes on, the ship is held, it breaks away, the beam is gone, the saucer goes. And how far over the ship it stops, px. */
const BEAM = { on: 3, held: 3.25, away: 4.4, off: 4.7, zip: 5.9 } as const, OVER = 42;
/** How long a startled hop and a zip take, s. */
const HOP = 0.18, ZIP = 0.5, ZIP_HOME = 0.32;
/** The pointer this near (px) and it is somewhere else for a moment; a press this near sends it off for good. */
const SHY = 30, POKE = 30;

type Visit = { t0: number; front: boolean; last: number; at: SaucerFrame; beam: boolean; step: number; prey: Prey; aim: { x: number; y: number }; post: null | { x: number; y: number }; stops: { x: number; y: number }[]; jump: null | { t0: number; x: number; y: number }; exit: null | { t0: number; ms: number; hop: null | { x: number; y: number }; from: SaucerFrame } };

/** What it is after: the ship (which gets away), one of the ship's satellites (which it takes), or a moon (which comes apart in its beam). */
type Prey = { kind: 'ship' } | { kind: 'sat' | 'moon'; i: number };
/** The ship's satellites, as far as the visitor cares (flight/sats). */
type Sats = { pick(): number; at(i: number, out: { x: number; y: number }): boolean; take(i: number): void };

export function createAlien(r: Rig, sats: Sats | null = null, rand: () => number = Math.random) {
  const { ship, world, mind, seq, openRef, blocked } = r;
  // A motion-trace harness replays the rocket's motion with its own stepped chance: nothing here may run or draw a number under it.
  const off = '__trace' in window;
  const plan = createAlienPlan(rand);
  let visit: Visit | null = null, space: Space3D | null = null, readyT = -1, wait = 0, forced = false, wanted: Prey['kind'] | null = null;

  const send = (f: SaucerFrame | null) => {
    const gl = f ? scrollTarget.gl : null;
    if (space && space !== gl) space.setSaucer(null);
    space = gl;
    gl?.setSaucer(f);
  };
  const spot = { x: 0, y: 0 };
  /**
   * It is never over the corner button: a place there becomes the nearest one beside it (half its length and the button's margin clear), and the streak behind
   * it is no longer than the room it has, so that does not lie across the button either. It darts from place to place, so this is one more place, not a turn.
   */
  const keepOff = (f: SaucerFrame) => {
    const b = scrollTarget.button;
    if (!b.on) return f;
    stepOut(f.x, f.y, b, b.clear + HALF, spot);
    f.x = spot.x; f.y = spot.y; f.streak = Math.min(f.streak, Math.max(0, boxGap(f.x, f.y, b) - b.clear));
    return f;
  };
  const reset = () => { if (visit && visit.step > 0 && visit.step < 3) orbitTug(ship.orbit, 0); visit = null; ship.visited = false; readyT = -1; if (space) send(null); };

  /** Its place over what it is after for the beam (under it, where that is at the top of the window), from there. */
  const over = (y: number) => ({ x: -5, y: y < OVER + 26 ? OVER : -OVER });
  const moon = { x: 0, y: 0, r: 0, z: 0 };
  /** Where what it is after is now, window px; a satellite or a moon that has gone stays where it was last seen. */
  const aim = (v: Visit) => {
    const q = v.prey;
    if (q.kind === 'ship') { v.aim.x = ship.x + ship.fxNow.ox; v.aim.y = ship.y + ship.fxNow.oy; }
    else if (q.kind === 'sat') sats?.at(q.i, v.aim);
    else { scrollTarget.moonAt(q.i, 0, moon); if (moon.r > 0) { v.aim.x = moon.x; v.aim.y = moon.y; } }
    return v.aim;
  };
  /** What to go after this time: a satellite if there is one to be had (mostly), now and then a moon, else the ship. */
  const choose = (): Prey => {
    const i = sats ? sats.pick() : -1, n = scrollTarget.moonN / 2;
    if (i >= 0 && rand() < 0.65) return { kind: 'sat', i };
    if (n >= 1 && rand() < 0.25) return { kind: 'moon', i: Math.floor(rand() * n) };
    return { kind: 'ship' };
  };
  /** The stops of a visit, each a place from the ship: spots round it, never twice on the same side running; with a beam to try, the last is over it. */
  const stops = (beam: boolean) => {
    const out: { x: number; y: number }[] = [];
    let a = rand() * 2 * Math.PI;
    for (let i = beam ? Math.round((BEAM.on - 0.3 - T.peek) / HOLD) : Math.ceil((T.zip - T.peek) / HOLD); i > 0; i--) {
      a += Math.PI * (0.55 + 0.9 * rand());
      const d = 24 + 16 * rand();
      out.push({ x: d * Math.cos(a), y: d * Math.sin(a) });
    }
    return out;
  };

  /**
   * Where it is `u` seconds in. It does not fly so much as be somewhere and then somewhere else: out from behind the planet, then a string of darts to
   * spots round the ship with a dead stop at each. The planet and the ship move, so it is worked out afresh each frame.
   */
  const along = (v: Visit, u: number): SaucerFrame => {
    const p = scrollTarget.pos, { x: sx, y: sy } = aim(v);
    const hid = { x: p.cx - 0.3 * p.r, y: p.cy - 0.2 * p.r };
    const peek = { x: p.cx - 0.87 * (p.r + 4), y: p.cy - 0.5 * (p.r + 4) };
    let x: number, y: number, a = 0, s = 1, streak = 0, heading = 0;
    if (u < T.peek) {
      const k = easeOut(clamp(u / T.out, 0, 1));
      x = lerp(hid.x, peek.x, k); y = lerp(hid.y, peek.y, k); a = -12; s = 0.82;
    } else {
      // the stop it is at, and the one it came from (once the ship has broken away, it stays where it was left)
      const last = v.stops.length - 1, n = Math.min(last, Math.floor((u - T.peek) / HOLD));
      const at = (i: number) => (i < 0 ? peek : i === last && v.post ? v.post : i === last && v.beam ? { x: sx + over(sy).x, y: sy + over(sy).y } : { x: sx + v.stops[i]!.x, y: sy + v.stops[i]!.y });
      const from = at(n - 1), to = at(n), k = easeOut(clamp((u - T.peek - n * HOLD) / DART, 0, 1)), dx = to.x - from.x, dy = to.y - from.y;
      x = lerp(from.x, to.x, k); y = lerp(from.y, to.y, k);
      if (k < 1) { a = (Math.atan2(dy, dx) * 180) / Math.PI; heading = (Math.atan2(dx, -dy) * 180) / Math.PI; streak = Math.min(30, 0.6 * Math.hypot(dx, dy)) * (1 - k); }
      else a = Math.sin(u * 5) * 3;
    }
    // Poked or crowded by the pointer, it is somewhere else for a moment.
    if (v.jump) {
      const q = (v.last - v.jump.t0) / 1000, k = q < DART ? easeOut(q / DART) : q < 0.7 ? 1 : 1 - easeOut(clamp((q - 0.7) / DART, 0, 1));
      x += v.jump.x * k; y += v.jump.y * k;
      if (q > 0.7 + DART) v.jump = null;
    }
    x = clamp(x, r.geo.xBand() - world.tune.size / 2 + HALF, world.dims.cw - HALF); y = Math.max(12, y);
    // Behind the planet and the ring until it is clear of the ring on screen, in front from then on.
    if (!v.front && u > T.peek && (Math.hypot(x - p.cx, y - p.cy) > REACH * p.r + HALF || u >= T.peek + HOLD)) v.front = true;
    const Rw = (p.r * (scrollTarget.camD - scrollTarget.zp)) / scrollTarget.camD;
    const z = scrollTarget.zp + (v.front ? 1.9 : -1.9) * Rw;
    if (v.beam) {
      // The beam: on, flickering as the ship pulls on it, gone; it shakes as it loses the ship, and is not there at all for moments after.
      const pull = u > BEAM.away ? (0.55 + 0.45 * Math.sin(u * 70)) * (1 - smooth(clamp((u - BEAM.away) / (BEAM.off - BEAM.away), 0, 1))) : 1;
      const k = smooth(clamp((u - BEAM.on) / 0.25, 0, 1)) * pull, lost = u > BEAM.off && u < BEAM.zip - 0.3;
      return keepOff({ x, y, z, a: u > BEAM.away && u < BEAM.off ? Math.sin(u * 30) * 7 * pull : a, s, lights: !lost || Math.floor((u - BEAM.off) / 0.16) % 2 === 1, streak, heading,
        beam: k > 0.01 ? { x: sx, y: sy, k } : undefined });
    }
    const blink = u > T.blink[0] && u < T.blink[1];
    return keepOff({ x, y, z, a, s, lights: !blink || Math.floor((u - T.blink[0]) / 0.18) % 2 === 1, streak, heading });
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
      return { ...f, beam: undefined, x: f.x + h.x * k, y: f.y + h.y * k, a: f.a + Math.sin(k * Math.PI * 3) * 22, lights: Math.floor(dt / 45) % 2 === 0 };
    }
    dt -= hopT;
    const k = dt / e.ms;
    if (k >= 1) return null;
    const x0 = f.x + (h?.x ?? 0), y0 = f.y + (h?.y ?? 0), q = k * k * k;
    const dx = Math.min(30, world.dims.cw - HALF - x0), dy = -(y0 + 60);
    return { ...f, beam: undefined, x: x0 + dx * q, y: y0 + dy * q, a: (Math.atan2(dy, dx) * 180) / Math.PI, lights: true, streak: Math.min(70, Math.hypot(dx, dy) * 3 * k * k * 0.12), heading: (Math.atan2(dx, -dy) * 180) / Math.PI };
  };

  /** May it set out now? Only in a settled chase with the planet out and room beside the ship. */
  const ready = () => ship.phase === 'chase' && !ship.landWanted && ship.r3d && !seq.s.stacked && !r.booster.busy() && !!scrollTarget.gl && scrollTarget.shown && scrollTarget.pos.r > 1;
  /** A ship in orbit is settled once it has slowed, and worth going after as it comes round in front, out to the left of the planet: the slow end of its orbit is ahead of it. Not while it turns up over the poles: that roll is its own moment. */
  const settled = () => (ship.orbit.on ? orbitSettled(ship.orbit) && !orbitTurning(ship.orbit) && !scrollTarget.stow.busy && !scrollTarget.stow.cargo && ship.poiseK === 0 && ship.orbit.z > 0 && ship.x < scrollTarget.pos.cx - 0.7 * scrollTarget.pos.r : ship.ctl.station);
  const near = (x: number, y: number) => !!mind.mouse && Math.hypot(mind.mouse.x - x, mind.mouse.y - y) < SHY;

  /** Each frame, before the ship is drawn, so that one render takes both. */
  const frame = (t: number) => {
    if (off) return;
    // Not let fly, or the tab is hidden: nothing is drawn. With the flight over or the menu open none sets out; one that is about then is not cut off, it is away
    // up off the window at once, as when the ship is called home.
    if (blocked() || document.hidden || ((ship.phase === 'pad' || openRef.current) && !visit)) { reset(); return; }
    if (!visit) {
      if (ship.orbit.on) plan.orbits(ship.orbit.pass, world.tune.alien);
      if (!(plan.due || forced) || !ready() || !(ship.orbit.on ? settled() : forced || (settled() && t - ship.launchT > 3000))) { readyT = -1; return; }
      if (readyT < 0) { readyT = t; wait = forced ? 0 : 600 + rand() * 2000; }
      if (t - readyT < wait) return;
      plan.spend(); forced = false; readyT = -1;
      const pick = ship.orbit.on ? choose() : ({ kind: 'ship' } as const), beam = ship.orbit.on;
      // (a check may ask for one kind: the first satellite in view, or the first moon)
      const prey: Prey = !beam || !wanted || wanted === 'ship' ? (wanted === 'ship' ? { kind: 'ship' } : pick) : wanted === 'sat' ? ((sats?.pick() ?? -1) >= 0 ? { kind: 'sat', i: sats!.pick() } : pick) : { kind: 'moon', i: 0 };
      wanted = null;
      visit = { t0: t, front: false, last: t, at: { x: ship.x, y: ship.y, z: 0, a: 0, s: 1, lights: true, streak: 0, heading: 0 }, exit: null, beam, step: 0, post: null, stops: stops(beam), jump: null, prey, aim: { x: ship.x, y: ship.y } };
      r.logEv(t, `a visitor peeks out (after ${prey.kind === 'ship' ? 'the ship' : prey.kind === 'sat' ? 'a satellite' : 'a moon'})`);
    }
    const v = visit, u = (t - v.t0) / 1000;
    v.last = t; ship.visited = true; // (the ship opens no hatch while it is about: rocketParts3d, by way of the frame's `park`)
    if (!scrollTarget.gl) { reset(); return; }
    if (ship.phase !== 'chase' || ship.landWanted || openRef.current) leave(t, ZIP_HOME * 1000);
    let f: SaucerFrame | null;
    if (v.exit) { f = exit(v, t); if (f) keepOff(f); }
    else {
      f = along(v, u);
      v.at = f;
      // Not while it is still behind the planet's disc, where there is nothing to see.
      if (u > T.out * 0.7 && !v.jump && near(f.x, f.y)) {
        // crowded by the pointer: it is suddenly a good way off, on the far side of itself from the pointer
        const m = mind.mouse!, d = Math.hypot(f.x - m.x, f.y - m.y) || 1;
        v.jump = { t0: t, x: ((f.x - m.x) / d) * 60, y: ((f.y - m.y) / d) * 60 - 14 };
      }
      if (u >= (v.beam ? BEAM.zip : T.zip)) leave(t, ZIP * 1000);
      else if (v.beam && v.prey.kind !== 'ship') {
        // A satellite in the beam is simply not there any more; a moon comes apart in it. Either way the visitor has what it came for, or has not, and goes.
        if (v.step === 0 && u >= BEAM.away) {
          v.step = 3; v.post = { x: f.x, y: f.y };
          if (v.prey.kind === 'sat') sats?.take(v.prey.i); else { scrollTarget.blastMoon(v.prey.i); r.logEv(t, 'a moon comes apart in the beam'); }
        }
      } else if (v.beam) {
        // What the beam does to the ship: held back and shuddering, then away on its engine, then its own pace again.
        if (v.step === 0 && u >= BEAM.held) { v.step = 1; orbitTug(ship.orbit, -0.6); ship.jinkT = t; r.logEv(t, 'the visitor has the ship in its beam'); }
        else if (v.step === 1 && u >= BEAM.away) { v.step = 2; v.post = { x: f.x, y: f.y }; orbitTug(ship.orbit, 1.3); ship.jinkT = t; r.logEv(t, 'the ship breaks away'); }
        else if (v.step === 2 && u >= BEAM.off + 0.8) { v.step = 3; orbitTug(ship.orbit, 0); scrollTarget.stow.escapes++; }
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
  // A press on it (or as good as): it flickers and is gone. The press itself goes on to whatever is under it.
  const poke = (e: PointerEvent) => {
    const v = visit;
    if (off || !v || v.exit || Math.hypot(e.clientX - v.at.x, e.clientY - v.at.y) > POKE) return;
    r.logEv(r.time.clock, 'the visitor is poked');
    leave(r.time.clock, ZIP * 1000, { x: e.clientX < v.at.x ? 9 : -9, y: -6 });
  };
  window.addEventListener('pointerdown', poke, { capture: true, passive: true });
  // Debug hook for checks: `next dev` only. `go()` calls one in at the next chance, whatever the slider and the flight count say.
  const dbg = window as unknown as { __alien?: unknown };
  if (process.env.NODE_ENV !== 'production') dbg.__alien = { go: (after: Prey['kind'] | null = null) => { forced = true; wanted = after; r.start(); }, state: () => (visit ? { ...visit.at, u: (r.time.clock - visit.t0) / 1000, front: visit.front, leaving: !!visit.exit } : null), due: () => plan.due };

  const dispose = () => {
    unwatch();
    reset();
    document.removeEventListener('visibilitychange', hidden);
    window.removeEventListener('pointerdown', poke, { capture: true });
    delete dbg.__alien;
  };
  return { frame, reset, dispose, busy: () => !!visit };
}
