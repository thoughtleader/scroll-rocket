/** Drawing the ship each frame: the SVG hull's transform, flame, splash and heat, the roll program, and the frame handed to the 3D flier. */
import { PART_AT, arcRoll, arcSize, rollRate, rollStep } from '../core/arc';
import { rocketRollArt } from '../RocketArt';
import { scrollTarget } from '../ScrollTarget';
import type { Space3D } from '../planet3d';
import { clamp, easeIO, lerp, smooth, wrap } from '../core/math';
import { GEAR_VIEW, orbitSeen, orbitSettled, orbitShade, orbitTall } from '../core/orbit';
import { heatStart } from '../assets/hull-light';
import { STEP, deorbitMs, flopSway } from '../core/physics';
import { STACK } from '../core/scene';
import type { Rig } from './rig';

// The pad's plane in the depth scene, as a share of the camera distance (toward the viewer from the planet at the top of the page).
const Z_PAD = 0.68;

/**
 * Even frames. The flight moves the ship in whole physics steps (core/physics STEP, 240 a second) and a frame takes three, four or five of them as its clock
 * falls, so a ship drawn at its last step moved a quarter more or less from one frame to the next at a steady speed. The drawing puts it where it is at the
 * frame's own time instead: at its last step, and on (or back) along what that step moved it, by the part of a step between the two. Only the drawing has
 * this: the ship's place and heading are never written, so physics, hit tests, the catch and the booster's parting read the stepped ship, as they did.
 * `mx`, `my`, `ma`: what the last step moved and turned it (px, px, degrees). `f`: how far from that step it is drawn, in steps. `x`, `y`, `a`: what that adds.
 */
export type Lead = { mx: number; my: number; ma: number; f: number; x: number; y: number; a: number };
export const newLead = (): Lead => ({ mx: 0, my: 0, ma: 0, f: 0, x: 0, y: 0, a: 0 });
/** A step that took it further than this (px, degrees) was a jump and not a movement, so nothing is drawn on from it; and the furthest back it is drawn, in steps. */
const JUMP = 12, SWING = 8, BACK = 4;
/** Nothing is added: the ship is drawn at its step. */
export const leadNone = (L: Lead) => { L.mx = L.my = L.ma = L.f = L.x = L.y = L.a = 0; };
/**
 * A frame's lead. `n` steps were taken and the last of them moved the ship by (`mx`, `my`) and turned it `ma`; `acc` is the time not yet stepped and `late` how
 * long after the frame's own time the clock was read (both seconds). A frame with no step keeps the last movement and goes further along it. The ship is
 * never drawn at an earlier moment than it was last drawn at.
 */
export function leadTo(L: Lead, n: number, mx: number, my: number, ma: number, acc: number, late: number) {
  if (n > 0) { const jump = Math.abs(mx) > JUMP || Math.abs(my) > JUMP; L.mx = jump ? 0 : mx; L.my = jump ? 0 : my; L.ma = Math.abs(ma) > SWING ? 0 : ma; }
  L.f = Math.max(clamp((acc - late) / STEP, -BACK, 1), L.f - n);
  L.x = L.mx * L.f; L.y = L.my * L.f; L.a = L.ma * L.f;
}

/**
 * The same for the planet's way in, which is read from how far along the ship's arc is (`ship.arc.s`, stepped with it; core/arc `arcPlanet`): the planet comes
 * on a quarter more or less from one frame to the next unless what it is handed is the arc at the frame's own time. `was`: the arc at the last frame, as
 * stepped; `s`: what was handed on for it.
 */
export type ArcLead = { lead: Lead; was: number; s: number };
export const newArcLead = (s = 1): ArcLead => ({ lead: newLead(), was: s, s });
/** A step that added more than this to the arc put it there (the parting does); and the most that is handed on while the way is not over. */
const ARC_JUMP = 0.01, ARC_SHORT = 0.9999;
/**
 * The arc to hand on for a frame: `s` as stepped, `n` steps after the last frame, `acc` and `late` as `leadTo` takes them. What a step added is taken as the
 * mean of the frame's steps. It never goes back, and never says the way is over before the arc does. Off (`on` false), on a new stretch of flight (`fresh`),
 * with the way over or the arc set back for another flight, it is `s` itself.
 */
export function arcLead(A: ArcLead, on: boolean, fresh: boolean, s: number, n: number, acc: number, late: number) {
  const back = s < A.was, step = n > 0 ? (s - A.was) / n : 0;
  A.was = s;
  if (!on || fresh || back || s >= 1) { leadNone(A.lead); return (A.s = s); }
  leadTo(A.lead, n, step > 0 && step < ARC_JUMP ? step : 0, 0, 0, acc, late);
  return (A.s = Math.max(A.s, Math.min(s + A.lead.x, ARC_SHORT)));
}

export function createDraw(r: Rig) {
  const { ship, world, seq, logEv, at } = r;
  const { rocketEl, flameEl, plasmaEl, splashEl, hullEl } = r.els;
  /** What the fan was last told of where it ends (flight/draw `--fan-end`, `--fan-k`). */
  let fanEnd = '', fanK = '';
  const { sPad, groundY, parkY, offPad, artY } = r.geo;
  const { puffQ } = r.fx;
  /** What only the drawing keeps: the size and throttle it last showed, the 3D space it last drew into, and the roll. */
  const art = {
    sT: 0, thSm: 0, thT: 0, thPk: 0, thDecT: 0,
    sent: null as Space3D | null,
    rollArm: false, rollT0: -1, rollFrom: 0, rollTo: 0, rollDur: 800, rollV: 0, phi: 0, phiDrawn: 0,
    // even frames (`leadTo`): what this frame's drawing adds to the stepped ship, and how long after the frame's own time its clock was read (ms; Rocket's frame)
    lead: newLead(), late: 0,
    // and the arc as the planet is told it (`arcLead`)
    arc: newArcLead(),
    // quiet laps (flight/flight `quietLap`): a slow roll out from the home angle and back (deg and deg/s) and the salute's bank (deg), each on top of the roll
    // program's angle in the frame sent to the 3D ship and nowhere else; 0 is home, and 0 is all they ever are under a motion trace
    lap: { a: 0, v: 0 }, wag: 0,
  };
  // ---- even frames ----
  // Off while a motion-trace harness drives the page (it sets window.__trace): what it recorded is the ship drawn at its steps.
  const even = !('__trace' in window);
  let leadPh = ship.phase;
  /** No lead: the ship is drawn at its step (it has just been put somewhere: the pad, a liftoff), and the arc is handed on as it stands. */
  const still = () => { leadNone(art.lead); art.arc = newArcLead(ship.arc.s); };
  /**
   * The frame's lead, once its steps are taken (flight/flight): `n` of them, the last from (`x0`, `y0`) heading `a0`. Nothing is carried over a change of phase
   * (the frame it changes in is drawn at its step), and nothing is added once it is down: on the pad it stands where its step has it.
   */
  const lead = (n: number, x0: number, y0: number, a0: number) => {
    const L = art.lead, changed = ship.phase !== leadPh, was = leadPh;
    leadPh = ship.phase;
    // (--target-even: the planet's own switch, whatever the ship's is)
    arcLead(art.arc, even && world.tune.targetEven >= 0.5, changed, ship.arc.s, n, ship.acc, art.late / 1000);
    if (!even || world.tune.smooth < 0.5 || (ship.phase === 'land' && ship.stage === 'bounce')) { leadNone(L); return; }
    // (but for the way home's first frame, --rocket-handover: the ship goes on from where it is, and dropping the lead there was a step in what is seen)
    const fresh = changed && !(was === 'chase' && ship.phase === 'land' && world.tune.handover >= 0.5);
    if (fresh) leadNone(L);
    leadTo(L, n, ship.x - x0, ship.y - y0, wrap(ship.ang - a0), ship.acc, art.late / 1000);
    if (fresh) L.f = L.x = L.y = L.a = 0;
  };
  // The re-entry streaks flick (the stylesheet's rocket-flick) only while the heat shows: an animation on SVG paths repaints the page's root layer every frame,
  // seen or not, so it is paused (data-live="0") whenever the plasma is at 0.
  const streaksLive = (on: boolean) => { const v = on ? '1' : '0'; if (plasmaEl.getAttribute('data-live') !== v) plasmaEl.setAttribute('data-live', v); };

  // The stretch of the belly that is hot, in the drawing's y (nose 0): the sheath's two strokes are dashed down to it and a streak shows once the heat has
  // reached where it leaves the hull. The sheath's length at each y is measured once, here, from its own path; written only when the stretch has moved.
  const sheath = Array.from(plasmaEl.querySelectorAll<SVGPathElement>('.rocket__sheath path')), streaks = Array.from(plasmaEl.querySelectorAll<SVGPathElement>('.rocket__streak'));
  /** Where each streak leaves the hull (the drawing's y), in the artwork's order. */
  const STREAK_Y = [4.2, 27.5, 10, 18];
  const edge: [number, number][] = [];
  try { const p = sheath[0], n = p.getTotalLength(); for (let i = 0; i <= 40; i++) edge.push([p.getPointAtLength((n * i) / 40).y, (n * i) / 40]); } catch { /* no path geometry here: the whole sheath, as it was */ }
  const along = (y: number) => {
    if (y <= edge[0][0]) return 0;
    for (let i = 1; i < edge.length; i++) if (y <= edge[i][0]) return lerp(edge[i - 1][1], edge[i][1], (y - edge[i - 1][0]) / Math.max(1e-6, edge[i][0] - edge[i - 1][0]));
    return edge[edge.length - 1][1];
  };
  let spanA = -1, spanB = -1, streaksOn = 15;
  const heatSpan = (fore: number, aft: number) => {
    if (edge.length < 2) return;
    const a = Math.round(along(fore) * 4) / 4, b = Math.round(along(aft) * 4) / 4, whole = a <= 0 && b >= edge[edge.length - 1][1];
    if (a !== spanA || b !== spanB) {
      spanA = a; spanB = b;
      for (const p of sheath) { p.style.strokeDasharray = whole ? '' : `${Math.max(0.01, b - a).toFixed(2)} 999`; p.style.strokeDashoffset = whole ? '' : (-a).toFixed(2); }
    }
    let on = 0;
    for (let i = 0; i < streaks.length; i++) if (STREAK_Y[i] >= fore - 1 && STREAK_Y[i] <= aft + 1) on |= 1 << i;
    if (on !== streaksOn) { streaksOn = on; streaks.forEach((s, i) => { s.style.visibility = on & (1 << i) ? '' : 'hidden'; }); }
  };

  // ---- the roll program: once per launch, a beat after it leaves the pad, it rolls (tuned: amount in turns, duration, delay) ----
  // Art only (RocketArt rocketRollArt): the window slides round, the fins trade width, the steel of the far side comes into view. Physics never sees it.
  const finB = Array.from(hullEl.querySelectorAll<SVGPathElement>('.rocket__rfins--back path'));
  const finF = Array.from(hullEl.querySelectorAll<SVGPathElement>('.rocket__rfins--front path'));
  const steelEl = hullEl.querySelector<SVGPathElement>('.rocket__steel')!, winEl = hullEl.querySelector<SVGPathElement>('.rocket__window')!;
  // What its flights home have left on the tiles (RocketArt ShipWear reads --ship-wear): on the flier, and on the pill's own rocket, which is the one seen parked.
  const wearEl = hullEl.querySelector<SVGGElement>('.rocket__wear');
  let wearShown = 0;
  /** `now`: written whatever it was (a new ship's none, or the host may have drawn its icon anew). A whole mark is always written, so the parked ship shows it right in. */
  const drawWear = (now = false) => {
    // (the wear the hull's light shows, core/wear: a flight's new mark waits for the heat to go, then comes in as its last edge cools)
    const wear = ship.hull.wear;
    if (!now && (wear === wearShown || (Math.abs(wear - wearShown) < 0.04 && wear % 1 !== 0))) return;
    wearShown = wear;
    for (const el of [rocketEl, document.querySelector<HTMLElement>(at.current.icon)]) el?.style.setProperty('--ship-wear', wearShown.toFixed(2));
  };
  const drawRoll = (force = false) => {
    if (!force && Math.abs(art.phi - art.phiDrawn) < 0.05) return;
    art.phiDrawn = art.phi;
    const r = rocketRollArt(art.phi);
    r.fins.forEach((f, k) => {
      const on = f.front ? finF[k] : finB[k], off = f.front ? finB[k] : finF[k];
      if (!on || !off) return;
      off.setAttribute('d', '');
      on.setAttribute('d', f.d);
      on.style.fill = f.steel ? `color-mix(in oklab, var(--muted) ${(94 - 24 * f.tone).toFixed(1)}%, var(--paper))` : f.tone < 0.999 ? `color-mix(in oklab, var(--ink) ${(f.tone * 100).toFixed(1)}%, var(--muted))` : '';
      on.style.strokeWidth = f.edge > 0.01 ? (0.55 * f.edge).toFixed(2) : '0';
    });
    steelEl.setAttribute('d', r.steel);
    if (wearEl) wearEl.style.display = Math.abs(wrap(art.phi)) < 1 ? '' : 'none'; // the marks are drawn for the tiles facing us
    winEl.setAttribute('d', r.win);
  };
  const stepRoll = (t: number, dt: number) => {
    // With a booster it is one slow turn, all the way up (core/arc): the steel side comes round, and at the planet its window and its tiles are
    // toward us again. In the belly flop the tiles go down into the heat; upright again, they face us for the catch.
    if (seq.s.booster && ship.phase !== 'pad') {
      art.rollArm = false; art.rollT0 = -1;
      const down = ship.phase === 'land', home = 360 * Math.round((art.phi + (down ? 45 : 0)) / 360);
      const want = down ? home - (ship.stage === 'flop' ? 90 : 0) : ship.arc.s < 1 ? Math.sign(world.tune.roll) * arcRoll(ship.arc.s) : home;
      [art.phi, art.rollV] = rollStep(art.phi, art.rollV, want, rollRate(ship.arc.s), dt);
      drawRoll();
      return;
    }
    if (art.rollArm && ship.liftT >= 0 && t - ship.liftT >= world.tune.rollDelay) {
      art.rollArm = false;
      if (Math.abs(world.tune.roll) > 0.01) { art.rollT0 = t; art.rollFrom = art.phi; art.rollTo = art.phi + world.tune.roll * 360; art.rollDur = Math.max(100, world.tune.rollT); logEv(t, `roll ${world.tune.roll} turn`); }
    }
    if (art.rollT0 >= 0) {
      const k = clamp((t - art.rollT0) / art.rollDur, 0, 1);
      art.phi = lerp(art.rollFrom, art.rollTo, easeIO(k));
      if (k >= 1) { art.rollT0 = -1; art.phi = art.rollTo; }
    }
    drawRoll();
  };
  /** Heading home: a roll still pending is called off, and one that left it part-way round (under a full turn) carries on to the next
   *  whole turn during the fall, so the window is back where the icon has it by touchdown. */
  const rollHome = (t: number) => {
    art.rollArm = false;
    if (seq.s.booster) return;
    const goal = art.rollT0 >= 0 ? art.rollTo : art.phi, end = Math.round(goal / 360) * 360;
    if (art.rollT0 >= 0 && end === art.rollTo) return;
    if (Math.abs(end - art.phi) < 0.05) { art.rollT0 = -1; art.phi = end; return; }
    art.rollFrom = art.phi; art.rollTo = end; art.rollT0 = t; art.rollDur = Math.max(400, world.tune.rollT * Math.min(1.5, Math.abs(end - art.phi) / 180));
  };

  // ---- the 3D flier (planet3d draws it in the planet's strip canvas, so it can pass behind the ring) ----
  // While it is flying (chase or landing) and inside the strip it is drawn in 3D and the SVG hull, halo and flame hide (the stylesheet's [data-r3d]);
  // on the pad, outside the strip, with the switch off or without WebGL it is the SVG rocket as before. Near the pad the 3D rocket is flat-lit (shade 0).
  const drop3d = () => {
    ship.zf = 0; ship.zN = 0; ship.zR = 0; ship.zK = 1;
    if (ship.r3d) { ship.r3d = false; rocketEl.dataset.r3d = '0'; }
    if (art.sent) { art.sent.setRocket(null); art.sent = null; }
  };
  const render = (t: number, e: number) => {
    const size = world.tune.size, H = (size * 40) / 24;
    const dp = Math.hypot(ship.x - world.dims.pad.x, offPad(ship.y));
    // Size: from its pad size it grows (eased) to flight size over the tuned grow time after liftoff; coming home it shrinks back
    // over the last 120 px of the approach. Slewed, so a relight or a cancelled landing never pops.
    const sp = sPad(), sDt = clamp((t - art.sT) / 1000, 0, 0.1); art.sT = t;
    // The growth starts once it has actually left the pad (the engine spools up with it sitting there first).
    if (ship.phase === 'chase' && ship.liftT < 0 && ship.y < parkY() - 2) ship.liftT = t;
    const gk = ship.phase === 'chase' ? (ship.launchT > -1e8 && world.tune.growT > 0 ? (ship.liftT < 0 ? 0 : clamp((t - ship.liftT) / world.tune.growT, 0, 1)) : 1) : -1;
    const sWant = lerp(sp, 1, gk >= 0 ? (gk < 0.5 ? 4 * gk * gk * gk : 1 - Math.pow(-2 * gk + 2, 3) / 2) : smooth(clamp(dp / 120, 0, 1)));
    const sRate = (Math.abs(1 - sp) / 0.3) * sDt;
    ship.sCur += clamp(sWant - ship.sCur, -sRate, sRate);
    stepRoll(t, sDt);
    const wob = ship.phase === 'chase'
      ? Math.sin(t / 60) * Math.exp(-(t - ship.jinkT) / 500) * 2.5 + (e > 0.3 ? Math.sin(t / 55) * (ship.thrNow / Math.max(1, world.tune.main)) * 2 : 0)
      : ship.stage === 'flop' ? flopSway(t, t - ship.landT, deorbitMs(world.tune.deorbit, ship.landQuick), clamp(ship.vy / Math.max(1, ship.vTerm), 0, 1), ship.angV) : 0;
    const a = ship.ang + ship.fxNow.spin + wob, ld = art.lead; // (`ld`: even frames; added to where the ship is drawn and to nothing else)
    // 3D or SVG this frame (see drop3d): flying, inside the strip, the switch on and the canvas ready. Decided first, since the depth sizes everything below.
    const gl3 = scrollTarget.gl, xw = ship.x + ship.fxNow.ox;
    const edge = scrollTarget.glLeft + (ship.r3d ? 8 : 36);
    // (and its programs linked: a flight begun in the first moment after a cold load flies flat for the frames that takes, rather than stop for them)
    // (a flight home that left from over the far side at the window's edge drifts on past it, core/orbit orbitLeavesOver: it stays the 3D one, and keeps the
    // orbit's shade, which only lessens from there, on the way back and with time (the pad may stand at that edge too), so it lights up and not all at once)
    const drift = ship.r3d && ship.phase === 'land' && ship.landShade >= 0;
    const want3d = world.r3dCfg >= 0.5 && !!gl3 && gl3.ready() && (ship.phase === 'chase' || ship.phase === 'land') && (ship.orbit.on || (xw > edge && (xw < world.dims.cw - 8 || drift)));
    if (want3d !== ship.r3d) { ship.r3d = want3d; rocketEl.dataset.r3d = want3d ? '1' : '0'; }
    // Its depth follows the flight: the share of the way from the pad to the planet's lane it has covered (0 on the pad, 1 at the lane), eased. Continuous in x, y, so it never snaps.
    const sp3 = scrollTarget.pos;
    if (want3d && world.r3dScaleCfg >= 0.5 && sp3.r > 1) {
      const lx = scrollTarget.left - 4 - size / 2, ly = scrollTarget.y;
      const dl = Math.max(0, Math.hypot(xw - lx, ship.y + ship.fxNow.oy - ly) - 12);
      ship.zf = dp + dl > 1e-3 ? smooth(clamp(dp / (dp + dl), 0, 1)) : 0;
      // The near ratio: at the planet's depth it stands this share of the planet's diameter tall, never below the floor (px); the camera distance does the rest.
      const camD = scrollTarget.camD, hFlat = (27.2 * size) / 24;
      // The pad's plane sits a fixed way toward the viewer; the rocket parks parkDepth of the way from there to the planet (which itself comes nearer as the page scrolls), and the floor
      // is only a backstop: it pulls the parked depth shallower when that would draw it under the least height.
      ship.zN = camD * Z_PAD;
      const zp = scrollTarget.zp;
      let rzp = ship.zN - (ship.zN - zp) * world.r3dPark;
      const kPark = (camD - ship.zN) / (camD - rzp), kMin = world.r3dFloor / hFlat;
      if (kPark < kMin) rzp = camD - (camD - ship.zN) / kMin;
      ship.zR = ship.zN + (rzp - ship.zN) * ship.zf;
      ship.zK = (camD - ship.zN) / (camD - ship.zR);
    } else { ship.zf = 0; ship.zN = 0; ship.zK = 1; }
    // On the way up with a booster its size is the arc's, whatever its depth makes of it.
    const orbits = seq.s.booster && want3d && sp3.r > 1, tall = 27.2 * (size / 24);
    if (ship.phase === 'chase' && ship.arc.s < 1) ship.sCur = arcSize(ship.arc.s, sp, orbits ? orbitTall(sp3.r) / tall : ship.zK, (world.tune.swell * 24) / size) / ship.zK;
    // In orbit it has the planet's depth and its own before or behind it, so the planet hides it as it goes round the back.
    else if (ship.orbit.on && want3d) {
      const camD = scrollTarget.camD;
      ship.zf = 1; ship.zR = scrollTarget.zp + (ship.orbit.z * (camD - scrollTarget.zp)) / camD; ship.zK = (camD - ship.zN) / (camD - ship.zR);
      const size3 = orbitTall(sp3.r, ship.orbit.z) / tall;
      ship.sCur = (ship.shown + (size3 - ship.shown) * (1 - Math.exp(-sDt * 4))) / ship.zK;
    } else if (seq.s.booster && ship.phase === 'land') {
      // home: from its size up there to its size on the pad, by how far down it is
      // (started from no higher than the arms there is no way down to measure by: then, and once the arms have it, it is simply brought to its pad size)
      const fell = ship.y0 < r.geo.catchY() - 20 ? smooth(clamp((ship.y - ship.y0) / (r.geo.catchY() - ship.y0), 0, 1)) : smooth(clamp((t - ship.landT) / 700, 0, 1));
      ship.sCur = lerp(ship.homeSize, sp, Math.max(fell, ship.touched ? smooth(clamp((t - ship.bounceT) / 300, 0, 1)) : 0)) / ship.zK;
    }
    ship.shown = ship.sCur * ship.zK;
    rocketEl.style.transform = `translate3d(${(ship.x + ship.fxNow.ox + ld.x - size / 2).toFixed(2)}px, ${(ship.y + ship.fxNow.oy + ld.y - 0.365 * H).toFixed(2)}px, 0) rotate(${(a + ld.a).toFixed(2)}deg) scale(${(ship.sCur * ship.zK).toFixed(3)})`;
    // The main engine's plume follows the throttle: idle is a small flicker, full thrust a plume about 1.7 rockets long (wide and bright),
    // in the vacuum it widens and fades. At liftoff it sputters, then grows with the spool-up (a ramped thrust is a growing flame).
    const burn = ship.phase === 'land' && ship.stage === 'flip' && ship.thrNow > 0;
    // The plume follows a smoothed throttle (quick to flare, slow to die, so a bang-bang cruise holds a steady plume) and never falls
    // below an ember while the rocket is climbing at speed.
    const thDt = clamp((t - art.thT) / 1000, 0, 0.1); art.thT = t;
    const thRaw = clamp(ship.thrNow / Math.max(1, world.tune.main * (ship.phase === 'land' ? 0.4 : 0.15)), 0, 1.25); // climbing thrust peaks near 0.18 x main; the landing burn runs to 0.4
    // The flame lingers and decays after a burn (--rocket-flame-decay): it shortens and narrows first, then fades, with a faint flicker as it dies.
    const fD = (world.tune.flameDecay / 1000) * clamp(world.tune.elegance * 1.43, 0, 1);
    if (ship.phase === 'chase' && !ship.ctl.legacy && fD > 0.02) {
      if (thRaw >= art.thSm - 0.002) { art.thSm += (thRaw - art.thSm) * (1 - Math.exp(-thDt * 14)); art.thPk = art.thSm; art.thDecT = 0; }
      else { art.thDecT += thDt; art.thSm = Math.max(thRaw, art.thPk * Math.pow(1 - clamp(art.thDecT / fD, 0, 1), 2.2)); }
    } else { art.thSm += (thRaw - art.thSm) * (1 - Math.exp(-thDt * (thRaw > art.thSm ? 14 : ship.phase === 'chase' && !ship.ctl.legacy ? 10 : 2.4))); art.thDecT = 0; art.thPk = art.thSm; }
    const dying = art.thDecT > 0 && fD > 0 ? Math.sin(Math.PI * clamp(art.thDecT / fD, 0, 1)) : 0;
    const th = ship.phase === 'chase' && ship.ctl.legacy ? Math.max(art.thSm, clamp(-ship.vy / Math.max(1, world.tune.vmax), 0, 1) * 0.3) : ship.phase === 'chase' ? art.thSm : thRaw;
    const lt = ship.phase === 'chase' ? (t - ship.launchT) / 1000 : 9;
    const sputter = lt < 1.1 && Math.random() < 0.22 ? 0.35 : 1;
    const fl = ship.fxNow.flame ?? clamp((0.12 + 4.2 * Math.pow(th, 1.1)) * world.tune.flame * sputter, 0, 6);
    const flick = 1 + (Math.random() - 0.5) * (0.25 + 0.25 * th + 0.3 * dying);
    const widBase = lerp(1.9, (0.75 + 0.55 * Math.min(th, 1)) * (burn ? 1.25 : 1), e);
    const sx = widBase * (0.9 + Math.random() * 0.2);
    const lenBase = Math.max(0.001, fl * lerp(1.25, 1, e)); // the 3D flame's length: no per-frame jitter (its shader flickers), the pad-fan clip below still applies
    let sy = Math.max(0.001, fl * flick * lerp(1.25, 1, e)), cut = 0;
    const sy0 = sy;
    const stacked = seq.s.stacked, drop = stacked ? STACK : 0; // on a booster the flame comes from its bells, that far under the ship's
    // The plume never draws below the pad's top surface (the pill's live rect): what it loses of its length becomes a flat fan along that edge.
    // The same rule runs backwards at liftoff: wide on the pad first, then it lengthens as the rocket climbs out of the pill.
    const pl = world.dims.pill;
    if (pl.ok && Math.cos((a * Math.PI) / 180) > 0.85 && ship.x > pl.l - 8 && ship.x < pl.r + 8 && ship.y <= world.dims.pad.y + 4) {
      const u = (size / 24) * ship.sCur;
      const nozzleY = ship.y + ship.fxNow.oy + (28 - 14.6 + drop) * u;
      // The fan along the pad runs only while it is setting down on, or lifting off, the icon's spot; any other time the plume just stops short of the pill.
      const onPad = Math.abs(ship.x + ship.fxNow.ox - world.dims.pad.x) < Math.max(14, world.dims.pad.g) &&
        ((ship.phase === 'land' && ship.stage !== 'flop') || (ship.phase === 'chase' && (t - ship.launchT) / 1000 < 3));
      const room = Math.max(0, (onPad ? groundY() : pl.t - 2) - nozzleY);
      const want = 12 * sy * u;
      if (want > room) { if (onPad) cut = want - room; sy = Math.max(0.001, room / (12 * u)); }
      // With the bells on the button the red fan shows along it from the moment of ignition, before there is any length of flame to lose.
      if (stacked && onPad && ship.phase === 'chase' && t - ship.launchT < 1200 && room < 4) cut = Math.max(cut, 9);
    }
    // (lit while still on the booster, its flame has nowhere to go but out through the ring: booster3d's flash)
    // (just parted, the booster is still right under it: the plume lengthens as the booster falls clear, and does not run down its side)
    const own = stacked ? 0.1 : lerp(0.1, 1, smooth(clamp((r.booster.since(t) - 0.1) / 0.9, 0, 1))), lenQ = lenBase * (sy / sy0) * own;
    const plume = `translate(12 28) scale(${sx.toFixed(2)} ${(sy * own).toFixed(3)}) translate(-12 -28)`;
    flameEl.setAttribute('transform', plume);
    if (cut > 0.5) {
      const w = Math.min(80, 5 + cut * 2.4), hh = 2 + Math.min(cut, 20) * 0.15, x = ship.x + ship.fxNow.ox - pl.l;
      splashEl.style.transform = `translate3d(${x.toFixed(1)}px, ${(groundY() - pl.t).toFixed(1)}px, 0) scale(${(w / 50).toFixed(3)}, ${(hh / 10).toFixed(3)})`;
      splashEl.style.opacity = Math.min(1, cut / 6 * (0.85 + Math.random() * 0.15)).toFixed(2);
      // The fan never crosses the tower: while it stands the fan ends at its footing (or at the pill's right end, if that comes first). The fan is
      // told where that is in its own box, which is 100 wide with the ship's axis at 50, and how wide it is drawn (the stylesheet fades its paint
      // out there). Written only while it is lit, and only when it has changed.
      const end = (seq.s.booster || seq.s.tower !== 'off') && pl.ok ? `${(50 + (Math.min(pl.r, world.dims.towerL) - pl.l - x) * 50 / w).toFixed(1)}px` : '';
      const k = end ? (50 / w).toFixed(3) : '';
      if (end !== fanEnd) splashEl.style.setProperty('--fan-end', (fanEnd = end));
      if (k !== fanK) splashEl.style.setProperty('--fan-k', (fanK = k));
    } else splashEl.style.opacity = '0';
    if (splashEl.hasAttribute('data-bells') !== stacked) splashEl.toggleAttribute('data-bells', stacked);
    const flameOp = lerp(0.45, 1, e) * clamp(0.4 + 0.8 * th, 0, 1);
    // The ship's own engine is dark while it rides a booster, and lights just before they part (1 with no booster).
    const lit = r.booster.lit(t);
    flameEl.style.opacity = lit > 0 ? (flameOp * lit).toFixed(2) : '0';
    const shade = Math.max(smooth(clamp(dp / 120, 0, 1)), (world.zoom - 1) / Math.max(0.01, world.tune.launchZoom - 1)); // (looked at from close in, it is lit: that is the look in's whole point)
    // Before the ship's own frame, so the planet draws both at once.
    r.booster.show(t, want3d, { a, shade, th, sx, sy, op: flameOp });
    {
      if (want3d && gl3) {
        art.sent = gl3;
        gl3.setRocket({
          // (a launch is looked at from close in, world.zoom: bigger, and that much farther from the pad's foot)
          // (`show` is what the gear, a relay, a salvage and a look through the porthole wait for: never with the hull off its home angle, `art.lap` and `art.wag`,
          // which belong to an orbit and are not drawn out of one)
          x: world.dims.pad.x + (xw + ld.x - world.dims.pad.x) * world.zoom, y: artY(29.56) + (ship.y + ship.fxNow.oy + ld.y - artY(29.56)) * world.zoom, u: (size / 24) * ship.sCur * world.zoom, a: a + ld.a, roll: art.phi + (ship.orbit.on ? art.lap.a + art.wag : 0), vx: ship.vx, vy: ship.vy, shade, wear: ship.hull.wear, hull: ship.hull, park: ship.orbit.on ? orbitSettled(ship.orbit) && !ship.visited : undefined, show: !ship.orbit.on || (art.lap.a === 0 && art.wag === 0 && orbitSettled(ship.orbit) && orbitSeen(ship.orbit, scrollTarget.pos.r, GEAR_VIEW, world.dims.cw, world.dims.vh, ship.orbit.z > 0 && ship.x < scrollTarget.pos.cx - 0.5 * scrollTarget.pos.r)), dim: ship.orbit.on ? orbitShade(ship.orbit, ship.x, ship.y, scrollTarget.pos.r, world.dims.cw) : drift ? (ship.landShade = Math.min(ship.landShade, orbitShade(ship.orbit, ship.x, ship.y, scrollTarget.pos.r, world.dims.cw), 1 - smooth(clamp((t - ship.landT - 700) / 800, 0, 1)))) : 0, alarm: ship.alarm, flinch: world.tune.dodgeFlinch,
          fx: sx, fy: sy, fo: flameOp * lit,
          fl3: { len: lenQ, wid: widBase, th, dying, e, brake: ship.fxNow.brake || burn, flick: world.tune.flameFlick, core: world.tune.flameCore, parts: world.tune.flameParts }, puffs: puffQ.splice(0),
          bare: ship.orbit.on, bankOn: world.r3dBankCfg >= 0.5 && !ship.orbit.on, depthOn: world.r3dDepthCfg >= 0.5 && !ship.orbit.on, zf: ship.zf, zN: ship.zN, zr: ship.zR, fade: world.r3dFadeCfg >= 0.5 ? 0.3 * ship.zf : 0, t: t / 1000, tilt: ship.orbit.on ? clamp((Math.atan2(ship.orbit.vz, Math.hypot(ship.vx, ship.vy)) * 180) / Math.PI, -50, 50) * smooth(clamp(ship.orbit.age / 0.6, 0, 1)) * Math.cos(Math.PI * smooth(ship.orbit.flip)) : ship.phase === 'chase' && ship.xf.ph !== 0 ? clamp(ship.angV * 0.06, -38, 38) : 0,
        });
      } else { puffQ.length = 0; drop3d(); }
    }
    drawWear();
    // Re-entry heat along the belly: strongest at speed, flickering, gone when it turns upright.
    // It starts at the leading shoulder and spreads along the belly with the glow on the hull (core/wear heatStep): the sheath is drawn over that stretch only.
    const hl = ship.hull, hot = hl.spread >= 0;
    if (ship.plasmaCur > 0.01 && (hot || hl.gain <= 0 || ship.plasmaCur >= heatStart)) {
      streaksLive(true);
      plasmaEl.style.opacity = Math.min(1, ship.plasmaCur * 1.25 * (0.85 + Math.random() * 0.15)).toFixed(2);
      plasmaEl.style.setProperty('--pl', ship.plasmaCur.toFixed(2));
      heatSpan(hot ? hl.fore : 0, hot ? hl.aft : 99);
    } else { streaksLive(false); plasmaEl.style.opacity = '0'; }
    // Only the rocket's own small hit area takes the pointer, and not while it is on or near the pad (the pill is there) or setting down.
    const hit = !stacked && !(ship.orbit.on && ship.orbit.z < 0) && (ship.phase === 'chase' || (ship.phase === 'land' && ship.stage === 'flop')) && dp > 40;
    if ((rocketEl.dataset.hit === '1') !== hit) rocketEl.dataset.hit = hit ? '1' : '0';
  };
  /** px per unit of the art at the parting, as far as can be told from the pad: the ship's size there is the arc's (see `render`), and the stack needs the height for it (flight/page). */
  const stagedUnit = () => {
    const size = world.tune.size, sp3 = scrollTarget.pos, orbits = world.r3dCfg >= 0.5 && !!scrollTarget.gl && sp3.r > 1;
    return (size / 24) * arcSize(PART_AT, sPad(), orbits ? orbitTall(sp3.r) / (27.2 * (size / 24)) : 1, (world.tune.swell * 24) / size);
  };
  return { art, streaksLive, drawRoll, rollHome, drop3d, render, stagedUnit, wear: drawWear, lead, still };
}
export type Draw = ReturnType<typeof createDraw>;
