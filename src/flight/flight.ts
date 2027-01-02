/** The flight itself: liftoff, the two frames (chasing, coming home), the landing's start and end, and the click manoeuvre that runs on top. */
import { scrollTarget } from '../ScrollTarget';
import { clamp, lerp, smooth, wrap } from '../core/math';
import { BELLY, DEORBIT, STEP, deorbitMs, fallSpeed } from '../core/physics';
import { HOME_ROOM, HOME_WAIT, ORBIT_STAYS, QUIET_MS, SATS_WAIT, flipRoom, gearFirst, orbitCalm, orbitLeaves, orbitLeavesOver, orbitQuiet, orbitSettled, orbitTurnAgain, orbitTurning, orbitView } from '../core/orbit';
import { LAP_EASE, LAP_LEAD, LOOK_EASE, LOOK_QUICK, LOOK_QUICK_ACC, LOOK_RATE, SALUTE_S, type LapCard, lapBegins, lapDeal, lapDeck, lapHomeTime, lapMoveMay, lapOut, lapShuffle, lookBegins, lookSide, lull, lullFlight, saluteBank, saluteDue, saluteHad, turnStep, worldActHold } from '../core/arc';
import { lastTurn } from '../core/swarm';
import { bankKeys, emitMs, jetSpeed, jets, maxRollRate, nose, tail } from '../assets/polar-handoff';
import { debrisAt, dodge } from '../assets/dodge';
import { type Fx, NO_FX, gear } from '../core/state';
import { extrasOn } from '../core/extras';
import { callWaits, lookFits, mayLap, maySalute, mayTurn, rollFits } from '../core/asks';
import { wayClear } from '../core/keepout';
import { SCORCH_MAX, scorchStep } from '../core/wear';
import { BURN_PUFF, burnPuffVx, burnPuffVy } from './atmos';
import { MARK_LIFE, MARK_SIZE } from './particles';
import type { Rig } from './rig';

/**
 * The streak a flight home leaves across the sky: the plasma's own glow, washed out. Its colour goes with the plasma's (the stylesheet's --rocket-plasma-warm):
 * 1 the warm one, 0 a light grey.
 */
const TRAIL = 'color-mix(in oklab, color-mix(in oklab, #f2a24e 55%, var(--paper)) clamp(0%, var(--rocket-plasma-warm, 1) * 100%, 100%), color-mix(in oklab, var(--muted) 34%, var(--paper)))';
/**
 * The turn out of orbit (core/physics DEORBIT): its retro puffs come this far apart, ms, and last and grow this far toward the ones it makes in air (0 to 1; the
 * short ones are hardly seen here); the thrusters that then swing the nose round fire this far apart, ms.
 */
const RETRO_GAP = 62, RETRO_PUFF = 0.7, SWING_GAP = 90;
/**
 * The jets of the turn up over the poles (assets/polar-handoff): two short bursts of pulses, each pulse a puff at the nose and one at the tail. A pulse this late, ms
 * (a slow frame), is dropped. Their puffs last and grow this far toward the ones it makes in air (0 to 1): the short ones of the braking turn are hardly seen here.
 */
const PULSES = jets.length * emitMs.length, JET_LATE = 120, JET_PUFF = 0.7;
const pulseAt = (i: number) => jets[Math.floor(i / emitMs.length)]![0] + emitMs[i % emitMs.length]!;
/**
 * The step aside (assets/dodge): what is left of one that is called off eases away in this long, ms; where its thrusters sit, as the hull points of the other
 * puffs (toward the nose, across); and how many times longer their puffs last than the pack has them (150 ms is hardly seen here: this is as long as the puffs of
 * the turn up over the poles).
 */
const DODGE_OFF = 600, PORT_U = 0.52, PORT_S = 0.5, STEP_PUFF = 1.75;
/**
 * Quiet laps (core/arc): a roll waits for this long a quiet stretch in clear view, s (whatever of the ship's own was due has begun by then, and goes first); it
 * looks this far ahead for the end of its clear view and looks again this often, s; it does not begin within this long of the last act round the planet, ms
 * (satellites, wreckage, a relay, a salvage: flight/sats stamps each); called off by something it could not see coming, it goes home at up to the turn up over
 * the poles' own rate, gathered at this many deg/s2 (never a quick twirl); and a call home waits no longer than this for it, ms. With a wait at the reach tuned
 * in (--rocket-orbit-dwell) the quiet stretch may have begun behind the planet, and a move waits only this long in clear view, s (long enough for the gear, which
 * opens on the same view, to have gone first). Dealt from the deck (--rocket-lap-deck), a lap gets its card as it comes into view, no more than this long
 * after the first moment it could, s, or goes without: what is left of a view part spent says nothing of the room the orbit has for a roll.
 */
const LAP_CALM = 0.5, LAP_LOOK = 14, LAP_AGAIN = 0.25, ACT_REST = 8000, LAP_QUICK = 60, HOME_HOLD = 4000, LAP_SEEN = 0.15, LAP_FRESH = 0.2;
/**
 * A host's cue for the turn up over the poles, on a flight that has made its own: the orbit goes back to where it turns from with the engine lit for as long
 * as any change of orbit lights it, s (core/orbit BURN), and begins to this many ms after its mark, in view in front of the planet. Not at the mark itself as
 * the orbit's own changes do: going back, the mark moves away under the ship, which up to a second and a half after it would cross it again and be counted
 * round a second time; and not late in the lap, where the next change is being reckoned. In between there are some seconds to either side.
 */
const TURN_BURN = 1.9, TURN_AFTER = 3000;
/** The bay's own rest between two openings (the 3D parts keep the same number, as seconds), and how long overdue an opening is still waited for, ms. */
const GEAR_AGAIN = 45000, GEAR_LATE = 30000;
/**
 * The salute (core/arc): the clear view it wants beyond its own time, s; how far the ship's middle keeps from the corner button, px beyond half its own length;
 * where along the hull its two puffs come from; the rate it levels at when something cuts it short, deg/s; and the least a lap takes with the page at rest, s
 * (the orbit's mark, where a small change of orbit lights the engine, comes round no sooner: the salute is given with the engine dark).
 */
const SALUTE_MORE = 0.6, SALUTE_KEEP = 40, WING_U = 0.15, SALUTE_OFF = 60, LAP_SHORT = 11;
/**
 * A long stay's second turn up over the poles wants this long with nothing going on, s, and at least this long before the long idle's call home, ms. A page's own
 * salute that is due asks the bay to stay shut for at most this long, ms: one that finds no room does not keep the gear in for good.
 */
const SECOND_REST = 20, SECOND_ROOM = 30000, SALUTE_ASK = 60000;
/**
 * A puff of the salute's, in px where the camera draws the ship at its flat size (both grow with ship.zK): how far it gets before it is gone (let off at up to
 * jetSpeed x 170 px/s, slowed by the 3D flier's drag of 3 a second over its 0.26 s: 25.4) and how big it is by then (flame3d: 3.5 x 1.015 in radius). Those are
 * an unmarked puff's: a marked one (--rocket-puff-mark) lasts longer and grows larger (flight/particles), and `puffFar`, `puffR` are what it comes to.
 */
const PUFF_FAR = 26, PUFF_R = 4, PUFF_S = 0.263, PUFF_DRAG = 3;
const puffFar = (mark: number) => (PUFF_FAR * (1 - Math.exp(-PUFF_DRAG * PUFF_S * (1 + MARK_LIFE * mark)))) / (1 - Math.exp(-PUFF_DRAG * PUFF_S)), puffR = (mark: number) => PUFF_R * (1 + MARK_SIZE * mark);
/** How wide the porthole's iris is at rest and how much wider it can go, as the drawing has them. */
const IRIS = dodge.keys[0][1], IRIS_MORE = 1 - IRIS;

export function createFlight(r: Rig) {
  const { ship, world, mind, vap, cnt, docEl, seq, logEv, now, dbg } = r;
  const { layerEl, rocketEl, plasmaEl } = r.els;
  const { gx, bodyHalf, sPad, xBand, pillBlocks, earthOf, headVec, nozzle, groundY, parkY, catchY, landY, artY } = r.geo;
  const { emit, rcsPuff, rcsSpot, rcsAxial, rcsSide, burst, RCS } = r.fx;
  const { measurePad, thumb } = r.page;
  const { setShiver } = r.vapor;
  const { art, render, drawRoll, rollHome, drop3d, streaksLive, lead, still } = r.draw;
  const { planAvoid, stepChase, stepLand, clampChase, jinkAway, went } = r.phys;
  const { endCountUi } = r.count;
  /** Where the turn up over the poles stood at the last frame (core/orbit `turn`), for the log. */
  let turnWas = 0;
  /** Whether it was in orbit at the last frame of the chase, for the host's `orbit` moment. */
  let orbiting = false;
  /** When the glow of the fall may start after a turn out of orbit, on the flight's clock (-1: not known yet). */
  let glowFrom = -1;

  // The click manoeuvre. Each one runs on top of whatever the rocket is doing, then it carries on.
  const manFx = (t: number): Fx => {
    if (!ship.man) return NO_FX;
    const u = (t - ship.man.t0) / ship.man.dur;
    if (u >= 1) { ship.man = null; return NO_FX; }
    const fx: Fx = { ...NO_FX };
    if (ship.man.kind === 'tumble') {
      // Engine cut, it tumbles end over end on its own momentum; the RCS brakes the spin, then the engine relights.
      fx.spin = ship.man.dir * 720 * (1 - Math.pow(1 - u, 2.2)); // whole turns: it ends the way it began, with no half turn to take back
      fx.thrust = u < 0.7 ? 0 : (u - 0.7) / 0.3;
      if (u < 0.7) fx.flame = 0.04;
      if (u > 0.15 && u < 0.85 && t - ship.man.acc > 85) {
        ship.man.acc = t; ship.man.n++;
        const s = ship.man.n % 2 ? 1 : -1, h = headVec();
        rcsPuff(t, 1, s, s * h.rx, s * h.ry, 0); rcsPuff(t, -1, -s, -s * h.rx, -s * h.ry, 0);
      }
    } else if (ship.man.kind === 'side') {
      // A sideways RCS slide with no turn (vertical where there is no room beside it): a push, a coast, a braking push.
      const e = Math.pow(Math.sin(Math.PI * u), 2);
      const sideways = xBand() < gx() - 2;
      const amp = sideways ? Math.min(46, gx() - xBand()) : 34;
      const mx = sideways ? -1 : 0, my = sideways ? 0 : ship.man.dir;
      fx.ox = mx * amp * e; fx.oy = my * amp * e;
      // The exhaust leaves the side opposite the push.
      const thruster = (ex: number, ey: number) => {
        for (const k of [-1, 1]) emit(t, ship.x + fx.ox + ex * 7 + (ey ? k * 5 : 0), ship.y + fx.oy + ey * 7 + (ex ? k * 6 : 0), ex * 140, ey * 140, 150, 0.4, 0.8, 0.85, RCS);
      };
      if (ship.man.n === 0 && u > 0.03) { ship.man.n = 1; thruster(-mx, -my); }
      if (ship.man.n === 1 && u > 0.5) { ship.man.n = 2; thruster(mx, my); }
    } else {
      // Flip and burn: it turns end for end while still drifting, fires retrograde, then pirouettes on round.
      if (u < 0.28) fx.spin = 180 * smooth(u / 0.28);
      else if (u < 0.72) { fx.spin = 180; fx.flame = 2.1; fx.brake = true; }
      else fx.spin = 180 + 180 * smooth((u - 0.72) / 0.28);
      fx.thrust = u < 0.72 ? 0 : 1;
    }
    return fx;
  };
  // The step aside from a piece of wreckage (flight/sats starts it): on top of whatever else moves the ship, a push to the side from the pair of thrusters on
  // the far side, a hold there while the piece goes by, and a slow way back onto the orbit. The orbit itself is not touched: the step is an offset to where
  // the ship is drawn and can be hit. `fx`: the frame's offsets without it. (One object is used over, so nothing is made each frame.)
  const stepFx: Fx = { ...NO_FX };
  const noStep = () => { ship.dodge.ms = -1; ship.dodge.offT = -1; ship.alarm = 0; };
  const sidestep = (t: number, dt: number, fx: Fx): Fx => {
    const d = ship.dodge;
    if (d.ms < 0) { ship.alarm = 0; return fx; }
    // (called off, its clock stops and what there is of it eases away)
    const left = d.offT < 0 ? 1 : 1 - smooth(clamp((t - d.offT) / DODGE_OFF, 0, 1));
    if (d.offT < 0) d.ms += dt * 1000;
    if (d.ms >= dodge.endMs || left <= 0) { noStep(); return fx; }
    const far = d.px * debrisAt(dodge.keys, d.ms, 2) * left;
    stepFx.spin = fx.spin + d.side * debrisAt(dodge.keys, d.ms, 3) * left; stepFx.ox = fx.ox + d.nx * far; stepFx.oy = fx.oy + d.ny * far;
    stepFx.thrust = fx.thrust; stepFx.flame = fx.flame; stepFx.brake = fx.brake;
    ship.alarm = clamp(((debrisAt(dodge.keys, d.ms, 1) - IRIS) / IRIS_MORE) * left, 0, 1);
    // The thrusters: three quick ticks, each a puff at the nose and one at the tail on the side away from the step, blowing away from it.
    let due = -1;
    while (d.offT < 0 && d.jets < dodge.jetMs.length && d.ms >= dodge.jetMs[d.jets]!) due = d.jets++; // (after a slow frame only the last tick that came due is let off)
    if (due >= 0 && d.ms - dodge.jetMs[due]! < JET_LATE) {
      const h = headVec(), k = world.tune.size * ship.sCur * ship.zK, q = dodge.puff, x = ship.x + stepFx.ox - h.rx * d.side * PORT_S * k, y = ship.y + stepFx.oy - h.ry * d.side * PORT_S * k;
      ship.rcsT.r = t;
      for (let u = -1; u <= 1; u += 2) emit(t, x + h.nx * u * PORT_U * k, y + h.ny * u * PORT_U * k, -d.nx * q.pxS, -d.ny * q.pxS, q.lifeMs * STEP_PUFF, q.s0, q.s1, q.alpha, RCS);
    }
    return stepFx;
  };
  // ---- quiet laps: a slow roll out and back, and a salute at the page's end (core/arc) ----
  // Both belong to the drawing alone (`art.lap`, `art.wag`: flight/draw adds them to the roll of the frame it sends the 3D ship); the orbit and the physics never
  // see them. Neither runs under a motion trace (`on`), so a recorded flight replays as it was. `since`: when this flight's orbit settled, and `satsOut`: its
  // satellites have been let out (flight/sats keeps both to itself; they say when satellites may come due). `calm`: seconds of quiet in clear view. `out`: the
  // roll is on its way out; `quick`: it is going home in a hurry. `clear`: seconds to the next thing that needs a side of the hull, as last looked for (`look`:
  // seconds to the next look). `wagT`: when the salute began, `puffs` how many of its two it has let off, `saluted`: this visit has had it. `askT`: since when a
  // call home has waited for the hull. `pass`, `markT`: the orbit's count of passes and when it last went up (the ship was at the orbit's mark then).
  // The deck (core/arc lapDeal): `card` is the move this lap has (null: none), `dealt` whether this view has had its deal, `seen` the seconds the ship has been
  // in view on this pass and `still` the seconds of quiet wherever it was, `moveT` when the last move ended (-1: none yet, this flight). The look at the planet:
  // `nod` is how far the nose is turned and how fast (deg, deg/s), `gaze` that it is on its way out or waiting there, `held` the seconds it has waited, `side`
  // the way it turns. `dueT`: seconds to the next reckoning of what is due, for the sky (core/arc `lull`); `gearT`: when the bay was last open or could not be.
  // A host's cues (below): `want` is the move asked for the next lap that has room for it, `hail` that a salute is asked for. `cued`: the card this lap has is
  // a host's (a small change of orbit waits while one is to come or under way, core/orbit `put`).
  const quiet = { hosted: false, on: extrasOn(), flight: -1, since: -1, satsOut: false, calm: 0, out: false, quick: false, clear: 0, look: 0, wagT: -1, puffs: 0, saluted: false, askT: -1, pass: -1, markT: -1,
    card: null as LapCard | null, dealt: false, seen: 0, still: 0, moveT: -1, nod: { a: 0, v: 0 }, gaze: false, held: 0, side: 1, dueT: 0, gearT: 0,
    want: null as 'roll' | 'look' | null, cued: false, hail: false, view: -1,
    // (the flight whose first turn up over the poles was seen made, and when; the one whose orbit has gone back since; whether the pass under way or ahead is the
    // long stay's own go-back; since when a page's own salute has been due)
    poleOf: -1, poleT: 0, againOf: -1, second: false, dueAt: -1 };
  const deck = lapDeck();
  /** The frame's offsets with the look's turn of the nose on them (one object used over, as `stepFx` is). */
  const lookFx: Fx = { ...NO_FX };
  /**
   * Seconds to the next thing that needs a side of the hull, as far as that can be told ahead: the end of the ship's clear view (it is home as it goes round behind
   * the planet, so its way out of the shadow there finds the porthole where it was), the long idle's call home, satellites coming due, and the turn up over
   * the poles free to be announced. What cannot be told ahead (a pointer's call home, wreckage) calls a roll off instead.
   */
  /** When the long idle calls a ship in orbit home, on the flight's clock (Infinity: it never does). */
  const callAt = () => (world.tune.idle > 0 ? Math.max(Math.max(mind.lastScroll, mind.engageT, mind.engT) + world.tune.idle * (document.hasFocus() ? ORBIT_STAYS : 1), mind.stayFrom + world.tune.stay) : Infinity);
  // A job of the gear's that has begun is under way (flight/sats says so each frame): the long idle's call may wait for it, for as long as --rocket-act-hold allows.
  // `busy`: satellites, rocks or wreckage have the ship (core/asks actBusy), asked when a host cues a look or a roll (flight/sats answers). `owed`: a cue for
  // the satellites, the rocks or the gear is still to begin or under way (flight/sats answers). `satsWait`, `satsFirst`: this flight's wait for its
  // satellites, ms, and whether it has them come before its gear (--rocket-sats-first, as it stood at liftoff; flight/sats sets both). `over`: this flight has had
  // all its satellites and nothing of theirs or of any wreckage is still round the planet (flight/sats answers).
  const act = { job: false, busy: () => false, owed: () => false, over: () => false, satsWait: SATS_WAIT, satsFirst: false };
  /**
   * A host has asked for the turn up over the poles (`cue('turn')`) and it has still to be made: flight/sats lets the turn go before its satellites for it.
   * `back`: on a flight that has made its turn, this pass is the one to take the orbit back on, for a host or for a long stay's second turn
   * (no move of a quiet lap begins on it meanwhile). `going`: the turn a host asked for was made unannounced and its burn is still lit (`turn` is spent as it begins).
   */
  const ask = { turn: false, back: false, going: false };
  /** A cue the flight has accepted has not begun yet, or is under way: the long idle's call waits for it (--rocket-ask-hold). */
  const owed = () => ask.turn || ask.going || quiet.want !== null || (quiet.cued && (quiet.card === 'roll' || quiet.card === 'look')) || quiet.hail || (quiet.hosted && quiet.wagT >= 0) || act.owed();
  /** The paths whose page has had its salute, this page load (--rocket-salute 2). */
  const saluted = new Set<string>();
  /** Whether the page's own salute is due, the page having been still for `rested` ms. */
  const pageSalute = (rested: number) => world.tune.salute >= 0.5 && saluteDue(mind.prevScrollY, world.dims.sh - world.dims.vh, rested, false, world.dims.vh, world.tune.bottom)
    && !saluteHad(world.tune.salute, quiet.saluted, saluted, location.pathname);
  /**
   * A long stay's second turn up over the poles (--rocket-turn-again, s after the first; once a flight, a host's go-back counting as it): ms from `t` until it
   * may be gone back for, at the next mark after that; Infinity while it is not to be. It is for a quiet orbit: the satellites' story over and nothing left round
   * the planet, nothing a host asked for still to come, no salute owed, no world's act out, and the long idle's call far enough off.
   */
  const secondIn = (t: number) => {
    const after = world.tune.turnAgain;
    if (after <= 0 || world.tune.polarTurn <= 0 || quiet.poleOf !== lull.flight || quiet.againOf === lull.flight || !act.over() || !lapMoveMay(lull.act)
      || quiet.hail || quiet.want !== null || quiet.wagT >= 0 || pageSalute(Infinity)) return Infinity;
    const at = Math.max(quiet.poleT + after * 1000, t + (SECOND_REST - lull.since) * 1000, ship.apart.satsT >= 0 ? ship.apart.satsT + QUIET_MS : 0);
    return callAt() - at < SECOND_ROOM ? Infinity : Math.max(0, at - t);
  };
  /**
   * Seconds to the next act that can be told ahead: the call home, the satellites, the turn. `cued`: it is asked for a host's own move, which the call waits
   * for, so the call is reckoned where it will be held to; the move would otherwise find no time left once the call had come due.
   */
  const dueIn = (t: number, cued = false) => {
    const ob = ship.orbit;
    const call = callAt() + (cued ? world.tune.askHold * 1000 : 0) - t;
    const sats = quiet.satsOut ? Infinity : Math.max(quiet.since + act.satsWait, ship.apart.turnT >= 0 ? ship.apart.turnT + QUIET_MS : 0) - t;
    const turn = ob.turn === 3 ? secondIn(t) : !ob.hold ? 0 : ship.apart.wait ? Infinity : ship.apart.satsT + QUIET_MS - t;
    return Math.min(call, sats, turn) / 1000;
  };
  const clearIn = (t: number, cued = false) => Math.min(orbitView(ship.orbit, scrollTarget.pos.r, world.dims.cw, world.dims.vh, LAP_LOOK), dueIn(t, cued));
  /** The hull is at its home angle: no roll, no salute and no look at the planet has it turned. What needs a side of the hull asks this (a call home, the turn's announcement, a long stay's next batch in flight/sats). */
  const level = () => art.lap.a === 0 && art.wag === 0 && quiet.nod.a === 0;
  /** Whether the hull is at its home angle, for a call home, which waits for it (`quietLap` sends it home the quick way meanwhile). What is left after HOME_HOLD is dropped, so nothing here can keep a ship up. */
  const hullHome = (t: number) => {
    if (level()) { quiet.askT = -1; return true; }
    if (quiet.askT < 0) quiet.askT = t;
    if (t - quiet.askT < HOME_HOLD) return false;
    art.lap.a = art.lap.v = art.wag = quiet.nod.a = quiet.nod.v = 0; quiet.out = quiet.gaze = false; quiet.wagT = quiet.askT = -1;
    return true;
  };
  const quietLap = (t: number, dt: number) => {
    if (!quiet.on) return;
    const ob = ship.orbit, L = art.lap, G = quiet.nod, rate = world.tune.orbitRoll, reach = world.tune.orbitReach, x = ship.x + ship.fxNow.ox, y = ship.y + ship.fxNow.oy;
    const dealt = world.tune.lapDeck >= 0.5, dwell = world.tune.orbitDwell, nod = world.tune.lapLook, nodHold = world.tune.lapLookHold, seen = dwell > 0 ? LAP_SEEN : LAP_CALM;
    // (a new flight starts with nothing of the last one's)
    if (quiet.flight !== ship.launchT) {
      quiet.flight = ship.launchT; quiet.since = -1; quiet.satsOut = quiet.out = quiet.quick = false; quiet.calm = 0; quiet.wagT = quiet.askT = -1; L.a = L.v = art.wag = 0;
      quiet.card = null; quiet.dealt = quiet.gaze = false; quiet.seen = quiet.still = quiet.held = 0; quiet.moveT = -1; G.a = G.v = 0; lapShuffle(deck); lull.since = lull.ahead = 0; lull.flight = lullFlight(lull.flight, ship.launchT, t);
      quiet.want = null; quiet.hail = ask.turn = ask.back = false; ask.going = false; // (what a host asked of the last flight is not owed by this one)
      quiet.second = false; quiet.dueAt = -1; quiet.view = -1;
    }
    const settled = orbitSettled(ob);
    if (!ob.on) quiet.since = -1; else if (settled && quiet.since < 0) quiet.since = t;
    if (ship.poise !== 0) quiet.satsOut = true;
    // (a host's turn on a flight that has made its own: each pass may be the one to go back on. Not while satellites just let out keep the turn off.)
    if (ob.pass !== quiet.pass) { quiet.pass = ob.pass; quiet.markT = t; ask.back = ask.turn && ob.turn === 3 && !ob.hold; }
    // A long stay's second turn (--rocket-turn-again) goes back by the same way as a host's: each mark asks whether this is the pass. Once a flight (`lull.flight`:
    // a landing called off begins no other), and an orbit that has already gone back, or started again, has had it.
    if (ob.on && ob.turn === 3) {
      if (quiet.poleOf !== lull.flight) { quiet.poleOf = lull.flight; quiet.poleT = t; }
      if (quiet.markT === t) { quiet.second = !ask.back && !ob.hold && level() && secondIn(t) <= 0; ask.back ||= quiet.second; }
    } else if (ob.on && ob.turn === 0 && quiet.poleOf === lull.flight && quiet.againOf !== lull.flight) {
      quiet.againOf = lull.flight;
      if (quiet.second) logEv(t, 'back to where it turns from, to go up over the poles again');
    }
    // No act is under way: nothing of the ship's is out, asked for or spoken for, it is not turning, stepping aside, struck, visited or called home, and
    // nothing round the planet has had it busy for a while.
    const idle = settled && ship.r3d && !orbitTurning(ob) && ship.bank === 0 && !scrollTarget.stow.busy && scrollTarget.stow.cargo === 0 && ship.poise === 0 && ship.poiseK === 0
      && !ship.visited && !ship.landWanted && !ship.man && ship.dodge.ms < 0 && ship.alarm === 0 && gear.ask === 0 && gear.panel.on === 0 && lastTurn.ms < 0 && ship.lostT < 0
      && (ship.apart.satsT < 0 || t - ship.apart.satsT > ACT_REST);
    // The pass to go back on, a little after its mark: back to where it turns from, with the engine lit as for any change of orbit, if nothing else is under
    // way, the hull is at home, the engine dark and the page still. If not, the next pass is asked again.
    if (ask.back && t - quiet.markT >= TURN_AFTER) {
      ask.back = false;
      if (idle && ob.turn === 3 && !ob.hold && ob.lag === 0 && ob.held === 0 && ob.tug === 0 && ob.thrust === 0 && ob.burn === 0 && level() && orbitTurnAgain(ob)) ob.burn = TURN_BURN;
    }
    // Quiet: that, the turn up over the poles not free to be announced, the orbit with its planet (the page still), and the ship in front of it inside the window.
    const rest = idle && (ob.turn === 3 || ob.hold) && ob.lag === 0 && ob.held === 0 && ob.tug === 0, inView = ob.z > 0 && x < world.dims.cw - 24 && y > 24 && y < world.dims.vh - 24;
    quiet.calm = rest && inView ? quiet.calm + dt : 0;
    quiet.still = rest ? quiet.still + dt : 0; quiet.seen = inView ? quiet.seen + dt : 0;
    // The longest clear view this orbit's passes have had, read once a pass where a lap's move looks for its room: what a host's cue for a roll or a look asks
    // before it says the move will come (core/asks rollFits, lookFits). Not the first pass of an orbit that has just settled or turned, which is still swinging into its lie
    // and is shorter than those after it (below 0: that one is still to come; 0: none read yet).
    if (!settled || orbitTurning(ob)) quiet.view = -1;
    else if (inView && quiet.seen >= seen && quiet.seen - dt < seen) quiet.view = quiet.view < 0 ? 0 : Math.max(quiet.view, orbitView(ob, scrollTarget.pos.r, world.dims.cw, world.dims.vh, LAP_LOOK));
    // (out of view, the lap's deal is over: the next view gets its own, and a lap of rest has been taken)
    if (!inView) { quiet.dealt = false; if (quiet.card === 'rest') { quiet.card = null; quiet.moveT = t; } }
    // (with a wait tuned in, or dealt, a move looks for its room the moment the quiet has lasted, not up to a quarter second after)
    if ((dwell > 0 || dealt) && quiet.calm === 0 && quiet.card === null) quiet.look = 0;

    // ---- the salute: once a page (--rocket-salute 1: once a visit), with the page at rest at its end; and once more where a host asks, wherever the page stands ----
    const own = pageSalute(t - mind.lastScroll), due = own || quiet.hail;
    if (quiet.wagT >= 0) {
      const sec = (t - quiet.wagT) / 1000;
      if (!idle || sec >= SALUTE_S) quiet.wagT = -1; // (cut short by anything that begins, it levels below)
      else {
        art.wag = saluteBank(sec);
        // one small puff a side, the thrusters' own white and grey: the first starts the bank, the second sends it back the other way
        if (quiet.puffs < 2 && sec >= quiet.puffs * 0.25 * SALUTE_S) {
          const h = headVec(), side = quiet.puffs++ === 0 ? 1 : -1;
          // (a puff goes where it is blown and cannot shrink on its way, so one whose way would lie on the corner button, or in the margin the planet's side keeps
          // round it, is not let off: core/keepout. The hull banks all the same, and is itself above the button on every orbit: core/orbit orbitRests.)
          const btn = scrollTarget.button, at = rcsSpot(WING_U, side), mark = world.tune.puffMark, far = puffFar(mark) * ship.zK;
          if (!btn.on || wayClear(at.x, at.y, at.x + side * h.rx * far, at.y + side * h.ry * far, btn, btn.clear + puffR(mark) * ship.zK)) {
            ship.rcsT.r = t;
            rcsPuff(t, WING_U, side, side * jetSpeed * h.rx, side * jetSpeed * h.ry, JET_PUFF, mark);
          }
        }
      }
    } else if (due && !ask.back && L.a === 0 && G.a === 0 && art.wag === 0 && quiet.calm >= LAP_CALM && (world.tune.salute < 1.5 || lapMoveMay(lull.act)) && (quiet.look -= dt) <= 0) {
      // it waits for a clear view of all of it, for room from the corner button, and for nothing to be due meanwhile (looked for as often as a roll looks)
      quiet.look = LAP_AGAIN;
      const pl = world.dims.pill, keep = SALUTE_KEEP + bodyHalf() * ship.shown, need = SALUTE_S + SALUTE_MORE;
      const off = !pl.ok || Math.hypot(Math.max(pl.l - x, 0, x - pl.r), Math.max(pl.t - y, 0, y - pl.b)) >= keep;
      // (the engine dark, and to stay so: a change of orbit due at the mark is still further off than the salute is long)
      const dark = ob.thrust === 0 && ob.burn === 0 && (ob.pass + 1 < ob.next || (quiet.markT + LAP_SHORT * 1000 - t) / 1000 >= need);
      if (off && dark && !r.blocked() && clearIn(t, quiet.hail) >= need) {
        // (a host's salute is not the page's own; with the page at its end and that one still owed, the one salute is both)
        quiet.hosted = quiet.hail;
        if (own) saluted.add(location.pathname);
        if (own) quiet.saluted = true;
        quiet.wagT = t; quiet.puffs = 0; logEv(t, quiet.hail ? 'the ship rocks its wings for its host' : "the ship rocks its wings at the page's end"); quiet.hail = false;
      }
    }
    if (quiet.wagT < 0 && art.wag !== 0) art.wag -= clamp(art.wag, -SALUTE_OFF * dt, SALUTE_OFF * dt);

    // ---- the roll ----
    if (quiet.out) {
      quiet.clear -= dt; quiet.look -= dt;
      if (quiet.look <= 0) { quiet.look = LAP_AGAIN; quiet.clear = clearIn(t, quiet.cued); }
      // the ease-home rule (core/arc lapOut): out only while the way home from here still ends in time; a salute that is due has it home first
      if (!rest || due || rate <= 0 || !lapOut(L.a, L.v, quiet.clear, rate)) quiet.out = false;
    } else if (L.a !== 0 || L.v !== 0) {
      // on its way home: in a hurry once an act has begun, the slow rate is tuned off, or the slow way would bring it home too late
      quiet.clear -= dt; quiet.look -= dt;
      if (quiet.look <= 0) { quiet.look = LAP_AGAIN; quiet.clear = Math.min(quiet.clear, clearIn(t, quiet.cued)); }
      if (!quiet.quick && (!idle || rate <= 0 || lapHomeTime(L.a, L.v, rate) > quiet.clear - 0.5 * LAP_LEAD)) { quiet.quick = true; logEv(t, 'the slow roll is called off'); }
    } else if ((quiet.card === null || (quiet.want !== null && quiet.card === 'rest')) && (quiet.want !== null || dealt || rate > 0) && !due && !ask.back && quiet.wagT < 0 && art.wag === 0 && quiet.calm >= seen && quiet.still >= LAP_CALM
      && (quiet.want !== null || ((quiet.moveT < 0 || t - quiet.moveT >= world.tune.lapRest * 1000) && (!dealt || (!quiet.dealt && quiet.seen <= seen + LAP_FRESH)))) && lapMoveMay(lull.act) && ob.thrust === 0 && ob.burn === 0 && (quiet.look -= dt) <= 0) {
      // home and quiet, and rested since the last move: this lap's move begins if there is time for it. Dealt, a lap has one card (core/arc lapDeal) and
      // takes it as it comes into view; not dealt, it is the roll whenever there is room, as it was.
      quiet.look = LAP_AGAIN; quiet.clear = clearIn(t, quiet.want !== null);
      // (and the engine to stay dark for the view the move has: on a lap that changes its orbit at the mark ahead nothing begins, and the lap is not told as a quiet one)
      if (!r.blocked() && orbitCalm(ob, (t - quiet.markT) / 1000, quiet.clear, LAP_SHORT)) {
        const room = rate > 0 && lapBegins(quiet.clear, rate, reach, dwell), want = quiet.want;
        deck.first = world.tune.lapFirst >= 0.5;
        // A host's cue: its move and no other, without the rest between two moves and whatever this lap was dealt, but only with the room any move wants
        // (it is asked again each look until a lap has it). The deck is told of it, so the same move is not dealt next.
        const card = want ? ((want === 'roll' ? room : lookBegins(quiet.clear, nod, nodHold)) ? want : null) : dealt ? lapDeal(deck, Math.random, room, lookBegins(quiet.clear, nod, nodHold)) : room ? 'roll' : null;
        if (want && card) { quiet.want = null; deck.last = deck.hull = card; }
        if (!want || card) { quiet.dealt = dealt; quiet.card = card; quiet.cued = !!want; }
        if (card === 'roll') { quiet.out = true; quiet.quick = false; logEv(t, 'a slow roll on a quiet lap'); }
        else if (card === 'look') {
          // (toward the planet's middle from where the nose points now, and that way to the end)
          const h = headVec();
          quiet.gaze = true; quiet.quick = false; quiet.held = 0; quiet.side = lookSide(h.nx, h.ny, scrollTarget.pos.cx - x, scrollTarget.pos.cy - y);
          logEv(t, 'the ship looks at its planet on a quiet lap');
        } else if (card === 'rest') logEv(t, 'a quiet lap is left at rest');
      }
    }
    if (quiet.out) turnStep(L, (Math.sign(world.tune.roll) || 1) * reach, rate, rate / LAP_EASE, dt); // (out as far as the tune has it reach, and at rest there while the view lasts)
    else if (L.a !== 0 || L.v !== 0) { if (quiet.quick) turnStep(L, 0, maxRollRate, LAP_QUICK, dt); else turnStep(L, 0, rate, rate / LAP_EASE, dt); }
    if (quiet.card === 'roll' && !quiet.out && L.a === 0 && L.v === 0) { quiet.card = null; quiet.moveT = t; }

    // ---- the look at the planet ----
    // The nose turns toward the planet by the tuned angle, waits there for the tuned time and turns back, under the roll's own rules: out only while the way back
    // still ends in time, back at once for a salute that is due or a page that moves, and back in a hurry (never a jerk) once an act has begun.
    if (quiet.gaze) {
      quiet.clear -= dt; quiet.look -= dt;
      if (quiet.look <= 0) { quiet.look = LAP_AGAIN; quiet.clear = clearIn(t, quiet.cued); }
      if (G.a === quiet.side * nod && G.v === 0) quiet.held += dt;
      // (it has to have been there before the wait can be over: with a wait of nothing it turns back the frame after it arrives)
      if (!rest || due || nod <= 0 || (quiet.held > 0 && quiet.held >= nodHold) || !lapOut(G.a, G.v, quiet.clear, LOOK_RATE, LOOK_EASE)) quiet.gaze = false;
    } else if (G.a !== 0 || G.v !== 0) {
      quiet.clear -= dt; quiet.look -= dt;
      if (quiet.look <= 0) { quiet.look = LAP_AGAIN; quiet.clear = Math.min(quiet.clear, clearIn(t, quiet.cued)); }
      if (!quiet.quick && (!idle || lapHomeTime(G.a, G.v, LOOK_RATE, LOOK_EASE) > quiet.clear - 0.5 * LAP_LEAD)) { quiet.quick = true; logEv(t, 'the look at the planet is called off'); }
    }
    if (quiet.gaze) turnStep(G, quiet.side * nod, LOOK_RATE, LOOK_RATE / LOOK_EASE, dt);
    else if (G.a !== 0 || G.v !== 0) { if (quiet.quick) turnStep(G, 0, LOOK_QUICK, LOOK_QUICK_ACC, dt); else turnStep(G, 0, LOOK_RATE, LOOK_RATE / LOOK_EASE, dt); }
    if (quiet.card === 'look' && !quiet.gaze && G.a === 0 && G.v === 0) { quiet.card = null; quiet.moveT = t; }
    if (G.a !== 0) {
      // It is drawn as the near pass is (the frame's turn of the nose, the porthole's alarm), on top of what the frame has, and while it lasts the bay is
      // asked to stay shut the way a call home asks it (the next frame takes the request back, above): the gear waits for the hull, as it does for a roll.
      const fx = ship.fxNow;
      lookFx.spin = fx.spin + G.a; lookFx.ox = fx.ox; lookFx.oy = fx.oy; lookFx.thrust = fx.thrust; lookFx.flame = fx.flame; lookFx.brake = fx.brake;
      ship.fxNow = lookFx; ship.alarm = Math.max(ship.alarm, clamp(Math.abs(G.a) / Math.max(nod, 1e-6), 0, 1));
      scrollTarget.stow.req = true;
    }
    // While a cued move waits, and while a change of orbit has the engine lit, the gear starts no turn of its own, asked of the bay the same way. Only with
    // nothing of it out or on its way: what is out is not folded away for this. (--rocket-burn-waits 0: it starts as it did.)
    if (world.tune.burnWaits > 0 && (quiet.want !== null || ob.burn > 0) && !scrollTarget.stow.busy && scrollTarget.stow.cargo === 0 && gear.ask === 0) scrollTarget.stow.req = true;
    // The second turn gone back for, and a page's own salute that is due, ask the same of the bay: a hatch open would have the turn come unannounced, and the
    // salute wait for its job to end. The ask stays while the salute plays: let go at its first frame, a gear job held back for it began there and cut it short.
    if (world.tune.salute >= 1.5 && due && ob.on && quiet.wagT < 0) { if (quiet.dueAt < 0) quiet.dueAt = t; } else quiet.dueAt = -1;
    if (((quiet.dueAt >= 0 && t - quiet.dueAt < SALUTE_ASK) || (world.tune.salute >= 1.5 && quiet.wagT >= 0) || (quiet.second && ob.on && ob.turn !== 3)) && !scrollTarget.stow.busy && scrollTarget.stow.cargo === 0 && gear.ask === 0) scrollTarget.stow.req = true;

    // ---- what the sky is told (core/arc `lull`): how long nothing has been going on, and how long until the next thing that can be told ahead ----
    // Going on: an act, or the salute. A quiet lap's own roll or look is no act, and the count goes on through one; the sky only waits until it is home.
    // The planet's own act waits longer: until the hull has been home a while (`lull.hull`).
    // Told ahead: the call home, the satellites and the turn (`dueIn`); the bay, which opens again GEAR_AGAIN after it last shut (and is given up on once it
    // is GEAR_LATE overdue: tuned off, or kept in by something this cannot see); and a salute, due the moment the page that stands at its end has rested.
    if (scrollTarget.stow.busy || !settled || ship.visited) quiet.gearT = t;
    const turned = L.a !== 0 || L.v !== 0 || G.a !== 0 || G.v !== 0;
    lull.hull = worldActHold(lull.hull, turned, dt);
    lull.since = idle && quiet.wagT < 0 && art.wag === 0 ? lull.since + dt : 0;
    if (turned) lull.ahead = 0;
    else if ((quiet.dueT -= dt) <= 0) {
      quiet.dueT = LAP_AGAIN;
      // (under --rocket-sats-first a flight's first gear is told by the wait it was dealt, core/orbit `gearFirst`, counted from when the orbit settled: the
      // hatch that lets the satellites out does not put it off)
      const bay = act.satsFirst && gearFirst.s > 0 ? (quiet.since >= 0 ? quiet.since : t) + gearFirst.s * 1000 - t : quiet.gearT + GEAR_AGAIN - t;
      const wave = quiet.hail || pageSalute(Infinity);
      lull.ahead = wave ? 0 : Math.max(0, Math.min(dueIn(t), bay > -GEAR_LATE ? bay / 1000 : Infinity));
    }
  };
  // ---- per frame: plan, step, then draw and puff ----
  const frameChase = (t: number, dt: number) => {
    const Tn = thumb();
    const active = t - mind.lastScroll < 140;
    const bh = bodyHalf(), yMin = bh + 2;
    let yMax = world.dims.vh - bh - 2;
    // Beside the pill but not landing, the flight lane stays clear of its rect: the nozzle holds above its top with room for the plume.
    if (pillBlocks()) yMax = Math.min(yMax, world.dims.pill.t - bh - 6 - 0.6 * world.tune.size);
    // While you scroll it stays a little behind the thumb: it never quite catches it.
    ship.ctl.thumb = Tn;
    // The thumb is smoothed (a short lag) before it is a target, and the deadband ignores small changes in it: no chasing every nudge.
    if (ship.tyFL !== ship.launchT) { ship.tyFL = ship.launchT; ship.tyF = Tn; ship.xf.ph = 0; ship.xf.th = 0; ship.xf.endT = -1e9; ship.orbK = ship.orbKT = 0; ship.orb.ox = ship.orb.oy = ship.orb.vx = ship.orb.vy = 0; for (const A of [ship.bAx, ship.bAy]) { A.m = 0; A.a = 0; A.endT = -1e9; } }
    ship.tyF += (Tn - ship.tyF) * Math.min(1, dt / 0.25);
    ship.ctl.ty0 = clamp(ship.tyF, yMin, yMax);
    ship.tThumbPrev = Tn;
    const lt = (t - ship.launchT) / 1000;
    ship.ctl.tx = lerp(world.dims.pad.x, gx(), smooth(clamp((lt - 0.9) / 1.6, 0, 1)));
    ship.fxNow = sidestep(t, dt, manFx(t));
    jinkAway(t);
    ship.shyOff += clamp((ship.shyTgt - ship.shyOff) * Math.min(1, dt * 2), -70 * dt, 70 * dt);
    ship.ctl.ty = clamp(ship.ctl.ty0 + ship.shyOff, yMin, yMax);
    planAvoid(t, ship.ctl.tx, ship.ctl.ty);
    ship.ctl.tx += ship.avoid.x; ship.ctl.ty = clamp(ship.ctl.ty + ship.avoid.y, yMin, yMax);
    ship.ctl.tyRaw = clamp(Tn + ship.shyOff + ship.avoid.y, yMin, yMax);
    // With a booster to part with (or one still falling under it) it holds high enough, whatever the thumb asks.
    const top = r.booster.ceiling();
    if (top !== null) { ship.ctl.ty = Math.min(ship.ctl.ty, top); ship.ctl.tyRaw = Math.min(ship.ctl.tyRaw, top); }
    if (!ship.landWanted) ship.orbit.hurry = false;
    if (!ship.landWanted && scrollTarget.stow.req) { scrollTarget.stow.req = false; ship.stowWaitT = -1; }   // the landing was called off: the bay may open again
    if (!ship.landWanted && seq.s.landQueued) seq.send({ type: 'landCancel' });
    // (a call home finds the hull at its home angle: a quiet lap's roll goes home first; and the landing's first frame is flown and drawn in this one, so none is held)
    if (ship.landWanted && !ship.man && hullHome(t) && beginLand(t)) { frameLand(t, dt); return; }
    // The tower rises beside the empty pad a beat after the rocket has climbed clear of the pill (and arms that swung clear at ignition close again).
    if (world.dims.pill.ok) seq.send({ type: 'chase', t, clear: seq.s.booster ? nozzle(0).y < artY(-46) : ship.y + bodyHalf() * ship.sCur < world.dims.pill.t - 4, delay: world.tune.towerDelay });
    // The countdown's numbers hold the word's place until the rocket has cleared the pill, then the pill's word fades back.
    if (cnt.cdUi && (ship.y + bodyHalf() * ship.sCur < world.dims.pill.t - 4 || t - cnt.cd0 > 3 * world.tune.countT + 4000)) endCountUi();
    if (!ship.landWanted && !ship.man) {
      const eng = Math.max(mind.lastScroll, mind.engageT, mind.engT);
      // a) walked away: nothing at all for the long idle (and not before the minimum stay);  b) back at the top: the mission is over.
      if (world.tune.idle > 0 && t - eng > world.tune.idle * (ship.orbit.on && document.hasFocus() ? ORBIT_STAYS : 1) && t - mind.stayFrom > world.tune.stay
        // (held for a job of the gear's that is under way, no longer than --rocket-act-hold: 0, the default, and it is never held; a pointer's call is not asked here)
        // (and for a cue it has accepted, no longer than --rocket-ask-hold)
        && !callWaits(act.job, world.tune.actHold, (t - callAt()) / 1000, owed(), world.tune.askHold)) { ship.landWhy = 'idle'; ship.landQuick = false; ship.landWanted = true; }
      // Scrolling never lands it (to the top, to the bottom, fast or slow): only an idle spell, the panel opening or the cursor engaging the pill.
      if (ship.landWanted && hullHome(t) && beginLand(t)) { frameLand(t, dt); return; }
    }
    const eNow = earthOf(ship.y, Tn);

    // Station-keeping begins once the page has been still a moment (and the pointer has left it alone).
    // It must have caught up with the thumb and slowed down first; it only gives up the post if it drifts well away.
    const calm = !active && t - mind.lastScroll > 700 && !ship.man && ship.near === 0 && t - ship.jinkT > 900 && t > ship.coughEnd && lt > 1.2;
    const gap = Math.abs(ship.ctl.ty + ship.orb.oy - ship.y);
    ship.ctl.station = calm && (ship.ctl.station ? gap < 110 : gap < 30 && Math.abs(ship.vy) < 50 && Math.abs(ship.vx) < 30);
    ship.orbKT = ship.ctl.station || ship.xf.ph === 6 || t - ship.xf.endT < 4000 ? 1 : 0; // (the orbit itself slews in the step)

    // The engine coughs now and then in air when it strains: thrust drops to a few percent, it sinks, then recovers.
    const strain = clamp(Math.abs(ship.ctl.ty - ship.y) / 220, 0, 1) * eNow;
    if (world.tune.cough > 0 && !seq.s.stacked && ship.arc.s >= 1 && !ship.orbit.on && !ship.man && !ship.ctl.station && eNow > 0.35 && lt > 0.9 && t > ship.coughNext && t > ship.coughEnd && Math.random() < dt * 1.8 * world.tune.cough) {
      ship.coughEnd = t + 220 + Math.random() * 180; ship.coughNext = ship.coughEnd + 700;
      const q = nozzle(6);
      for (let i = 0; i < 4; i++) emit(t, q.x, q.y, -30 - Math.random() * 50, (Math.random() - 0.5) * 40, 900, 0.8, 2.4, 0.6);
    }
    ship.ctl.coughF = t < ship.coughEnd ? 0.12 : 1;

    // What the orbit's turn up over the poles must not run into (core/orbit times the turn itself): an open hatch, satellites on their way out, the visitor, a call
    // home, a click's manoeuvre. (Satellites that are only due do not hold it up: they wait for a clear view, and the turn has none to give until it is over.)
    // Satellites let out not long ago do: the turn, and the change of orbit it announces, wait for the quiet stretch after them (core/orbit orbitQuiet).
    // So do satellites still to come on a flight that opens with them (`wait`, from flight/sats: the two take turns to come first, core/orbit orbitOpens).
    ship.orbit.hold = ship.apart.wait || !orbitQuiet(ship.apart.satsT, t);
    ship.orbit.free = !ship.orbit.hold && !scrollTarget.stow.busy && scrollTarget.stow.cargo !== 2 && ship.poise === 0 && ship.poiseK === 0 && !ship.visited && !ship.landWanted && !ship.man && level(); // (nor is the turn announced with the hull off its home angle: quiet laps)
    // A small change of orbit waits a pass for a move a host cued, to come or under way, and for the dish, the probe or the arm while they are out (core/orbit
    // orbitWaits: at most --rocket-burn-waits passes in a row).
    ship.orbit.put = scrollTarget.stow.busy || quiet.want !== null || (quiet.cued && (quiet.card === 'roll' || quiet.card === 'look'));
    ship.orbit.waits = world.tune.burnWaits;
    ship.out.T = ship.out.rx = ship.out.ry = ship.out.h = 0;
    ship.acc += dt;
    // (where it stood before the last step, for the drawing's even frames: flight/draw `lead`)
    let n = 0, x0 = ship.x, y0 = ship.y, a0 = ship.ang;
    while (ship.acc >= STEP && n < 16) { x0 = ship.x; y0 = ship.y; a0 = ship.ang; stepChase(STEP); ship.acc -= STEP; n++; ship.stepN++; if (dbg.__rocketTraceOn) (dbg.__rocketTrace ||= []).push([ship.stepN, +ship.x.toFixed(4), +ship.y.toFixed(4), +ship.ang.toFixed(4), +ship.angV.toFixed(3), Math.round(ship.Tact), ship.xf.ph]); }
    if (n >= 16) ship.acc = 0;
    clampChase(yMin, yMax);
    lead(n, x0, y0, a0); // (after the clamp: held at an edge, it has not moved)
    const E = earthOf(ship.y, Tn);
    const hh = Math.max(ship.out.h, 1e-6);
    if (ship.out.h > 0) ship.thrNow = ship.out.T / hh; // a frame with no substep keeps the last throttle (else the flame flickers off on fast displays)
    const ax = ship.out.rx / hh, ay = ship.out.ry / hh;
    // The turn and the flip are RCS spin: a pair of puffs at the nose and tail (opposite ways), only where the spin rate is changing (start of a turn, end of it). No nose thruster pushes it along.
    if (ship.xf.ph === 1 || ship.xf.ph === 4 || ship.xf.ph === 6) {
      const aa = (ship.angV - ship.angVPrev) / Math.max(dt, 1e-3);
      if (t - ship.rcsT.r > 90 && Math.abs(aa) > 320) {
        ship.rcsT.r = t;
        const sp = Math.sign(aa), hv = headVec();
        rcsPuff(t, 1, -sp, -sp * hv.rx, -sp * hv.ry, 0); rcsPuff(t, -1, sp, sp * hv.rx, sp * hv.ry, 0);
      }
    }
    ship.angVPrev = ship.angV;
    // It turns on its thrusters: end for end to brake (a burst to start the turn and one to stop it, nothing between), and a little at the start and the end of an orbit change
    // (the turn up over the poles has jets of its own, below).
    if (ship.orbit.on && t - ship.rcsT.r > 160 && ((ship.orbit.turn !== 2 && ((ship.orbit.burn > 1.3 && ship.orbit.burn < 1.7) || (ship.orbit.burn > 0 && ship.orbit.burn < 0.4))) || (ship.orbit.flip > 0 && ship.orbit.flip < 0.3) || (ship.orbit.flip > 0.7 && ship.orbit.flip < 1) || (ship.poiseK > 0 && ship.poiseK < 1))) {
      ship.rcsT.r = t;
      // (turning end for end, or upright and back: one way to start the turn, the other to stop it)
      const f = ship.orbit.flip, q = ship.poiseK, sp = (q > 0 && q < 1 ? (q < 0.5) === (ship.poise === 1) : f > 0 && f < 1 ? (f < 0.5) === (ship.orbit.tail === 1) : ship.orbit.burn > 1) ? 1 : -1, hv = headVec();
      rcsPuff(t, 1, -sp, -sp * hv.rx, -sp * hv.ry, 0); rcsPuff(t, -1, sp, sp * hv.rx, sp * hv.ry, 0);
    }
    // The turn up over the poles: a short burst of side jets to start its roll, nose one way and tail the other, and one the other way round to stop it. No push comes of them.
    const ob = ship.orbit;
    if (ob.on && ob.turn !== turnWas) {
      if (ob.turn === 1) logEv(t, 'the turn up over the poles is announced');
      else if (ob.turn === 2) logEv(t, 'the turn up over the poles begins');
      else if (ob.turn === 3) logEv(t, turnWas === 0 ? 'up over the poles, unannounced' : ob.turnT * 1000 >= bankKeys[2][0] ? 'the turn up over the poles is made' : 'the turn up over the poles is let go of');
      else if (turnWas === 1) logEv(t, 'the turn up over the poles is called off');
      if (ob.turn === 3 && turnWas === 0) ask.going = ask.turn; // (unannounced: what was asked for is its burn, which is just lit)
      if (ob.turn === 3) ask.turn = false; // (made, or let go of: what a host asked for is spent)
    }
    ask.going &&= ob.burn > 0;
    turnWas = ob.on ? ob.turn : 0;
    if (ob.on !== orbiting) { orbiting = ob.on; if (orbiting) r.tell('orbit'); } // (a flight's first frames have no orbit yet, so each flight tells of its own)
    if (ob.on && orbitTurning(ob)) ship.apart.turnT = t;
    if (ob.on && ob.turn === 2 && ob.jets < PULSES) {
      const ms = ob.turnT * 1000;
      let due = -1;
      while (ob.jets < PULSES && ms >= pulseAt(ob.jets)) due = ob.jets++; // (after a slow frame only the last pulse that came due is let off)
      if (due >= 0 && ms - pulseAt(due) < JET_LATE) {
        const sp = jets[Math.floor(due / emitMs.length)]![1], hv = headVec();
        ship.rcsT.r = t;
        rcsPuff(t, nose[0], -sp * nose[1], -sp * jetSpeed * hv.rx, -sp * jetSpeed * hv.ry, JET_PUFF); rcsPuff(t, tail[0], sp * tail[1], sp * jetSpeed * hv.rx, sp * jetSpeed * hv.ry, JET_PUFF);
      }
    }
    // RCS puffs where the thrusters fire; main-engine smoke only where there is air for it to hang in.
    if (Math.abs(ay) > 250 && t - ship.rcsT.r > 55) { ship.rcsT.r = t; rcsAxial(t, ay, E); }
    else if (Math.abs(ax) > 250 && t - ship.rcsT.r > 55) { ship.rcsT.r = t; rcsSide(t, ax, E); }
    ship.smokeAcc += strain * 14 * world.tune.smoke * dt;
    while (ship.smokeAcc >= 1) { ship.smokeAcc -= 1; const q = nozzle(8); emit(t, q.x, q.y, -20 - Math.random() * 40, (Math.random() - 0.5) * 30, 900, 0.8, 2.6, 0.6); }
    if (ship.fxNow.flame === 2.1 && Math.random() < dt * 20) { const q = nozzle(10); emit(t, q.x, q.y, (Math.random() - 0.5) * 50, 40 + Math.random() * 60, 600, 0.8, 2.2, 0.5); }
    if (t < ship.coughEnd) ship.thrNow = 0;
    ship.plasmaCur += (0 - ship.plasmaCur) * Math.min(1, dt * 14);
    // The roll of that turn (the orbit's `bank`, eased away where the orbit ended under it) is lent to the roll program's angle while the frame is drawn and then
    // taken back, so the program keeps its own angle and rate. (flight/draw could add `ship.bank` to the frame's roll itself.)
    ship.bank += clamp((ship.orbit.on ? ship.orbit.bank : 0) - ship.bank, -maxRollRate * dt, maxRollRate * dt);
    quietLap(t, dt);
    if (ship.bank !== 0) { const phi = art.phi, v = art.rollV; art.phi = phi + ship.bank; render(t, E); art.phi = phi; art.rollV = v; }
    else render(t, E);
  };
  const frameLand = (t: number, dt: number) => {
    measurePad(); // the pill may still be making room for the tower: the target follows it
    ship.fxNow = sidestep(t, dt, ship.stage === 'flop' ? manFx(t) : NO_FX); // (what is left of a step aside it was called home from eases away as it leaves)
    ship.out.T = ship.out.rx = ship.out.ry = ship.out.h = 0;
    ship.acc += dt;
    let n = 0, x0 = ship.x, y0 = ship.y, a0 = ship.ang;
    while (ship.acc >= STEP && n < 16 && ship.phase === 'land') { x0 = ship.x; y0 = ship.y; a0 = ship.ang; stepLand(STEP); ship.acc -= STEP; n++; }
    if (n >= 16) ship.acc = 0;
    if (ship.phase !== 'land') return;
    lead(n, x0, y0, a0);
    const pad = world.dims.pad;
    const e = Math.max(earthOf(ship.y, ship.anchorY), smooth(clamp((t - ship.landT) / 250, 0, 1)));
    if (ship.out.h > 0) ship.thrNow = ship.out.T / ship.out.h;
    // Heat: it builds with speed through the air and goes when it turns upright.
    const target = ship.stage === 'flop' ? clamp((ship.vy / Math.max(1, ship.vTerm) - 0.2) / 0.7, 0, 1) * Math.sqrt(e) : 0;
    ship.plasmaCur += (target - ship.plasmaCur) * Math.min(1, dt * (ship.stage === 'flop' ? 4 : 18));
    // After a turn out of orbit the glow waits: it starts part of the way into the turn, and not before the planet has begun its leaving (a planet that
    // stays where it is, at the page's end with no booster, is waited for no longer than the turn takes), then comes up slowly. It is never ahead of that.
    const turnMs = deorbitMs(world.tune.deorbit, ship.landQuick, ship.landRound), since = t - ship.landT;
    if (turnMs > 0) {
      if (glowFrom < 0 && since >= DEORBIT.glow * turnMs && (!scrollTarget.ready || since >= turnMs)) glowFrom = t;
      ship.plasmaCur = Math.min(ship.plasmaCur, glowFrom < 0 ? 0 : smooth(clamp((t - glowFrom) / (DEORBIT.glowUp * turnMs), 0, 1)));
    }
    // The heat marks its tiles as it burns: each flight home leaves a little more, for the visit.
    if (extrasOn()) ship.scorch = scorchStep(ship.scorch, ship.scorchTo, ship.plasmaCur, dt);
    // What burns off it hangs in the sky where it passed: a thin streak behind it, soon gone.
    if (extrasOn() && ship.plasmaCur > 0.3 && t - ship.trailT > 45) { ship.trailT = t; emit(t, ship.x, ship.y, 0, -5, 1500, 0.4, 1.3, 0.4 * ship.plasmaCur, TRAIL); }
    // The nose-and-tail thrusters that swing it round (thin air only). In a turn out of orbit the retro puff comes first, and they fire, more sparely, for what
    // is left of the turn.
    const turn = wrap(BELLY - ship.ang), retroTill = DEORBIT.puff * turnMs;
    if (ship.stage === 'flop' && since < retroTill) { if (t - ship.rcsT.r > RETRO_GAP) retro(t); }
    else if (ship.stage === 'flop' && (turnMs > 0 ? since < turnMs : e < 0.7) && Math.abs(turn) > 12 && t - ship.rcsT.r > (turnMs > 0 ? SWING_GAP : 55)) {
      ship.rcsT.r = t;
      const s = Math.sign(turn), h = headVec();
      rcsPuff(t, 1, -s, -s * h.rx, -s * h.ry, e); rcsPuff(t, -1, s, s * h.rx, s * h.ry, e);
    }
    if (ship.stage === 'flip' && ship.thrNow > 0) {
      ship.smokeAcc += 26 * world.tune.smoke * dt;
      // (each leaves with the ship's own fall and is pushed off its axis, harder as the burn goes on, and ends short of the button: flight/atmos)
      const k = world.tune.burnSmoke, done = clamp(1 - (landY() - ship.y) / world.tune.flipH, 0, 1), pill = world.dims.pill;
      while (ship.smokeAcc >= 1) {
        ship.smokeAcc -= 1;
        const q = nozzle(10), soft = r.fx.burnSoft(world.tune.burnSoft), room = pill.ok ? pill.t - 1 - q.y - 3.5 * BURN_PUFF.s1 * soft.wide * ship.zK : Infinity;
        emit(t, q.x, q.y, burnPuffVx(Math.random(), done, k), burnPuffVy(Math.random(), ship.vy, room, ship.zK, k), BURN_PUFF.life, BURN_PUFF.s0 * soft.wide, BURN_PUFF.s1 * soft.wide, 0.55, soft.look);
      }
      if (!seq.s.booster && pad.y - ship.y < 70 && Math.random() < dt * 40) emit(t, pad.x + (Math.random() - 0.5) * 8, pad.y + 9, (Math.random() < 0.5 ? -1 : 1) * (50 + Math.random() * 80), -10 - Math.random() * 20, 800, 0.8, 2.5, 0.5);
    }
    render(t, 1);
    if (ship.stage === 'bounce' && ship.touched && t - ship.bounceT > 350 && Math.abs(ship.angV) < 1 && Math.abs(ship.x - pad.x) < 0.5 && Math.abs(ship.ang) < 0.4 && Math.abs(ship.sCur - sPad()) < 0.01) {
      finishLand(); render(t, 1);
    }
  };

  /**
   * The retro puff of a turn out of orbit: the pair of thrusters at the end of the hull that leads blow the way it is going, quicker than it goes, so the puff
   * runs on ahead. Hardly moving, it is the old nudge: the nose's pair, upward.
   */
  const retro = (t: number) => {
    const v = Math.hypot(ship.vx, ship.vy);
    ship.rcsT.r = t;
    if (v < 8) { rcsAxial(t, 1, 0); return; }
    const h = headVec(), ux = ship.vx / v, uy = ship.vy / v, lead = ux * h.nx + uy * h.ny >= 0 ? 1 : -1, k = 1 + v / 140;
    for (const s of [-1, 1]) rcsPuff(t, lead, s, ux * k, uy * k, RETRO_PUFF, world.tune.puffMark);
  };
  // Nothing attached to the hull (hatch, dish, arm, probe pylon) is ever seen outside it in flight: before the descent burn the bay is stowed and shut
  // (rocketParts3d folds it away in well under a second once asked). The wait is capped so a stuck flag can never keep it on the ground.
  const beginLand = (t: number): boolean => {
    if (ship.phase !== 'chase') return false;
    if (scrollTarget.stow.busy && (ship.stowWaitT < 0 || t - ship.stowWaitT < 1500)) {
      if (ship.stowWaitT < 0) ship.stowWaitT = t;
      scrollTarget.stow.req = true;
      return false;
    }
    // In orbit it first comes round to the near side of the planet (quicker than usual), and leaves from there.
    if (ship.orbit.on && !ship.orbit.hurry) ship.homeAskT = t;
    ship.orbit.hurry = ship.orbit.on;
    // ...and from high enough to come down properly: a low pass (the planet near the pad, a polar orbit) is let go by for a higher one.
    // (called over the top of the far side at the window's edge it leaves from there, before going round takes it out of sight: core/orbit orbitLeavesOver)
    const over = ship.orbit.on && world.tune.homeOver > 0 && orbitLeavesOver(ship.orbit, ship.x, ship.y, ship.vx, scrollTarget.pos.r, world.dims.cw);
    if (ship.orbit.on && !over && (!orbitLeaves(ship.orbit, ship.x, scrollTarget.pos.r, world.dims.cw) || (ship.y > catchY() - HOME_ROOM && t - ship.homeAskT < HOME_WAIT * 1000))) return false;
    ship.stowWaitT = -1;
    if (!seq.askLand()) return false; // the arms are busy (never, without a booster)
    const round = ship.orbit.on;
    ship.scorchTo = Math.min(SCORCH_MAX, ship.scorch + 1);
    if (ship.dodge.ms >= 0 && ship.dodge.offT < 0) ship.dodge.offT = t;
    ship.phase = 'land'; ship.arc.s = 1; ship.orbit.on = false; ship.homeSize = ship.shown; ship.goAround = false; ship.landWanted = false; ship.touched = false; ship.thrNow = 0; ship.man = null; ship.fxNow = NO_FX; ship.xf.ph = 0; ship.xf.want = 0;
    // (the time not yet stepped is kept, --rocket-handover: thrown away, the landing's first two frames took three steps and then five, a hitch in the way it goes)
    if (!(world.tune.handover >= 0.5)) ship.acc = 0;
    logEv(t, `land begins (${ship.landWhy}${ship.landQuick ? ', quick' : ''}) scrollY=${Math.round(scrollY)} max=${Math.round(mind.maxScroll)} userAge=${Math.round(t - mind.userT)} navAge=${Math.round(t - mind.navT)}`);
    orbiting = false; // (called back by a scroll from high up it may be in orbit again within one frame: that orbit is told too)
    ship.x0 = ship.x; ship.y0 = ship.y; ship.anchorY = thumb(); ship.landT = t;
    // (what is left of the roll of a turn up over the poles goes home with the roll program, from where it is)
    art.phi += ship.bank; ship.bank = 0;
    rollHome(t);
    seq.send({ type: 'landBegin' }); // the arms swing open for the catch (and the tower rises first if it was not up yet)
    ship.yFlip = landY() - world.tune.flipH;
    // From low down it still belly-flops a good stretch before the flip: what it keeps for the flip goes by the height there is (core/orbit flipRoom).
    if (ship.y > ship.yFlip - 160) ship.yFlip = Math.min(ship.y + 160, landY() - flipRoom(landY() - ship.y));
    ship.stage = ship.y < ship.yFlip - 10 ? 'flop' : 'flip';
    // The fall takes about the set time whatever the distance: pick the terminal speed that does it (a short acceleration, then a steady plummet).
    const dist = Math.max(60, ship.yFlip - ship.y);
    ship.vTerm = fallSpeed(dist, Math.max(0.5, world.tune.fallT) * (ship.landQuick ? 0.7 : 1), world.tune.grav);
    glowFrom = -1;
    // The turn out of orbit (--rocket-deorbit): it keeps the speed it has, the one it really came round at (the orbit gives its unhurried one), and the step
    // bends that into the fall (core/physics); its first sign is a retro puff, on this frame. With no belly-first fall to turn into, or tuned off, it drops at
    // once. A ship called home before it has an orbit (on its way up or to the planet) has no such turn, which is an orbit's and would only keep it climbing:
    // it too keeps the speed it has, and the fall takes that over within what gravity and the thrusters can do (core/physics COAST), so it coasts on, slows
    // and falls. Only with the turn tuned off is it set falling at once, as it was.
    ship.landRound = round; ship.landShade = over ? 1 : -1;
    if (world.tune.deorbit > 0 && round && ship.stage === 'flop') {
      ship.vx = went.vx; ship.vy = went.vy;
      retro(t);
    } else {
      if (round || !(world.tune.deorbit > 0)) ship.vy = Math.max(ship.vy, 80);
      // The first push: a deorbit nudge from the thrusters.
      rcsAxial(t, 1, 0);
    }
    return true;
  };
  const finishLand = (why = 'home') => {
    if (ship.phase !== 'pad') logEv(now(), `pad (${why})`);
    ship.homing = false; ship.landQuick = false; ship.goAround = false; ship.lostT = -1;
    ship.phase = 'pad'; ship.stage = 'flop'; ship.arc.s = 1; ship.orbit.on = false; scrollTarget.flying = false; scrollTarget.stow.req = false;
    // Home from a landing it hangs where the arms caught it (the pad's work then sets it down); snapped home it is seated.
    ship.x = world.dims.pad.x; ship.y = why === 'home' ? catchY() : parkY(); ship.vx = ship.vy = 0; ship.ang = ship.angV = 0; ship.man = null; ship.fxNow = NO_FX; ship.plasmaCur = 0; ship.thrNow = 0; ship.Tact = ship.Rx = ship.Ry = 0; ship.sCur = sPad();
    art.rollArm = false; art.rollT0 = -1; art.phi = art.rollV = 0; ship.bank = 0; drawRoll(true); noStep(); still();
    // Caught and the engine cut: a beat later the tower folds away. Snapped home (tab hidden, panel opened): it goes at once.
    seq.send(why === 'home' ? { type: 'home', stowMs: world.tune.stowDelay } : { type: 'snap' });
    rocketEl.style.visibility = 'hidden';
    rocketEl.dataset.hit = '0';
    drop3d();
    streaksLive(false);
    plasmaEl.style.opacity = '0';
    docEl.removeAttribute('data-rocket-flying');
    endCountUi();
  };
  const liftoff = (t: number, fromCount = false) => {
    // A scroll (or anything else) launching during the dwell or count clears it; the countdown's own liftoff keeps its numbers until the rocket is clear of the pill.
    if (!fromCount) { cnt.cd = 'idle'; cnt.cdGraceEnd = -1; cnt.heat = 0; endCountUi(); }
    // Leaving again before the tower has folded: the fold carries on (from wherever it is) and it rises again once the rocket is clear.
    // The tower already up (the pre-launch beat, the countdown) lets go: its arms swing clear and close again once the rocket is up past the pill.
    seq.send({ type: 'ignition' });
    ship.sCur = sPad(); art.sT = t; ship.liftT = -1;
    ship.x = world.dims.pad.x; ship.y = parkY(); ship.vx = 0; ship.vy = 0; ship.ang = ship.angV = 0; ship.man = null; ship.fxNow = NO_FX; ship.acc = 0; ship.plasmaCur = 0; ship.Tact = ship.Rx = ship.Ry = 0; ship.shyOff = ship.shyTgt = 0; ship.shyCool = -1e9;
    scrollTarget.stow.req = false; ship.stowWaitT = -1; ship.tThumbPrev = thumb(); ship.phase = 'chase'; ship.goAround = false; ship.rising = true; ship.inLane = false; ship.launchT = t; ship.orbit.on = false; ship.arc.s = seq.s.booster ? 0 : 1; ship.arc.t0 = -1; ship.landWanted = false; ship.coughNext = t + 400; mind.engageT = t; mind.stayFrom = t; mind.maxScroll = scrollY; ship.homing = false;
    ship.apart.turnT = ship.apart.satsT = -1; ship.apart.wait = false;
    logEv(t, 'liftoff');
    setShiver(false); vap.fuelLvl = 0; // vapor already out lives on round the liftoff
    // A real launch from the pad: the roll program is armed (it waits for the rocket to leave the pad, then the delay). Relights never roll.
    art.rollArm = true; art.rollT0 = -1; art.phi = art.rollV = 0; ship.bank = 0; drawRoll(true); noStep(); still();
    docEl.setAttribute('data-rocket-flying', '');
    rocketEl.style.visibility = 'visible';
    ship.thrNow = 0;
    render(t, 1);
    layerEl.dataset.show = '1';
    burst(t, world.dims.pad.x, groundY(), 10, 130, 24);
    // A booster's engines throw more, started a little wider. No faster than the first lot: smoke reaches no further over the page than it did.
    if (seq.s.booster) { burst(t, world.dims.pad.x - 3, groundY(), 10, 130, 18); burst(t, world.dims.pad.x - 6, groundY(), 6, 80, 12); }
  };
  // A host's cues for the ship's own moves (Rocket's ref; core/asks has their rules). None begins anything here: each leaves word for the frame, which takes
  // it up where it would begin the same move of itself. `roll`, `look`: the next lap with room for it. `turn`: the turn up over the poles, again where this
  // flight has made its own. `salute`: the wings rocked once more, wherever the page stands.
  const up = () => ({ inOrbit: ship.phase === 'chase' && ship.orbit.on, whole: ship.lostT < 0 && lastTurn.ms < 0, homeward: r.homeOwed(), shown: quiet.on && !!ship.r3d && !r.blocked() });
  const lapCue = (card: 'roll' | 'look') => () => {
    const tuned = card === 'roll' ? world.tune.orbitRoll > 0 && world.tune.orbitReach > 0 : world.tune.lapLook > 0;
    // (the move as it is tuned, a roll's rate, reach and wait there or a look's angle and the wait at its end: one that no pass of this orbit has had room for
    // is not promised)
    const room = card === 'roll' ? rollFits(quiet.view, world.tune.orbitRoll, world.tune.orbitReach, world.tune.orbitDwell) : lookFits(quiet.view, world.tune.lapLook, world.tune.lapLookHold);
    if (!mayLap({ ...up(), tuned, asked: quiet.want !== null, moving: !level() || quiet.wagT >= 0 || quiet.card === 'roll' || quiet.card === 'look', busy: act.busy(), room })) return false;
    quiet.want = card; r.start(); return true;
  };
  r.cues.roll = lapCue('roll'); r.cues.look = lapCue('look');
  r.cues.turn = () => {
    if (!mayTurn({ ...up(), tuned: world.tune.polarTurn > 0, asked: ask.turn, turning: orbitTurning(ship.orbit) })) return false;
    ask.turn = true; r.start(); return true;
  };
  r.cues.salute = () => {
    if (!maySalute({ ...up(), tuned: world.tune.salute >= 0.5, asked: quiet.hail, rocking: quiet.wagT >= 0 || art.wag !== 0 })) return false;
    quiet.hail = true; r.start(); return true;
  };
  // Dev checks: `go()` takes a settled ship back to the halfway orbit, to turn up over the poles again at its next pass; `state()` says where the turn stands;
  // `quiet()` says where a quiet lap's roll and the salute stand, and `quiet(true)` lets this visit's pages have their salutes again.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __polar?: unknown }).__polar = {
    go: () => ship.orbit.on && orbitTurnAgain(ship.orbit),
    quiet: (again = false) => { if (again) { quiet.saluted = false; saluted.clear(); } return { ...quiet, nod: quiet.nod.a, nodRate: quiet.nod.v, deck: deck.left.join(' '), lull: lull.since, due: lull.ahead, lap: art.lap.a, rate: art.lap.v, wag: art.wag, ahead: ship.orbit.on ? clearIn(now()) : 0, x: ship.x, y: ship.y, z: ship.orbit.z, cargo: scrollTarget.stow.cargo, busy: scrollTarget.stow.busy, thrust: ship.orbit.thrust, satsT: ship.apart.satsT, turnT: ship.apart.turnT, wait: ship.apart.wait, hold: ship.orbit.hold, call: ship.landWanted }; },
    state: () => {
      const o = ship.orbit;
      return { on: o.on, turn: o.turn, t: o.turnT, lead: o.lead, bank: o.bank, shown: ship.bank, jets: o.jets, pass: o.pass, next: o.next, by: o.by, put: o.put, waited: o.waited, r: scrollTarget.pos.r, free: o.free, far: o.far, inc: o.inc, ax: o.ax, want: { ...o.want }, close: o.close, z: o.z, quick: o.quick, lag: o.lag, hurry: o.hurry, burn: o.burn, flip: o.flip, pace: o.pace, cx: o.cx, cy: o.cy, view: o.on ? orbitView(o, scrollTarget.pos.r, world.dims.cw, world.dims.vh, 8) : 0 };
    },
  };
  return { frameChase, frameLand, finishLand, liftoff, callIn: (t: number) => callAt() - t, act, ask, level };
}
export type Flight = ReturnType<typeof createFlight>;
