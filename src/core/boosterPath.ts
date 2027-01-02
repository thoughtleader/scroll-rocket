/**
 * The booster's way home, scripted (not physics): one pure function of a 0 to 1 clock. It parts from the ship at the ship's own speed,
 * is blown down and over by the ship's engines, rides the air down on its belly, rocking, turns upright late, brakes with its landing burn, comes straight down into the arms, tips a little toward them and hangs upright at no speed. Hurrying it is a faster clock (createBoosterClock), never another curve. No DOM, no timers.
 *
 * Lengths are window px (y down) and degrees (clockwise, 0 = nose up). The booster's reference point is its middle: half of its 45 units.
 * A unit is one of the rocket art's (core/scene.ts); `u` is px per unit on screen.
 */
import { clamp, lerp, smooth, wrap } from './math';
import { BOOSTER_HELD, MAST_FULL, STACK } from './scene';

/** The booster's middle and its half length, in the art's units (BoosterBody: y -16.8 to 28.2). */
export const CENTRE_Y = 5.7, HALF_LEN = 22.5;
/** The ship's pivot in the same art (the flier turns about (12, 14.6)). */
const SHIP_PIVOT_Y = 14.6;
/** Units from the ship's pivot back along its axis to the middle of the booster under it. */
export const PIVOT_GAP = CENTRE_Y + STACK - SHIP_PIVOT_Y;
/** Units from the ship's pivot down to the booster's bells, and how far (px) the ship holds above the lowest height it may part at. */
export const BELLS = 28.2 + STACK - SHIP_PIVOT_Y, HOLD_PX = 24;
/**
 * Whether a window has the height for a launch. The stack parts with its bells a booster length above the arms (window y `armsY`), and the
 * ship holds a little above that: its pivot has to get there, at `u` px per unit (its size at the parting), without passing `top`, the
 * highest it may fly. Where it cannot, the stack stays on the pad.
 */
export const stageFits = (armsY: number, u: number, top: number) => armsY - (2 * HALF_LEN + BELLS) * u - HOLD_PX >= top;
/** The outline's corners, (across, toward the nose) from the middle: ring, grid fins, flare, bells. One side; the other mirrors it. */
const CORNERS: readonly (readonly [number, number])[] = [[6, 22.5], [10.8, 16.5], [10.8, 11.7], [7.1, -20.1], [6.4, -22.5]];
/** The farthest corner from the middle. */
export const REACH = 23.4;

/** How far it tips toward the arms (the mast is on the right) as it comes to rest, deg. */
const TIP = 5;
/** How far it leans on the way down to a deck, deg. */
const LEAN = 7;
/** How long the blast takes to stop its climb, s. */
const BLAST = 0.14;

const R = Math.PI / 180;
const unit = (p: number) => clamp(p, 0, 1);
/** Quintic ease: no speed and no jolt at either end. */
const s5 = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);
const seg = (t: number, a: number, b: number) => s5(unit((t - a) / Math.max(1e-6, b - a)));
/** Distance covered (as a share of speed x time) by something whose speed eases to nothing: ends at 0.5. */
const coast = (s: number) => s - s * s * s + (s * s * s * s) / 2;
/** The area under s5 so far: ends at 0.5. */
const s5sum = (p: number) => p * p * p * p * (p * (p - 3) + 2.5);
/** The fall, 0 to 1: up to a steady speed by `a`, brakes from `b`, and arrives with no speed and no jolt. */
const fallen = (s: number, a: number, b: number) => {
  const d = s <= a ? a * s5sum(s / a) : s <= b ? s - a / 2 : b - a / 2 + (s - b) - (1 - b) * s5sum((s - b) / (1 - b));
  return d / ((1 + b - a) / 2);
};
/**
 * How the booster's fall is paced, as core/tune last read it (--rocket-booster-fall): 0 is one steady speed from the parting to the brake, 1 a fall that starts
 * slow, gathers to its fastest while the booster is still large, and is back at the steady speed by the time it is small. A path may be given its own
 * (PathInput.gather).
 */
export const fallLook = { gather: 0.5 };
/**
 * How fast the booster may turn, as core/tune last read it (--rocket-booster-turn), degrees a second: the fastest moment of its turn onto its belly and of its
 * turn back upright. Each is given the time that takes, as far as the fall has it to give; 0 is no limit, the two turns as they were timed before there was one.
 * A path may be given its own (PathInput.turn).
 */
export const turnLook = { rate: 150 };
/**
 * Not in a hurry on the way to the arms: the least time of that way home, s, as core/tune last read it (--rocket-booster-least; 3: as it was). A short fall is given
 * this long, and what it gains is spent on its belly: the blast, the turn over and the pace it leaves the ship at are the same. The way to a barge's deck has its
 * own longer least. A path may be given its own (PathInput.least).
 */
export const homeLook = { least: 3.8 };
/**
 * What the fall has to give: the turn onto its belly is over by the first of these (s) or the second (a share of the whole), whichever is sooner, and the turn
 * upright may begin `early` s sooner than it did. It always ends when it did: upright before the bells reach the mast's top.
 */
const TURN = { flopBy: [1.3, 0.4], early: 0.45 } as const;
/** The gathering fall: its speed just after the parting, as a share of the steady fall's, and how far from then to the steady pace it is at its fastest. */
const GATHER_FROM = 0.35, GATHER_PEAK = 0.5;
/**
 * The area so far under the curve the speed gathers along, r (1.5 - r^2 / 2): steeply at first, levelling off into its fastest as the air holds it, so there is
 * no jolt where it starts to ease. Ends at 0.625.
 */
const gainSum = (r: number) => r * r * (0.75 - 0.125 * r * r);
/**
 * The shape of a gathering fall whose steady one is up to speed by `a`: slow until `a`, at its fastest at `m`, and the steady fall itself from `e` on (given
 * at or before the steady fall's brake). `peak` is its fastest as a share of the steady speed: what the slow start lost is made up by `e` exactly, so the fall
 * is never ahead of the steady one, and from `e` on it is in the same place at the same moment.
 */
const gatherShape = (a: number, e: number) => {
  const m = a + GATHER_PEAK * (e - a), n = m - a, back = e - m;
  // (the steady fall has covered a / 2 + (e - a) by `e`; this one GATHER_FROM a / 2, then n (GATHER_FROM + 0.625 (peak - GATHER_FROM)), then back (1 + (peak - 1) / 2))
  const peak = (a / 2 + (e - a) - (GATHER_FROM * a) / 2 - 0.375 * GATHER_FROM * n - back / 2) / (0.625 * n + back / 2);
  return { m, e, peak };
};
/**
 * The same fall, 0 to 1, gathering speed (`a` and `b` as `fallen` has them, `g` its gatherShape): GATHER_FROM of the steady speed by `a`, its fastest at `g.m`
 * (as the air takes hold of it, just after it has turned onto its belly), eased back to the steady speed by `g.e`, and the steady fall from there on: its
 * fastest stretch is over while it is still drawn large, and where it is small it is no faster than the steady fall.
 */
const gathered = (s: number, a: number, b: number, g: { m: number; e: number; peak: number }) => {
  if (s >= g.e) return fallen(s, a, b);
  const n = g.m - a, head = (GATHER_FROM * a) / 2, r = (s - g.m) / (g.e - g.m);
  const d = s <= a ? GATHER_FROM * a * s5sum(s / a)
    : s <= g.m ? head + GATHER_FROM * (s - a) + (g.peak - GATHER_FROM) * n * gainSum((s - a) / n)
    : head + n * (GATHER_FROM + 0.625 * (g.peak - GATHER_FROM)) + (s - g.m) + (g.peak - 1) * (g.e - g.m) * (r - s5sum(r));
  return d / ((1 + b - a) / 2);
};
/**
 * A move spread evenly, 0 to 1: its speed comes up over the first `e` of the way, holds, and goes down over the last `e`, with no jolt at either end. Its
 * fastest is 1 / (1 - e) of its mean (a plain ease's is 1.875), so no stretch of it reads as a dash.
 */
export const even = (p: number, e = 0.25) => (p <= 0 ? 0 : p >= 1 ? 1 : (p < e ? e * s5sum(p / e) : p <= 1 - e ? p - e / 2 : 1 - e - e * s5sum((1 - p) / e)) / (1 - e));
/** max(0, v) with its corner rounded over `k`. */
const over = (v: number, k: number) => (v <= -k ? 0 : v >= k ? v : ((v + k) * (v + k)) / (4 * k));

/** How far the outline reaches from the middle, px, at heading `a`: left, right, up, down. */
export function extents(a: number, u: number) {
  const s = Math.sin(a * R), c = Math.cos(a * R);
  let l = 0, r = 0, t = 0, b = 0;
  for (const [cx, cy] of CORNERS) for (const side of [1, -1]) {
    const x = side * cx * c + cy * s, y = side * cx * s - cy * c;
    r = Math.max(r, x); l = Math.max(l, -x); b = Math.max(b, y); t = Math.max(t, -y);
  }
  return { l: l * u, r: r * u, t: t * u, b: b * u };
}

export type ShipPose = { x: number; y: number; vx: number; vy: number; a: number; va?: number; u: number };
/** The booster stacked under this ship: its middle, and the speed of that point (the ship's own, plus what turning adds that far back). */
export function boosterFromShip(ship: ShipPose) {
  const d = PIVOT_GAP * ship.u, s = Math.sin(ship.a * R), c = Math.cos(ship.a * R), w = (ship.va ?? 0) * R;
  return { x: ship.x - s * d, y: ship.y + c * d, vx: ship.vx - c * d * w, vy: ship.vy - s * d * w, a: ship.a, va: ship.va ?? 0, u: ship.u };
}

/**
 * Where the booster hangs when caught, and the mast it must not cross. `artY` turns a height in the pad art's frame into window y
 * (core/geometry.ts artY), `padU` is px per unit on the pad.
 */
export function catchPose(padX: number, artY: (y: number) => number, padU: number) {
  const arms = { x: padX, y: artY(CENTRE_Y + BOOSTER_HELD), u: padU };
  // the mast's paper edge is 7.4 px right of the axis at the pad's size (RocketArt: x 7.4 of its 20 px glyph); it stands MAST_FULL tall
  const mast = { x: padX + 12.56 * padU, top: artY(29.56 - MAST_FULL) };
  return { arms, mast };
}

export type PathInput = {
  /** Separation (boosterFromShip): the middle, its speed, heading and turn rate, and its size. */
  x: number; y: number; vx: number; vy: number; a: number; va?: number; u: number;
  /** The hull's roll (deg), the 3D look's weight and the depth at separation. */
  roll?: number; shade?: number; z?: number;
  /** The catch: the middle's place and size (and depth), and the mast's left face and top (catchPose). */
  arms: { x: number; y: number; u: number; z?: number };
  mast: { x: number; top: number };
  /** The window space it must stay in: the right-hand strip. */
  bounds: { left: number; right: number; top: number; bottom: number };
  /** A near miss: it comes in crooked and wobbles, tipping to this side first, and still makes the arms on time (core/extras). */
  miss?: -1 | 0 | 1;
  /** One extra turn (a click), from and to on the 0-1 clock (flipFrom). The engines are out for it and the landing burn waits for its end. */
  flip?: Flip | null;
  /**
   * `arms` is a barge's deck, not the arms (`mast` then only sets when it turns upright): it takes its time, drifts over to the deck at one even
   * pace through most of the fall (never a dash sideways), comes down leaning a little and tips upright at the end.
   */
  deck?: boolean;
  /** How far its fall gathers speed, 0 (one steady speed) to 1 (slow at first, fastest while it is still large, easing by the burn). Left out: as the tune has it (fallLook). */
  gather?: number;
  /** The fastest it may turn onto its belly and back upright, deg/s (0: no limit). Left out: as the tune has it (turnLook). */
  turn?: number;
  /** The least time of its way to the arms, s (a deck has its own). Left out: as the tune has it (homeLook). */
  least?: number;
};
export type Flip = { from: number; to: number };
/** The extra turn: when it may start and must be over (shares of the whole), and how long it takes, s. */
const FLIP = { after: 0.12, by: 0.64, min: 0.45, max: 1 } as const;

export type BoosterPhase = 'part' | 'flop' | 'fall' | 'burn' | 'settle' | 'caught';
export type BoosterState = {
  x: number; y: number; a: number; u: number; roll: number; z: number; shade: number;
  /** Grid fins' tilt about their own stalks, deg. */
  tilt: number;
  /** The engines: 0 to 1, and how much of the cluster is lit (0 the thin centre flame, 1 all of it). */
  throttle: number; spread: number;
  phase: BoosterPhase;
};

/** A jet at a point of the body (`u` units toward the nose, `s` units across) blowing along the window direction (ex, ey). */
export type Jet = { u: number; s: number; ex: number; ey: number };
export type CueKind = 'stage' | 'flip' | 'flipStop' | 'right' | 'burn' | 'settle' | 'catch' | 'wobble';
export type Cue = { p: number; kind: CueKind; jets: Jet[] };

export function createBoosterPath(i: PathInput) {
  const { arms, mast, bounds } = i;
  /** Height of separation above the catch, px (negative: below it). */
  const H = arms.y - i.y;
  const u0 = i.u, u1 = arms.u, margin = (HALF_LEN + 1) * u0, vh = -i.vy;
  // ---- the blast: the ship's engines on its top stop its climb almost at once and send it down ----
  const roomH = vh > 0 ? Math.max(0, i.y - bounds.top - margin) : Math.max(0, H * 0.5);
  const th = Math.abs(vh) > 1 ? clamp((2 * roomH) / Math.abs(vh), 0.04, BLAST) : BLAST;
  /** The height it falls from. */
  const top = H + (vh * th) / 2;
  /** Seconds at the plain clock: a steady fall at about the ship's own pace, plus the blast and the slow last stretch. A landing that waits hurries the clock. */
  const duration = i.deck ? Math.max(4.6, 2.8 + top / 125) : Math.max(i.least ?? homeLook.least, 1.7 + top / 140);
  const T = duration, fallAt = [0.25 / T, 0.52] as const;

  // ---- sideways: the ship's drift dies away, sooner if the window's edge is near ----
  const ta = 0.7;
  const roomX = Math.max(0, i.vx > 0 ? bounds.right - margin - i.x : i.x - bounds.left - margin);
  const tx = Math.abs(i.vx) > 1 ? clamp((2 * roomX) / Math.abs(i.vx), 0.04, ta) : ta;
  const xNat = i.x + (i.vx * tx) / 2;
  const xa = clamp(xNat, bounds.left + margin, Math.max(bounds.left + margin, bounds.right - margin));

  // ---- when it has to be upright and small: before its bells reach the mast's top ----
  const hm = arms.y - (mast.top - HALF_LEN * u1 - 2);
  let low = 0; // the share of the fall done when it gets there
  while (low < 1 && top * (1 - fallen(low, ...fallAt)) > hm) low += 0.01;
  /** The turn upright with no limit on its rate. The landing burn lights by this one whatever the limit, so the burn and the fall's pace do not move with it. */
  const upPlain = [Math.min(0.5, Math.max(0.3, low - 0.24)) * T, clamp(low, 0.55, 0.74) * T] as const;
  const settle = 0.8 * T;
  /** Over the arms by here: the rest of the way is straight down. */
  const overAt = 0.62 * T;
  /** The way over, 0 to 1: to the arms one ease, to a deck (which is far off to the side) an even drift, so that no half second of it is faster than the rest. */
  const across = (t: number) => (i.deck ? even((t - 0.3) / (overAt - 0.3)) : seg(t, 0.3, overAt));

  // ---- the turns ----
  const va = i.va ?? 0;
  const a0 = wrap(i.a), a1 = a0 + va * 0.125;
  /** The belly flop: nose to the left like the ship's own, on its belly when there is the height for it. */
  const dir = -1;
  const flop = dir * lerp(10, 90, unit((top - hm - 10) / 120));
  const roll0 = i.roll ?? 0, roll1 = 180 * Math.round(roll0 / 180);

  // ---- the pace of the two turns: each takes as long as its fastest moment allows (an eased turn's fastest is 1.875 times its mean), within what the fall can give ----
  const pace = Math.max(0, i.turn ?? turnLook.rate), takes = (deg: number) => (1.875 * Math.abs(deg)) / pace;
  const flopPlain = Math.min(0.9, 0.26 * T);
  const flopAt = [0.04, pace > 0 ? clamp(0.04 + takes(flop - a1), flopPlain, Math.min(TURN.flopBy[0], TURN.flopBy[1] * T)) : flopPlain] as const;
  const upAt = pace > 0 ? ([clamp(upPlain[1] - takes(flop), upPlain[0] - TURN.early, upPlain[0]), upPlain[1]] as const) : upPlain;
  // the extra turn, where there is one; its end pose is the start's, so once over it is left out
  const turn = i.flip ? ([i.flip.from * T, i.flip.to * T] as const) : null;
  const spin = (t: number) => (turn && t < turn[1] ? dir * 360 * seg(t, ...turn) : 0);
  /** When the landing burn lights with no extra turn in the way, s. */
  const burnPlain = lerp(...upPlain, 0.35);
  const burnAt = Math.max(burnPlain, turn?.[1] ?? 0), settleAt = settle;
  // ---- the fall's pace: one steady speed, or gathering and easing back to it. The times above (upright, the burn, the catch) are the steady fall's either way. ----
  const gather = unit(i.gather ?? fallLook.gather);
  // A gathering fall is back at the steady pace as the burn of a plain flight lights, or as the steady brake starts if that is sooner (a click's extra turn holds
  // the burn back, not this: the path under a click must not change). Until then it is never lower than the steady fall at the same moment, so it is upright as
  // far above the mast as before, or further, and from then on it is the steady fall.
  const shape = gather > 0 ? gatherShape(fallAt[0], Math.min(burnPlain / T, fallAt[1])) : null;
  const fell = (q: number) => (shape ? lerp(fallen(q, ...fallAt), gathered(q, ...fallAt, shape), gather) : fallen(q, ...fallAt));

  // the near miss: a crooked, wobbling approach that is gone, speed and all, by the catch
  const miss = i.miss ?? 0;
  const crooked = (t: number) => (miss ? seg(t, 0.6 * T, 0.74 * T) * (1 - seg(t, 0.85 * T, 0.99 * T)) : 0);
  const wobble = (t: number) => miss * crooked(t) * (9 + 9 * Math.sin((t / T - 0.6) * 2 * Math.PI * 5.5));

  /**
   * It rides the air on its belly, as the ship does: the nose comes up and dips as it rocks, and (on its way to the arms) it slides the way it leans, out to
   * the left and back. `air` is how much of that there is, from the end of the flop until it turns upright.
   */
  const deep = unit((top - hm - 10) / 120), beat = (2 * Math.PI) / Math.max(1.15, (upAt[0] - flopAt[1]) / 1.6);
  // (With a limit on the turns the rocking gives way to them: it comes on from the middle of the turn onto its belly and is gone by the middle of the turn upright,
  // so at the fastest moment of each there is nothing on top of it.)
  const rideOn = pace > 0 ? (flopAt[0] + flopAt[1]) / 2 : flopAt[1] * 0.45, rideOff = pace > 0 ? (upAt[0] + upAt[1]) / 2 : upAt[1];
  const riding = (t: number) => deep * seg(t, rideOn, flopAt[1] * 1.15) * (1 - seg(t, upAt[0] - 0.1, rideOff));
  const rock = (t: number) => riding(t) * (9 + 11 * Math.sin(beat * (t - flopAt[1])) + 2.5 * Math.sin(2.7 * beat * t));
  // (on its way to a deck it is drifting that way all the while: a slide out and back on top of the drift made one half second of it a dash and the next a pause)
  // (In units of its size there and then, so that it is a small move by the time the booster is small: at its first size all the way, its way back as it
  // turned upright was a dash of its own.)
  const slide = (t: number) => (i.deck ? 0 : -riding(t) * (8 - 7 * Math.cos(beat * (t - flopAt[1]))));

  /** Toward the arms as it comes to rest; over a deck, a lean held on the way down and righted at the end. */
  const tip = (t: number) => (i.deck ? -LEAN * seg(t, ...upAt) * (1 - seg(t, 0.84 * T, 0.98 * T)) : TIP * seg(t, settleAt, 0.9 * T) * (1 - seg(t, 0.91 * T, T)));
  const angleAt = (t: number) =>
    a0 + va * 0.25 * coast(unit(t / 0.25)) + (flop - a1) * seg(t, ...flopAt) - flop * seg(t, ...upAt) + tip(t) + rock(t) + wobble(t);

  const at = (p: number): BoosterState => {
    const q = unit(p), t = q * T;
    let x = i.x + i.vx * tx * coast(unit(t / tx)) + (xa - xNat) * s5(unit(t / ta)) + (arms.x - xa) * across(t);
    const h = H + vh * th * coast(unit(t / th)) - top * fell(q);
    let y = arms.y - h;
    const body = angleAt(t);
    const a = body + spin(t);
    // Its size goes by its height, as the ship's does: it is as big as the ship was there, never bigger beside it.
    const size = H > 60 ? smooth(unit(1 - h / H)) : seg(t, 0.15 * T, settle);
    const u = lerp(u0, u1, size);
    x += slide(t) * u - 9 * u1 * crooked(t);

    // The fences: the window's strip and the mast. Nothing in a plain flight touches them; a separation at an edge is eased inside.
    const e = extents(a, u), on = seg(t, 0, 0.3);
    const low = smooth(unit((y + e.b - (mast.top - 10)) / 10));
    x += over(bounds.left + e.l - x, 2) * on;
    x -= over(x + e.r - bounds.right, 2) * on;
    x -= over(x + e.r - (mast.x - 0.5), 0.5) * low * on;
    y += over(bounds.top + e.t - y, 2) * on;
    y -= over(y + e.b - bounds.bottom, 0.5) * on;

    // ---- the engines: the centre ones die at parting, then the landing burn, each eased in and out ----
    const part = 0.18 * (1 - seg(t, 0, 0.35));
    const burnIn = seg(t, burnAt, burnAt + 0.1 * T), burnOut = seg(t, T - 0.14 * T, T);
    const burn = burnIn * (1 - burnOut);
    // the engines are out while it turns over for a click
    const cut = turn ? seg(t, turn[0], turn[0] + 0.05 * T) * (1 - seg(t, turn[1] - 0.05 * T, turn[1])) : 0;
    const throttle = unit(part + burn * (0.95 - 0.35 * seg(t, 0.72 * T, 0.86 * T))) * (1 - cut);
    const spread = unit(burn * lerp(0.8, 0.15, seg(t, 0.7 * T, 0.8 * T)));

    // the fins lean against whatever turn is under way, and hold a little against the lean of the fall
    const d = 0.008, rate = (angleAt(Math.min(T, t + d)) - angleAt(Math.max(0, t - d))) / (2 * d);
    const air = seg(t, 0.04 * T, 0.18 * T) * (1 - seg(t, settle, T));
    const tilt = 28 * Math.tanh((-rate * 0.16 + body * -0.25 * (1 - seg(t, ...upAt))) / 28) * air;

    const phase: BoosterPhase = q >= 1 ? 'caught' : t >= settleAt ? 'settle' : t >= burnAt ? 'burn' : t >= flopAt[1] ? 'fall' : t >= flopAt[0] ? 'flop' : 'part';
    return {
      x, y, a, u,
      roll: lerp(roll0, roll1, seg(t, 0, settle)),
      z: lerp(i.z ?? 0, arms.z ?? i.z ?? 0, size),
      shade: (i.shade ?? 1) * (1 - seg(t, 0.55 * T, T)),
      tilt, throttle, spread, phase,
    };
  };

  /** Where a jet on the body points: `across` +1 is toward the body's right, `along` +1 toward its nose. */
  const way = (t: number, across: number, along: number) => {
    const a = (angleAt(t) + spin(t)) * R;
    return { ex: across * Math.cos(a) + along * Math.sin(a), ey: across * Math.sin(a) - along * Math.cos(a) };
  };
  /** A thruster pair turning it: the nose pushed toward `to` (+1 clockwise), so its jet blows the other way, and the tail's the opposite. */
  const couple = (t: number, to: number): Jet[] => [
    { u: 20.5, s: -6 * to, ...way(t, -to, 0) },
    { u: -17.5, s: 6 * to, ...way(t, to, 0) },
  ];
  const cue = (t: number, kind: CueKind, jets: Jet[]): Cue => ({ p: unit(t / T), kind, jets });
  let cues: Cue[] = [
    cue(0, 'stage', [{ u: 20.5, s: -6, ...way(0, -1, 0) }, { u: 20.5, s: 6, ...way(0, 1, 0) }]),
    cue(flopAt[1], 'flipStop', couple(flopAt[1], -dir)),
    cue(upAt[0], 'right', couple(upAt[0], -dir)),
    cue(burnAt, 'burn', [{ u: -HALF_LEN, s: -5, ...way(burnAt, -0.5, -0.87) }, { u: -HALF_LEN, s: 5, ...way(burnAt, 0.5, -0.87) }]),
    // the tip toward the arms, or upright over the deck
    cue(i.deck ? 0.84 * T : settleAt, 'settle', couple(i.deck ? 0.84 * T : settleAt, 1)),
    ...(i.deck ? [] : [cue(T, 'catch', [{ u: 12.5, s: -8, ex: -1, ey: 0 }])]),
  ];
  // one more push from the left to get it over to the arms
  if (miss) cues.push(cue(0.83 * T, 'wobble', [{ u: 18.5, s: -6, ...way(0.83 * T, -1, 0) }, { u: -16.5, s: -7, ...way(0.83 * T, -1, 0) }]));
  if (turn) {
    cues.push(cue(turn[0], 'flip', couple(turn[0], dir)), cue(turn[1], 'flipStop', couple(turn[1], -dir)));
  }
  cues.sort((m, n) => m.p - n.p);
  /** The cues crossed going from p0 to p1: (p0, p1], so a slow or hurried frame never skips or repeats one. Start with p0 = -1. */
  const cuesBetween = (p0: number, p1: number) => cues.filter((c) => c.p > p0 && c.p <= p1);

  /** The extra turn a click at clock `p` may have: null when there is no time left to finish it, or no height. */
  const flipFrom = (p: number): Flip | null => {
    const t0 = Math.max(unit(p) * T + 0.03, FLIP.after * T), t1 = Math.min(t0 + FLIP.max, FLIP.by * T);
    if (t1 - t0 < FLIP.min || at(t1 / T).y > arms.y - 2 * REACH * u1) return null;
    return { from: t0 / T, to: t1 / T };
  };

  /**
   * How fast the body is turning `ahead` seconds after clock `p`, degrees a second clockwise, without a click's extra turn: what the grid
   * fins steer by, a moment before the body follows (assets/fins).
   */
  const turnRate = (p: number, ahead = 0) => {
    const t = clamp(unit(p) * T + ahead, 0, T), l = Math.max(0, t - 0.008), h = Math.min(T, t + 0.008);
    return h > l ? (angleAt(h) - angleAt(l)) / (h - l) : 0;
  };

  return { duration, at, cues, cuesBetween, flipFrom, turnRate, /** When the landing burn lights, seconds in. */ burnAt };
}
export type BoosterPath = ReturnType<typeof createBoosterPath>;

/** A cue's jets as puffs in window px (flame3d's Puff3), for the booster where `s` has it. */
export function cuePuffs(cue: Cue, s: Pick<BoosterState, 'x' | 'y' | 'a' | 'u'>, random: () => number = Math.random) {
  const sin = Math.sin(s.a * R), cos = Math.cos(s.a * R);
  const small = cue.kind === 'burn';
  return cue.jets.flatMap((j) => Array.from({ length: small ? 3 : 2 }, () => {
    const speed = (small ? 45 : 90) + random() * 60;
    return {
      x: s.x + (j.s * cos + j.u * sin) * s.u, y: s.y + (j.s * sin - j.u * cos) * s.u,
      vx: j.ex * speed + (random() - 0.5) * 30, vy: j.ey * speed + (random() - 0.5) * 30,
      life: (small ? 0.42 : 0.28) + random() * 0.1, s0: 0.45 * s.u, s1: (small ? 1.5 : 1.1) * s.u, a: 0.8,
    };
  }));
}

/** The fastest a gap carried over a change of plan is closed, px/s, and the share of what is left of the way that it is closed over. */
const CARRY_SPEED = 140, CARRY_OVER = 0.8;
/** How far back along the clock the second pose of each pair given to `carryOver` is. */
export const CARRY_STEP = 0.002;
type Posed = { x: number; y: number; a: number; u: number; z: number };
/** What is left of the old plan: the gap at clock `p0` and how fast it was changing (per unit of the clock), gone by `p1`, and `cap` (see carryCap). */
export type Carry = { p0: number; p1: number; x: number; y: number; a: number; u: number; z: number; vx: number; vy: number; va: number; cap: number };
/**
 * A change of plan part way: the window changed size, so the deck or the arms are somewhere else and the rest of the way is a new path.
 * The booster does not jump onto it. The gap between where it is and where the new path has it at the same clock `p` is carried over, with
 * the rate it was changing at, and eased away over most of what is left: it goes on from its own place, attitude, size and speed, and ends
 * on the new path. `was` and `now` are the booster as shown and the new path at `p`, `wasBack` and `nowBack` the same CARRY_STEP earlier;
 * `slow` is the new path's duration over the old one's (the clock runs that much slower on it).
 */
export function carryOver(p: number, was: Posed, wasBack: Posed, now: Posed, nowBack: Posed, slow = 1): Carry {
  const p0 = unit(p), p1 = lerp(p0, 1, CARRY_OVER), x = was.x - now.x, y = was.y - now.y, far = Math.hypot(x, y);
  const rate = (w1: number, w0: number, n1: number, n0: number) => ((w1 - w0) * slow - (n1 - n0)) / CARRY_STEP;
  return {
    p0, p1, x, y, a: was.a - now.a, u: was.u - now.u, z: was.z - now.z,
    vx: rate(was.x, wasBack.x, now.x, nowBack.x), vy: rate(was.y, wasBack.y, now.y, nowBack.y), va: rate(was.a, wasBack.a, now.a, nowBack.a),
    // (a quintic ease is at most 1.875 times its mean speed)
    cap: far > 0.5 ? (CARRY_SPEED * (p1 - p0)) / (1.875 * far) : Number.POSITIVE_INFINITY,
  };
}
/** The path's pose `b` at clock `p` with what is left of the carry laid over it. It changes `b` itself (a path's `at` makes a new one each time). */
export function carried<T extends Posed>(b: T, c: Carry | null, p: number): T {
  if (!c || p >= c.p1) return b;
  const d = Math.max(0, p - c.p0), k = 1 - s5(unit(d / Math.max(1e-9, c.p1 - c.p0)));
  b.x += (c.x + c.vx * d) * k; b.y += (c.y + c.vy * d) * k; b.a += (c.a + c.va * d) * k; b.u += c.u * k; b.z += c.z * k;
  return b;
}
/** The fastest the clock may run (as `step`'s `cap`) while a carry is eased away on a path of `duration` s: the gap closes at a natural speed, however late the plan changed. */
export const carryCap = (c: Carry | null, p: number, duration: number) => (c && p < c.p1 ? c.cap * duration : Number.POSITIVE_INFINITY);

/**
 * The booster's clock. It always starts at the plain rate, so that it leaves the ship at the ship's own speed, and eases to whatever rate
 * the pad asks for (2.5 to hurry).
 */
export function createBoosterClock() {
  let p = 0, rate = 1, seen = -1;
  return {
    get p() { return p; },
    get rate() { return rate; },
    /** `dt` seconds on: returns the stretch of the path covered, (p0, p1]. It never runs faster than `cap` (carryCap), whatever its rate. */
    step(dt: number, target: number, duration: number, cap = Number.POSITIVE_INFINITY) {
      const p0 = seen;
      rate += (target - rate) * (1 - Math.exp(-dt / 0.14));
      p = Math.min(1, p + (dt * Math.min(rate, cap)) / duration);
      seen = p;
      return { p0, p1: p };
    },
  };
}

/**
 * Hot staging, seconds from separation (negative: still stacked): the booster throttles down to its thin centre flame, the ship lights
 * against its top with a short flash out of the vents, and they part. Before STAGING.throttle[0] the booster is at full cluster.
 */
export const STAGING = { throttle: [-0.3, -0.08], ship: [-0.12, 0.04], flash: [-0.1, -0.02, 0.18], vent: [-0.22, -0.19, -0.16, -0.13] } as const;
export function staging(t: number) {
  const down = seg(t, ...STAGING.throttle);
  return {
    throttle: lerp(1, 0.18, down), spread: 1 - down,
    /** How far the ship's flame is lit, 0 to 1. */
    ship: seg(t, ...STAGING.ship),
    flash: seg(t, STAGING.flash[0], STAGING.flash[1]) * (1 - seg(t, STAGING.flash[1], STAGING.flash[2])),
  };
}

/**
 * The staging ring's vents (BoosterBody's, at the booster's top): units down the ship's axis from its pivot and out from it, the gas's own
 * speed, px/s, and how long a puff of it lasts, s.
 */
const VENT = { down: STACK - 14 - SHIP_PIVOT_Y, out: 6, speed: 150, life: 0.24 } as const;
/**
 * One shot of the two jets out of the ring's sides just before the parting (at each of STAGING.vent), for the ship there: a pale puff a side,
 * window px, blown square off the hull and carried along with the ship, so that the climbing stack does not leave them down its own side.
 */
export function ventPuffs(ship: { x: number; y: number; vx: number; vy: number; a: number; u: number }) {
  const s = Math.sin(ship.a * R), c = Math.cos(ship.a * R), x = ship.x - s * VENT.down * ship.u, y = ship.y + c * VENT.down * ship.u;
  return [-1, 1].map((side) => ({
    x: x + side * c * VENT.out * ship.u, y: y + side * s * VENT.out * ship.u,
    vx: ship.vx + side * c * VENT.speed, vy: ship.vy + side * s * VENT.speed,
    life: VENT.life, s0: 0.4 * ship.u, s1: 1.05 * ship.u, a: 0.95,
  }));
}
