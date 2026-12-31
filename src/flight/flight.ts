/** The flight itself: liftoff, the two frames (chasing, coming home), the landing's start and end, and the click manoeuvre that runs on top. */
import { scrollTarget } from '../ScrollTarget';
import { clamp, lerp, smooth, wrap } from '../core/math';
import { BELLY, STEP } from '../core/physics';
import { HOME_ROOM, HOME_WAIT, ORBIT_STAYS, flipRoom, orbitLeaves, orbitQuiet, orbitTurnAgain, orbitTurning, orbitView } from '../core/orbit';
import { bankKeys, emitMs, jetSpeed, jets, maxRollRate, nose, tail } from '../assets/polar-handoff';
import { debrisAt, dodge } from '../assets/dodge';
import { type Fx, NO_FX } from '../core/state';
import { extrasOn } from '../core/extras';
import { SCORCH_MAX, scorchStep } from '../core/wear';
import { SMOKE } from './particles';
import type { Rig } from './rig';

/** The streak a flight home leaves across the sky: the plasma's own glow, washed out. */
const TRAIL = 'color-mix(in oklab, #f2a24e 55%, var(--paper))';
/**
 * The jets of the turn up over the poles (assets/polar-handoff): two short bursts of pulses, each pulse a puff at the nose and one at the tail. A pulse this late, ms
 * (a slow frame), is dropped. Their puffs last and grow this far toward the ones it makes in air (0 to 1): the short ones of the braking turn are hardly seen here.
 */
const PULSES = jets.length * emitMs.length, JET_LATE = 120, JET_PUFF = 0.7;
const pulseAt = (i: number) => jets[Math.floor(i / emitMs.length)][0] + emitMs[i % emitMs.length];
/**
 * The step aside (assets/dodge): what is left of one that is called off eases away in this long, ms; where its thrusters sit, as the hull points of the other
 * puffs (toward the nose, across); and how many times longer their puffs last than the pack has them (150 ms is hardly seen here: this is as long as the puffs of
 * the turn up over the poles).
 */
const DODGE_OFF = 600, PORT_U = 0.52, PORT_S = 0.5, STEP_PUFF = 1.75;
/** How wide the porthole's iris is at rest and how much wider it can go, as the drawing has them. */
const IRIS = dodge.keys[0][1], IRIS_MORE = 1 - IRIS;

export function createFlight(r: Rig) {
  const { ship, world, mind, vap, cnt, docEl, seq, logEv, now, time, dbg } = r;
  const { layerEl, rocketEl, plasmaEl } = r.els;
  const { gx, bodyHalf, sPad, xBand, pillBlocks, earthOf, headVec, nozzle, groundY, parkY, catchY, landY, artY } = r.geo;
  const { emit, rcsPuff, rcsAxial, rcsSide, burst, RCS } = r.fx;
  const { measure, measurePad, thumb } = r.page;
  const { setShiver } = r.vapor;
  const { art, render, drawRoll, rollHome, drop3d, streaksLive } = r.draw;
  const { planAvoid, stepChase, stepLand, clampChase, jinkAway } = r.phys;
  const { endCountUi } = r.count;
  /** Where the turn up over the poles stood at the last frame (core/orbit `turn`), for the log. */
  let turnWas = 0;
  /** Whether it was in orbit at the last frame of the chase, for the host's `orbit` moment. */
  let orbiting = false;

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
    while (d.offT < 0 && d.jets < dodge.jetMs.length && d.ms >= dodge.jetMs[d.jets]) due = d.jets++; // (after a slow frame only the last tick that came due is let off)
    if (due >= 0 && d.ms - dodge.jetMs[due] < JET_LATE) {
      const h = headVec(), k = world.tune.size * ship.sCur * ship.zK, q = dodge.puff, x = ship.x + stepFx.ox - h.rx * d.side * PORT_S * k, y = ship.y + stepFx.oy - h.ry * d.side * PORT_S * k;
      ship.rcsT.r = t;
      for (let u = -1; u <= 1; u += 2) emit(t, x + h.nx * u * PORT_U * k, y + h.ny * u * PORT_U * k, -d.nx * q.pxS, -d.ny * q.pxS, q.lifeMs * STEP_PUFF, q.s0, q.s1, q.alpha, RCS);
    }
    return stepFx;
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
    if (ship.landWanted && !ship.man && beginLand(t)) return;
    // The tower rises beside the empty pad a beat after the rocket has climbed clear of the pill (and arms that swung clear at ignition close again).
    if (world.dims.pill.ok) seq.send({ type: 'chase', t, clear: seq.s.booster ? nozzle(0).y < artY(-46) : ship.y + bodyHalf() * ship.sCur < world.dims.pill.t - 4, delay: world.tune.towerDelay });
    // The countdown's numbers hold the word's place until the rocket has cleared the pill, then the pill's word fades back.
    if (cnt.cdUi && (ship.y + bodyHalf() * ship.sCur < world.dims.pill.t - 4 || t - cnt.cd0 > 3 * world.tune.countT + 4000)) endCountUi();
    if (!ship.landWanted && !ship.man) {
      const eng = Math.max(mind.lastScroll, mind.engageT, mind.engT);
      // a) walked away: nothing at all for the long idle (and not before the minimum stay);  b) back at the top: the mission is over.
      if (world.tune.idle > 0 && t - eng > world.tune.idle * (ship.orbit.on && document.hasFocus() ? ORBIT_STAYS : 1) && t - mind.stayFrom > world.tune.stay) { ship.landWhy = 'idle'; ship.landQuick = false; ship.landWanted = true; }
      // Scrolling never lands it (to the top, to the bottom, fast or slow): only an idle spell, the panel opening or the cursor engaging the pill.
      if (ship.landWanted && beginLand(t)) return;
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
    ship.orbit.free = !ship.orbit.hold && !scrollTarget.stow.busy && scrollTarget.stow.cargo !== 2 && ship.poise === 0 && ship.poiseK === 0 && !ship.visited && !ship.landWanted && !ship.man;
    ship.out.T = ship.out.rx = ship.out.ry = ship.out.h = 0;
    ship.acc += dt;
    let n = 0;
    while (ship.acc >= STEP && n < 16) { stepChase(STEP); ship.acc -= STEP; n++; ship.stepN++; if (dbg.__rocketTraceOn) (dbg.__rocketTrace ||= []).push([ship.stepN, +ship.x.toFixed(4), +ship.y.toFixed(4), +ship.ang.toFixed(4), +ship.angV.toFixed(3), Math.round(ship.Tact), ship.xf.ph]); }
    if (n >= 16) ship.acc = 0;
    clampChase(yMin, yMax);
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
    }
    turnWas = ob.on ? ob.turn : 0;
    if (ob.on !== orbiting) { orbiting = ob.on; if (orbiting) r.tell('orbit'); } // (a flight's first frames have no orbit yet, so each flight tells of its own)
    if (ob.on && orbitTurning(ob)) ship.apart.turnT = t;
    if (ob.on && ob.turn === 2 && ob.jets < PULSES) {
      const ms = ob.turnT * 1000;
      let due = -1;
      while (ob.jets < PULSES && ms >= pulseAt(ob.jets)) due = ob.jets++; // (after a slow frame only the last pulse that came due is let off)
      if (due >= 0 && ms - pulseAt(due) < JET_LATE) {
        const sp = jets[Math.floor(due / emitMs.length)][1], hv = headVec();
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
    if (ship.bank !== 0) { const phi = art.phi, v = art.rollV; art.phi = phi + ship.bank; render(t, E); art.phi = phi; art.rollV = v; }
    else render(t, E);
  };
  const frameLand = (t: number, dt: number) => {
    measurePad(); // the pill may still be making room for the tower: the target follows it
    ship.fxNow = sidestep(t, dt, ship.stage === 'flop' ? manFx(t) : NO_FX); // (what is left of a step aside it was called home from eases away as it leaves)
    ship.out.T = ship.out.rx = ship.out.ry = ship.out.h = 0;
    ship.acc += dt;
    let n = 0;
    while (ship.acc >= STEP && n < 16 && ship.phase === 'land') { stepLand(STEP); ship.acc -= STEP; n++; }
    if (n >= 16) ship.acc = 0;
    if (ship.phase !== 'land') return;
    const pad = world.dims.pad;
    const e = Math.max(earthOf(ship.y, ship.anchorY), smooth(clamp((t - ship.landT) / 250, 0, 1)));
    if (ship.out.h > 0) ship.thrNow = ship.out.T / ship.out.h;
    // Heat: it builds with speed through the air and goes when it turns upright.
    const target = ship.stage === 'flop' ? clamp((ship.vy / Math.max(1, ship.vTerm) - 0.2) / 0.7, 0, 1) * Math.sqrt(e) : 0;
    ship.plasmaCur += (target - ship.plasmaCur) * Math.min(1, dt * (ship.stage === 'flop' ? 4 : 18));
    // The heat marks its tiles as it burns: each flight home leaves a little more, for the visit.
    if (extrasOn()) ship.scorch = scorchStep(ship.scorch, ship.scorchTo, ship.plasmaCur, dt);
    // What burns off it hangs in the sky where it passed: a thin streak behind it, soon gone.
    if (extrasOn() && ship.plasmaCur > 0.3 && t - ship.trailT > 45) { ship.trailT = t; emit(t, ship.x, ship.y, 0, -5, 1500, 0.4, 1.3, 0.4 * ship.plasmaCur, TRAIL); }
    // The nose-and-tail thrusters that swing it round (thin air only).
    const turn = wrap(BELLY - ship.ang);
    if (ship.stage === 'flop' && e < 0.7 && Math.abs(turn) > 12 && t - ship.rcsT.r > 55) {
      ship.rcsT.r = t;
      const s = Math.sign(turn), h = headVec();
      rcsPuff(t, 1, -s, -s * h.rx, -s * h.ry, e); rcsPuff(t, -1, s, s * h.rx, s * h.ry, e);
    }
    if (ship.stage === 'flip' && ship.thrNow > 0) {
      ship.smokeAcc += 26 * world.tune.smoke * dt;
      while (ship.smokeAcc >= 1) { ship.smokeAcc -= 1; const q = nozzle(10); emit(t, q.x, q.y, (Math.random() - 0.5) * 60, 30 + Math.random() * 40, 750, 0.8, 2.3, 0.55); }
      if (!seq.s.booster && pad.y - ship.y < 70 && Math.random() < dt * 40) emit(t, pad.x + (Math.random() - 0.5) * 8, pad.y + 9, (Math.random() < 0.5 ? -1 : 1) * (50 + Math.random() * 80), -10 - Math.random() * 20, 800, 0.8, 2.5, 0.5);
    }
    render(t, 1);
    if (ship.stage === 'bounce' && ship.touched && t - ship.bounceT > 350 && Math.abs(ship.angV) < 1 && Math.abs(ship.x - pad.x) < 0.5 && Math.abs(ship.ang) < 0.4 && Math.abs(ship.sCur - sPad()) < 0.01) {
      finishLand(); render(t, 1);
    }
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
    if (ship.orbit.on && (!orbitLeaves(ship.orbit, ship.x, scrollTarget.pos.r, world.dims.cw) || (ship.y > catchY() - HOME_ROOM && t - ship.homeAskT < HOME_WAIT * 1000))) return false;
    ship.stowWaitT = -1;
    if (!seq.askLand()) return false; // the arms are busy (never, without a booster)
    ship.scorchTo = Math.min(SCORCH_MAX, ship.scorch + 1);
    if (ship.dodge.ms >= 0 && ship.dodge.offT < 0) ship.dodge.offT = t;
    ship.phase = 'land'; ship.arc.s = 1; ship.orbit.on = false; ship.homeSize = ship.shown; ship.goAround = false; ship.landWanted = false; ship.touched = false; ship.thrNow = 0; ship.acc = 0; ship.man = null; ship.fxNow = NO_FX; ship.xf.ph = 0; ship.xf.want = 0;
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
    const a = 0.8 * world.tune.grav, T = Math.max(0.5, world.tune.fallT) * (ship.landQuick ? 0.7 : 1);
    ship.vTerm = clamp(a * (T - Math.sqrt(Math.max(0, T * T - (2 * dist) / a))), 60, 2600);
    ship.vy = Math.max(ship.vy, 80);
    // The first push: a deorbit nudge from the thrusters.
    rcsAxial(t, 1, 0);
    return true;
  };
  const finishLand = (why = 'home') => {
    if (ship.phase !== 'pad') logEv(now(), `pad (${why})`);
    ship.homing = false; ship.landQuick = false; ship.goAround = false; ship.lostT = -1;
    ship.phase = 'pad'; ship.stage = 'flop'; ship.arc.s = 1; ship.orbit.on = false; scrollTarget.flying = false; scrollTarget.stow.req = false;
    // Home from a landing it hangs where the arms caught it (the pad's work then sets it down); snapped home it is seated.
    ship.x = world.dims.pad.x; ship.y = why === 'home' ? catchY() : parkY(); ship.vx = ship.vy = 0; ship.ang = ship.angV = 0; ship.man = null; ship.fxNow = NO_FX; ship.plasmaCur = 0; ship.thrNow = 0; ship.Tact = ship.Rx = ship.Ry = 0; ship.sCur = sPad();
    art.rollArm = false; art.rollT0 = -1; art.phi = art.rollV = 0; ship.bank = 0; drawRoll(true); noStep();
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
    art.rollArm = true; art.rollT0 = -1; art.phi = art.rollV = 0; ship.bank = 0; drawRoll(true); noStep();
    docEl.setAttribute('data-rocket-flying', '');
    rocketEl.style.visibility = 'visible';
    ship.thrNow = 0;
    render(t, 1);
    layerEl.dataset.show = '1';
    burst(t, world.dims.pad.x, groundY(), 10, 130, 24);
    // A booster's engines throw more, started a little wider. No faster than the first lot: smoke reaches no further over the page than it did.
    if (seq.s.booster) { burst(t, world.dims.pad.x - 3, groundY(), 10, 130, 18); burst(t, world.dims.pad.x - 6, groundY(), 6, 80, 12); }
  };
  // Dev checks: `go()` takes a settled ship back to the halfway orbit, to turn up over the poles again at its next pass; `state()` says where the turn stands.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __polar?: unknown }).__polar = {
    go: () => ship.orbit.on && orbitTurnAgain(ship.orbit),
    state: () => {
      const o = ship.orbit;
      return { on: o.on, turn: o.turn, t: o.turnT, lead: o.lead, bank: o.bank, shown: ship.bank, jets: o.jets, pass: o.pass, next: o.next, by: o.by, r: scrollTarget.pos.r, free: o.free, far: o.far, inc: o.inc, ax: o.ax, want: { ...o.want }, close: o.close, z: o.z, quick: o.quick, lag: o.lag, hurry: o.hurry, burn: o.burn, flip: o.flip, pace: o.pace, cx: o.cx, cy: o.cy, view: o.on ? orbitView(o, scrollTarget.pos.r, world.dims.cw, world.dims.vh, 8) : 0 };
    },
  };
  return { frameChase, frameLand, finishLand, liftoff };
}
export type Flight = ReturnType<typeof createFlight>;
