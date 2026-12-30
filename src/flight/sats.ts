/**
 * The ship's satellites. Not on every flight: only once it has been in its slow orbit a good while (far longer from the second flight of a visit
 * on), and never with the visitor about, so that there is not always a mess round the planet. Then it turns upright on its thrusters, opens its nose hatch and lets out three or four of them, one
 * after another and unhurried (once a flight); then it shuts the hatch and turns back to its way. They fall back to places spread evenly round
 * the orbit. When they have spread, two rocks come in from the page's side and strike them; a press on a satellite in front of the planet blows one apart too.
 * The pieces can set off the rest, and the moons, and can reach the ship: then it comes apart, the flight ends and a new one is brought to the pad.
 * The maths is core/swarm, the solids are sats3d, the hatch is rocketParts3d; this owns when it all happens, the press and what the moons and
 * the ship are to the pieces. All cleared when the ship is back on the pad.
 */
import { scrollTarget } from '../ScrollTarget';
import { drawnUnder } from '../core/geometry';
import { ORBIT_LAP, SATS_VIEW, orbitSeen, orbitSettled } from '../core/orbit';
import { type Obstacle, type Point, SHIP, ahead, blow, clearSwarm, createSwarm, hunt, launch, stepSwarm, swarmBusy, throwRock, wreck } from '../core/swarm';
import type { Space3D } from '../planet3d';
import type { Rig } from './rig';

/** How many come out, how long between one and the next out of the hatch (ms), and how near a press must be (px). */
const FEW = 3, MANY = 4, APART = 1900, REACH = 11;
/** How long in its slow orbit before they are due, ms: on the first flight of a visit, and on the ones after it. */
const WAIT = 40000, WAIT_LATER = 90000;
/** How fast one leaves the hatch, px/s, and the beat between the hatch standing open and the first, ms. */
const EJECT = 13, FIRST = 700;
/** How long the hatch is waited for before the train is given up (the ship's own gear may have it), how long it stays open after the last, and how long after that the ship still stands (the hatch shuts), ms. */
const HATCH_WAIT = 40000, SHUT_AFTER = 900, STAND_AFTER = 1300;
/** After the last is out, this long for them to spread before the rocks come, and how long they will wait for a target in view, ms. */
const SPREAD = 9000, AIM_WAIT = 9000;
/** How long each rock is on its way, s. */
const ROCK_TIME = [4.2, 5.4];
/** A cloud of pieces this old sends one after a ship that is to be hit, s; and after the first time in a visit, how often a ship is to be. */
const HUNT_AFTER = 3, LATER = 0.3;
/** From the ship coming apart to the end of the flight, ms. */
export const LOST_MS = 2600;

export function createSats(r: Rig, rand: () => number = Math.random) {
  const { ship, blocked, world, seq } = r;
  const bay = scrollTarget.stow;
  // A motion-trace harness replays the rocket's motion with its own stepped chance: nothing here may run or draw a number under it.
  const off = '__trace' in window;
  const sw = createSwarm(rand);
  const moons: Obstacle[] = [{ x: 0, y: 0, z: 0, r: 0 }, { x: 0, y: 0, z: 0, r: 0 }], clouds: Obstacle[] = [{ x: 0, y: 0, z: 0, r: 0 }, { x: 0, y: 0, z: 0, r: 0 }];
  const seen = { x: 0, y: 0, r: 0, z: 0 };
  const mark: Obstacle = { x: 0, y: 0, z: 0, r: 0 }, from: Point = { x: 0, y: 0, z: 0 }, there2: Point = { x: 0, y: 0, z: 0 };
  const train = { far: 0, inc: 0, ax: 0, th: 0 };
  let space: Space3D | null = null, left = 0, apart = 0, first = true, next = 0, done = false, forced = false, swallowUntil = 0, trips = 0, home = true, slowAt = -1;
  let askedAt = 0, shutAt = 0, rocksAt = -1, aimBy = 0, thrown = 0;
  // whether the ship is to be hit by this cloud (null: there is none), how old the cloud is, s, and whether one has been this visit
  let doomed: boolean | null = null, cloud = 0, struckEver = false;

  const send = (on: boolean) => {
    const gl = on ? scrollTarget.gl : null;
    if (space && space !== gl) space.setSats(null);
    space = gl;
    gl?.setSats(sw);
  };
  const reset = () => { clearSwarm(sw); left = 0; ship.poise = 0; done = false; forced = false; shutAt = 0; rocksAt = -1; doomed = null; cloud = 0; bay.cargo = 0; if (space) send(false); };

  /** What ScrollTarget has in slot `i`, moved to the planet's middle, its depth in px like the swarm's. */
  const look = (i: number, out: Obstacle) => {
    seen.z = scrollTarget.zp;
    scrollTarget.moonAt(i, 0, seen);
    const p = scrollTarget.pos;
    out.r = seen.r; out.x = seen.x - p.cx; out.y = seen.y - p.cy; out.z = ((seen.z - scrollTarget.zp) * scrollTarget.camD) / (scrollTarget.camD - scrollTarget.zp);
  };

  /** A step of the swarm, with the moons as they are. `aim`: the ship, where pieces may hit it. */
  const step = (dt: number, aim: Obstacle | null) => {
    const n = scrollTarget.moonN / 2;
    for (let i = 0; i < moons.length; i++) {
      if (i < n) { look(i, moons[i]); look(n + i, clouds[i]); }
      else moons[i].r = clouds[i].r = 0;
    }
    const struck = stepSwarm(sw, dt, scrollTarget.pos.r, moons, clouds, aim);
    for (let i = 0; i < moons.length; i++) if (struck & (1 << i)) { r.logEv(r.time.clock, 'a piece strikes a moon'); scrollTarget.blastMoon(i); }
    return struck;
  };

  /** Not hidden behind the planet's disc. */
  const front = (b: Point) => b.z >= 0 || Math.hypot(b.x, b.y) >= scrollTarget.pos.r;
  /** Where a satellite will be is a place to hit it in view: not hidden, in the strip and the window. */
  const inView = (b: Point) => {
    const p = scrollTarget.pos, x = p.cx + b.x, y = p.cy + b.y;
    return front(b) && x > scrollTarget.glLeft + 24 && x < world.dims.cw - 20 && y > 40 && y < world.dims.vh - 40;
  };
  /** The two rocks, from the strip's left at two heights, each for a satellite of its own that will be in view. True once both are on their way. */
  const rocks = (anyway: boolean) => {
    const p = scrollTarget.pos;
    for (let i = 0; i < sw.sats.length && thrown < 2; i++) {
      if (!sw.sats[i].live || sw.rocks.some((k) => k.live && k.prey === i) || !(anyway || inView(ahead(sw, i, ROCK_TIME[thrown], there2)))) continue;
      from.x = scrollTarget.glLeft + 6 - p.cx; from.z = 0.8 * p.r;
      from.y = Math.min(world.dims.vh - 30, Math.max(30, p.cy + (thrown ? 2.1 : -2.3) * p.r)) - p.cy;
      if (throwRock(sw, from, i, ROCK_TIME[thrown]) && !thrown++) r.logEv(r.time.clock, 'two rocks come in');
    }
    return thrown >= 2;
  };

  /** The ship comes apart where it is: it is gone at once, the flight a little later. */
  const lose = (t: number) => {
    const o = ship.orbit;
    train.far = o.far; train.inc = o.inc; train.ax = o.ax; train.th = o.th;
    wreck(sw, mark, train);
    struckEver = true; ship.lostT = t; o.on = false; ship.poise = 0; ship.man = null; ship.landWanted = false; left = 0; rocksAt = -1; shutAt = 0; bay.cargo = 0;
    r.draw.drop3d(); r.draw.streaksLive(false);
    const { rocketEl, plasmaEl, splashEl } = r.els;
    rocketEl.style.visibility = 'hidden'; rocketEl.dataset.hit = '0'; plasmaEl.style.opacity = splashEl.style.opacity = '0';
    r.logEv(t, 'the ship is hit and comes apart');
  };
  /** The flight ends, and the truck brings a new stack to the pad as it did the first. */
  const over = () => {
    ship.lostT = -1; ship.scorch = ship.scorchTo = 0; ship.landWanted = false; ship.homing = false;
    r.flight.finishLand('lost');
    if (seq.s.booster && seq.s.mode === 'fly') seq.send({ type: 'work', work: 'delivery' });
    reset();
  };

  /** Each frame, before the ship is drawn, so that one render takes both. `company`: the visitor is about, and the ship is let be. */
  const frame = (t: number, dt: number, company = false) => {
    if (off) return;
    if (ship.phase === 'pad' || blocked()) { reset(); home = true; slowAt = -1; return; }
    if (home) { home = false; trips++; }
    if (slowAt < 0 && orbitSettled(ship.orbit)) slowAt = t;
    const p = scrollTarget.pos, o = ship.orbit, there = !!scrollTarget.gl && scrollTarget.shown && p.r > 1;
    if (ship.lostT >= 0) {
      if (t - ship.lostT >= LOST_MS) over();
      else if (there) { step(dt, null); send(true); }
      return;
    }
    const flying = ship.phase === 'chase' && !ship.landWanted && o.on;
    const x = ship.x + ship.fxNow.ox, y = ship.y + ship.fxNow.oy;
    mark.x = x - p.cx; mark.y = y - p.cy; mark.z = o.z;
    const seenShip = front(mark) && x < world.dims.cw - 12;
    // Out they come once the ship has been round long enough, has nothing else out, and has enough of its pass in front still ahead for them to be seen leaving it.
    const due = !done && slowAt >= 0 && orbitSettled(o) && t - slowAt >= (trips > 1 ? WAIT_LATER : WAIT);
    if (left === 0 && there && flying && (forced || (due && !company && !bay.busy && orbitSeen(o, p.r, SATS_VIEW, world.dims.cw, world.dims.vh, o.z > 0.7 * p.r && x < p.cx + 0.2 * p.r)))) {
      left = FEW + Math.floor(rand() * (MANY - FEW + 1)); next = askedAt = t; done = true; forced = false; first = true;
      // their places: evenly round the orbit, the ship's own among them (s behind it, one after the other)
      apart = ORBIT_LAP / (left + 1);
      // one orbit for the whole train, or a change of the ship's while it is letting them out would scatter them
      train.far = o.far; train.inc = o.inc; train.ax = o.ax;
      r.logEv(t, 'the ship opens its hatch for its satellites');
    }
    if (left > 0) {
      if (!flying || t - askedAt > HATCH_WAIT) left = 0;
      // one at a time out of the open hatch, while we can see it (with no 3D ship there is no hatch to wait for)
      else if (first && there && seenShip && (bay.open || !ship.r3d)) { first = false; next = t + FIRST; }
      else if (!first && there && t >= next && seenShip && (bay.open || !ship.r3d)) {
        const out = bay.open && ship.r3d;
        from.x = (out ? bay.x : x) - p.cx; from.y = (out ? bay.y : y) - p.cy; from.z = o.z + (out ? 6 : 0);
        train.th = o.th;
        left = launch(sw, train, from, p.r, left * apart, out ? bay.dx * EJECT : 0, out ? bay.dy * EJECT : 0) < 0 ? 0 : left - 1;
        next = t + APART;
        if (!left) { shutAt = t + SHUT_AFTER; rocksAt = t + SPREAD; aimBy = rocksAt + AIM_WAIT; thrown = 0; }
      }
    }
    // It stands upright from the moment they are due until the hatch has shut behind the last, and the hatch opens only once it stands.
    ship.poise = flying && (left > 0 || t < shutAt + STAND_AFTER) ? 1 : 0;
    // The hatch is spoken for from when they are due until they are out: the ship's own gear does not start meanwhile.
    bay.cargo = !flying ? 0 : left > 0 ? (ship.poiseK >= 0.98 || !ship.r3d ? 2 : 1) : t < shutAt ? 2 : due && !company ? 1 : 0;
    if (rocksAt >= 0 && t >= rocksAt) {
      if (!flying || !sw.sats.some((b) => b.live)) rocksAt = -1;
      else if (there) rocksAt = rocks(t >= aimBy) || t >= aimBy ? -1 : t + 250;
    }
    if (!swarmBusy(sw)) { doomed = null; cloud = 0; if (space) send(false); return; }
    if (there) {
      let pieces = 0;
      for (const b of sw.pieces) if (b.live) pieces++;
      if (!pieces) { doomed = null; cloud = 0; }
      else { doomed ??= !struckEver || rand() < LATER; cloud += dt; }
      // Only a ship in its slow orbit, seen, going nowhere and with nobody else about can be hit.
      let aim: Obstacle | null = null;
      if (doomed && flying && !company && ship.r3d && !ship.homing && !o.hurry && !seq.s.stacked && seenShip && orbitSettled(o)) {
        mark.r = Math.max(7, 0.3 * 27.2 * (world.tune.size / 24) * ship.shown);
        aim = mark;
        if (sw.hunter < 0 && cloud > HUNT_AFTER) hunt(sw, mark);
      }
      if (step(dt, aim) & SHIP) lose(t);
    }
    send(true);
  };

  const pop = (i: number) => { if (!blow(sw, i)) return false; r.logEv(r.time.clock, 'a satellite blows up'); r.start(); return true; };

  // A press on a satellite is taken here, before the planet's grab or anything else sees it, and the click that follows it is swallowed. Any other press goes by.
  const onDown = (e: PointerEvent) => {
    swallowUntil = 0;
    // Only while the planet may be grabbed too, and the ship is whole and staying: what is leaving, or gone, takes no press.
    if (e.pointerType !== 'mouse' || e.button !== 0 || !scrollTarget.gl || !scrollTarget.ready || scrollTarget.dragging || ship.phase !== 'chase' || ship.lostT >= 0) return;
    if ((e.target as Element | null)?.closest?.(`a, button, input, textarea, select, summary, label, [role="button"], [role="dialog"], .rocket, ${r.at.current.pill}`)) return;
    // Where they are drawn; `live` again here, since nothing redraws the places of one that has gone while the canvas is idle.
    const best = drawnUnder(scrollTarget.satsSeen, e.clientX, e.clientY, REACH, (i) => sw.sats[i]?.live === true);
    if (best < 0 || !pop(best)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    swallowUntil = performance.now() + 700;
  };
  const onClick = (e: MouseEvent) => {
    if (performance.now() > swallowUntil) return;
    swallowUntil = 0; e.preventDefault(); e.stopImmediatePropagation();
  };
  if (!off) { addEventListener('pointerdown', onDown, true); addEventListener('click', onClick, true); }

  // Debug hook for checks: `next dev` only. `go()` lets them out at the next chance in orbit, `pop(i)` blows one up.
  const dbg = window as unknown as { __sats?: unknown };
  if (process.env.NODE_ENV !== 'production') dbg.__sats = {
    go: () => { forced = true; r.start(); }, pop, rocks: () => { rocksAt = 0; aimBy = 0; thrown = 0; r.start(); },
    state: () => ({
      left, cargo: bay.cargo, open: bay.open, mouth: { x: bay.x, y: bay.y }, lost: ship.lostT >= 0, doomed, cloud, hunter: sw.hunter,
      rocks: sw.rocks.flatMap((k) => (k.live ? [{ x: scrollTarget.pos.cx + k.x, y: scrollTarget.pos.cy + k.y, z: k.z, prey: k.prey }] : [])),
      sats: sw.sats.flatMap((b, i) => (b.live ? [{ i, x: scrollTarget.pos.cx + b.x, y: scrollTarget.pos.cy + b.y, z: b.z, front: front(b) }] : [])),
      pieces: sw.pieces.filter((b) => b.live).length,
    }),
  };

  const dispose = () => {
    reset();
    removeEventListener('pointerdown', onDown, true); removeEventListener('click', onClick, true);
    delete dbg.__sats;
  };
  /** For the visitor (flight/alien): a satellite it could go after, in view on our side of the planet (-1: none); where one is, window px; and one taken, with no pieces. */
  const pick = () => {
    const p = scrollTarget.pos;
    for (let i = 0; i < sw.sats.length; i++) { const b = sw.sats[i]; if (b.live && b.z > 0 && p.cx + b.x < r.world.dims.cw - 30 && p.cy + b.y > 30) return i; }
    return -1;
  };
  const at = (i: number, out: { x: number; y: number }) => { const b = sw.sats[i], p = scrollTarget.pos; if (!b?.live) return false; out.x = p.cx + b.x; out.y = p.cy + b.y; return true; };
  const take = (i: number) => { const b = sw.sats[i]; if (b?.live) { b.live = false; r.logEv(r.time.clock, 'a satellite is taken'); } };
  return { frame, reset, dispose, busy: () => left > 0 || ship.lostT >= 0 || swarmBusy(sw), pick, at, take };
}
