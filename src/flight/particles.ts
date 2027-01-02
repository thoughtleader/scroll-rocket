/** The particle pool (a span each): smoke, RCS puffs, dust; and how each moves. */
import { driftX, fallY, frost } from '../assets/pad-details';
import type { Puff3 } from '../flame3d';
import { lerp } from '../core/math';
import type { Rig } from './rig';

export const PUFFS = 100;
export const SMOKE = 'color-mix(in oklab, var(--ink) 32%, var(--paper))';
const RCS = 'color-mix(in oklab, var(--ink) 14%, var(--paper))';
/** A marked thruster puff (the salute's, the retro puff's: `mark`, --rocket-puff-mark) lives this much longer and grows this much larger for each 1 of its mark; its grey deepens with it (flame3d). */
export const MARK_LIFE = 0.9, MARK_SIZE = 1;
/** What a booster's engines blow off a flooded pad. */
const STEAM = 'color-mix(in oklab, var(--ink) 17%, var(--paper))';
/** A flake of frost off the steel: white, with a grey rim so that it shows on the paper as well as on the hull. */
export const FROST = 'radial-gradient(circle, #fff 42%, color-mix(in oklab, var(--muted) 72%, var(--paper)) 64%)';
/** A flake's width as a share of a puff's (7 px), and how long it lasts for each ms the drawing gives it (a puff fades all its life, so it is gone to the eye well before its end). */
const FLAKE = 0.3, FLAKE_LAST = 1.4;

/** How much wider a fully soft puff of the landing burn is: a fade from the middle to nothing then holds the ink the flat round did. */
const SOFT_WIDE = 0.7;
let soft = { k: 0, wide: 1, look: SMOKE };
/**
 * A puff of the landing burn as soft vapour, `k` the tune's `burnSoft`: `look` is what its span is painted with, solid as far as 1 - `k` of the way out
 * and clear at its edge, and `wide` what its size is multiplied by. At 0 it is the flat round it was. Made again only where `k` has changed.
 */
export function burnSoft(k: number) {
  if (k !== soft.k) soft = { k, wide: 1 + SOFT_WIDE * k, look: k > 0 ? `radial-gradient(circle closest-side, ${SMOKE} ${Math.round(100 * (1 - k))}%, transparent)` : SMOKE };
  return soft;
}

// Smoke moves in straight lines; vapor (vap) is integrated instead: heavier than air, it sinks (g), slows (k), and on the floor it spreads and rolls.
export type Puff = { el: HTMLSpanElement; t0: number; life: number; x: number; y: number; vx: number; vy: number; s0: number; s1: number; a: number; live: boolean; vap: boolean; g: number; k: number; floor: number; cx: number };

export function createParticles(r: Rig) {
  const { ship, world, vap, seq } = r;
  const { puffEls } = r.els;
  const { headVec } = r.geo;

  const puffs: Puff[] = puffEls.filter((e): e is HTMLSpanElement => !!e)
    .map((el) => ({ el, t0: 0, life: 1, x: 0, y: 0, vx: 0, vy: 0, s0: 1, s1: 1, a: 0, live: false, vap: false, g: 0, k: 0, floor: Infinity, cx: 0 }));
  // RCS puffs go to the 3D flier's own pool while it is drawn (flame3d): same timing, place and velocity, a different renderer.
  const puffQ: Puff3[] = [];
  const emit = (t: number, px: number, py: number, pvx: number, pvy: number, life: number, s0: number, s1: number, a: number, color = SMOKE, mark = 0) => {
    if (color === RCS && ship.r3d && puffQ.length < 24) { puffQ.push({ x: px, y: py, vx: pvx * ship.zK, vy: pvy * ship.zK, life: life / 1000, s0: s0 * ship.zK, s1: s1 * ship.zK, a, m: mark }); return undefined; }
    const p = puffs.find((q) => !q.live);
    if (!p) return;
    Object.assign(p, { t0: t, life, x: px, y: py, vx: pvx * ship.zK, vy: pvy * ship.zK, s0: s0 * ship.zK, s1: s1 * ship.zK, a, live: true, vap: false });
    // (a marked puff the flat drawing shows is a deeper grey too, as the 3D flier's is)
    p.el.style.background = mark > 0 && color === RCS ? `color-mix(in oklab, var(--ink) ${Math.round(14 + 24 * mark)}%, var(--paper))` : color;
    return p;
  };
  const anyPuff = () => puffs.some((p) => p.live);
  /**
   * A tiny RCS puff at a hull point (u along the body toward the nose, s across it) blowing along the world vector (ex, ey): quick and small in space, a little
   * longer in air. `mark`: one that is meant to be seen at a reader's size (0: as every other).
   */
  const rcsPuff = (t: number, u: number, s: number, ex: number, ey: number, e: number, mark = 0) => {
    const at = rcsSpot(u, s);
    emit(t, at.x, at.y, ex * (110 + Math.random() * 60), ey * (110 + Math.random() * 60), lerp(130, 320, e) * (1 + MARK_LIFE * mark), 0.4, lerp(0.7, 1.15, e) * (1 + MARK_SIZE * mark), 0.85, RCS, mark);
  };
  /** Where on the window that hull point is this frame (the place a puff from it starts). */
  const spot = { x: 0, y: 0 };
  const rcsSpot = (u: number, s: number) => {
    const h = headVec(), k = world.tune.size * ship.sCur * ship.zK;
    spot.x = ship.x + ship.fxNow.ox + (h.nx * u * 0.52 + h.rx * s * 0.5) * k; spot.y = ship.y + ship.fxNow.oy + (h.ny * u * 0.52 + h.ry * s * 0.5) * k;
    return spot;
  };
  /** Pushing down (dirY > 0) or up: the pair of thrusters at the nose (or tail) shoulders blow the other way. */
  const rcsAxial = (t: number, dirY: number, e: number) => {
    for (const s of [-1, 1]) rcsPuff(t, dirY > 0 ? 1 : -1, s, 0, dirY > 0 ? -1 : 1, e);
  };
  /** Pushing right (dirX > 0) or left: the thrusters on the far side, at both ends, blow the other way. */
  const rcsSide = (t: number, dirX: number, e: number) => {
    for (const u of [-1, 1]) rcsPuff(t, u, dirX > 0 ? -1 : 1, dirX > 0 ? -1 : 1, 0, e);
  };
  const burst = (t: number, px: number, py: number, n: number, speed: number, rise: number) => {
    // With the tower up beside the pad the dust all blows the open way (left), away from it.
    const walled = seq.s.booster || seq.s.tower !== 'off';
    // The pad a booster lights on is flooded (the deluge): what its engines blow off it at ignition is steam, pale, not dry dust.
    const color = seq.s.booster && t === ship.launchT && world.tune.deluge > 0 ? STEAM : SMOKE;
    for (let i = 0; i < n; i++) {
      const side = walled ? -1 : i % 2 ? 1 : -1;
      emit(t, px + side * (2 + Math.random() * 6), py, side * (speed * (0.35 + Math.random() * 0.65)), rise * Math.random() - 8, 800 + Math.random() * 300, 0.9, 2.5 + Math.random(), 0.6, color);
    }
  };
  // Frost: the steel is cold with propellant, and the first moments of the climb shake a few flakes of ice off it. Each is one puff from the pool
  // above, let go at its own moment from its own place on the hull (assets/pad-details), and falls clear along the way the drawing gives it;
  // nothing is rolled and nothing is made. `shed` is how many have gone since `frostT`; --rocket-frost under 1 lets fewer go, over 1 makes them bigger.
  let frostT = -1, shed = 0, lift = -1;
  const frostFall = (t: number) => {
    // (liftT is set once a launch has left the pad: a stack's own launch sheds, a ship alone has no cold steel)
    if (ship.liftT !== lift) { lift = ship.liftT; if (lift >= 0 && seq.s.booster && seq.s.stacked) { frostT = lift; shed = 0; } }
    if (frostT < 0) return;
    const amount = world.tune.frost, n = Math.min(frost.drops.length, Math.round(frost.drops.length * amount));
    while (shed < n && t - frostT >= frost.drops[shed]![0]) {
      const [, , ax, ay, vx, vy, life, , , size] = frost.drops[shed++]!;
      const h = headVec(), u = (world.tune.size / 24) * ship.sCur * ship.zK, s = FLAKE * size * Math.max(1, amount);
      emit(t, ship.x + ship.fxNow.ox + (h.rx * (ax - 12) - h.nx * (ay - 14.6)) * u, ship.y + ship.fxNow.oy + (h.ry * (ax - 12) - h.ny * (ay - 14.6)) * u,
        (driftX(life, vx) / life) * 1000, (fallY(life, vy) / life) * 1000, life * FLAKE_LAST, s, s * 0.8, 0.95, FROST);
    }
    if (shed >= n) frostT = -1;
  };
  // Dev checks: shed the flakes now, from wherever the ship flies (false on the pad: there is no climb to shake them off).
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __frost?: () => boolean }).__frost = () => { if (ship.phase === 'pad') return false; frostT = r.now(); shed = 0; return true; };
  const renderPuffs = (t: number, dt: number) => {
    frostFall(t);
    for (const p of puffs) {
      if (!p.live) continue;
      const k = (t - p.t0) / p.life;
      if (k >= 1) { p.live = false; p.vap = false; p.el.style.opacity = '0'; continue; }
      if (p.vap) {
        if (k < 0) { p.el.style.opacity = '0'; continue; } // a burst's puffs come out over a few frames
        if (p.y < p.floor) {
          // Out of the vent it slows, then sinks (heavier than air) toward a slow terminal speed.
          p.vx *= Math.exp(-p.k * dt);
          p.vy += (p.g - 2.4 * p.vy) * dt;
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.y >= p.floor) { p.y = p.floor; p.vy = 0; const dir = Math.sign(p.x - world.dims.pad.x) || (Math.random() < 0.5 ? -1 : 1); p.cx = dir * 0.01; p.vx = dir * (8 + Math.random() * 16) + p.vx * 0.3; }
        } else {
          // Pooled on the pad: it rolls outward, slowing, and billows a touch.
          // It spills a little past the pill's ends, then stalls there.
          const past = world.dims.pill.ok && (p.x < world.dims.pill.l - 6 || p.x > world.dims.pill.r + 4);
          p.vx *= Math.exp(-(past ? 7 : 1.6) * dt);
          p.x += p.vx * dt; p.y -= 2.2 * dt;
        }
        const s = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k));
        // Pooled vapor lies flat and spreads wide; out of the vent it is a small round wisp.
        p.cx = p.y >= p.floor ? Math.min(1, Math.abs(p.cx) + dt * 2.5) * (Math.sign(p.cx) || 1) : p.cx;
        const flat = Math.abs(p.cx);
        p.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) scale(${(s * (1 + 0.5 * flat)).toFixed(2)}, ${(s * (1 - 0.4 * flat)).toFixed(2)})`;
        p.el.style.opacity = (p.a * Math.min(1, k / 0.1) * Math.pow(1 - k, 1.4) * vap.vm).toFixed(3);
        continue;
      }
      const px = p.x + (p.vx * (t - p.t0)) / 1000, py = p.y + (p.vy * (t - p.t0)) / 1000;
      const s = p.s0 + (p.s1 - p.s0) * k;
      p.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) scale(${s.toFixed(2)})`;
      p.el.style.opacity = (p.a * (1 - k) * (1 - k)).toFixed(2);
    }
  };
  return { puffs, puffQ, emit, anyPuff, rcsPuff, rcsSpot, rcsAxial, rcsSide, burst, burnSoft, renderPuffs, RCS };
}
export type Particles = ReturnType<typeof createParticles>;
