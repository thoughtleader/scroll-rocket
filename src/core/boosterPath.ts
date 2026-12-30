/**
 * The booster's way home, scripted (not physics): one pure function of a 0 to 1 clock. It parts from the ship at the ship's own speed,
 * drifts, turns, gives a short boostback puff that puts it over the pad, falls tail first with a slight lean that rights itself, brakes with
 * its landing burn, comes straight down into the arms, tips a little toward them and hangs upright at no speed. Hurrying it is a faster clock (createBoosterClock), never another curve. No DOM, no timers.
 *
 * Lengths are window px (y down) and degrees (clockwise, 0 = nose up). The booster's reference point is its middle: half of its 36 units.
 * A unit is one of the rocket art's (core/scene.ts); `u` is px per unit on screen.
 */
import { clamp, lerp, smooth, wrap } from './math';
import { BOOSTER_HELD, MAST_FULL, STACK } from './scene';

/** The booster's middle and its half length, in the art's units (BoosterBody: y -7.8 to 28.2). */
export const CENTRE_Y = 10.2, HALF_LEN = 18;
/** The ship's pivot in the same art (the flier turns about (12, 14.6)). */
const SHIP_PIVOT_Y = 14.6;
/** Units from the ship's pivot back along its axis to the middle of the booster under it. */
export const PIVOT_GAP = CENTRE_Y + STACK - SHIP_PIVOT_Y;
/** The outline's corners, (across, toward the nose) from the middle: ring, grid fins, flare, bells. One side; the other mirrors it. */
const CORNERS: readonly (readonly [number, number])[] = [[6, 18], [10.8, 12], [10.8, 7.2], [7.1, -15.6], [6.4, -18]];
/** The farthest corner from the middle. */
export const REACH = 20.3;

/** How far it tips toward the arms (the mast is on the right) as it comes to rest, deg. */
const TIP = 5;

const R = Math.PI / 180;
const unit = (p: number) => clamp(p, 0, 1);
/** Quintic ease: no speed and no jolt at either end. */
const s5 = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);
const seg = (t: number, a: number, b: number) => s5(unit((t - a) / Math.max(1e-6, b - a)));
/** Distance covered (as a share of speed x time) by something whose speed eases to nothing: ends at 0.5. */
const coast = (s: number) => s - s * s * s + (s * s * s * s) / 2;
/** The fall: gathers way for the first 40%, brakes for the rest, and arrives with no speed and no jolt. */
const fallen = (s: number) => s * s * s * (20 + s * (-45 + s * (36 - 10 * s)));
const fallenInv = (v: number) => { let a = 0, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (fallen(m) < v) a = m; else b = m; } return (a + b) / 2; };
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
};
export type Flip = { from: number; to: number };
/** The extra turn: when it may start and must be over (shares of the whole), and how long it takes, s. */
const FLIP = { after: 0.12, by: 0.7, min: 0.45, max: 1 } as const;

export type BoosterPhase = 'part' | 'flip' | 'boostback' | 'fall' | 'burn' | 'settle' | 'caught';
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
export type CueKind = 'stage' | 'flip' | 'flipStop' | 'boostback' | 'right' | 'level' | 'burn' | 'settle' | 'catch' | 'wobble';
export type Cue = { p: number; kind: CueKind; jets: Jet[] };

export function createBoosterPath(i: PathInput) {
  const { arms, mast, bounds } = i;
  /** Height of separation above the catch, px (negative: below it). */
  const H = arms.y - i.y;
  const k = unit((H - 40) / 420);
  const u0 = i.u, u1 = arms.u, margin = 19 * u0, vh = -i.vy;
  /** The longest the ship's speed is let run on, s; the window's room above may end it sooner. */
  const COAST = 1.9, roomH = vh > 0 ? Math.max(0, i.y - bounds.top - margin) : Math.max(0, H * 0.5);
  /**
   * Seconds at the plain clock, by the height it falls from (it parts low and coasts up a good way): 7.5 from high up, less from low down.
   * That keeps the fall near the ship's own pace. Nothing waits for it, so it takes its time; a landing that does hurries the clock.
   */
  const duration = lerp(4.5, 7.5, unit((H + clamp((vh * COAST) / 2, 0, roomH) - 40) / 420));
  const T = duration, ta = Math.min(0.38 * T, COAST + 0.2), D = T - ta;
  /** The ship's speed is spent within this long, s; then it starts down, still turning. */
  const tc = Math.min(ta, COAST);

  // ---- the drift: the ship's speed dies away, sooner if the window's edge is near ----
  const th = Math.abs(vh) > 1 ? clamp((2 * roomH) / Math.abs(vh), 0.04, tc) : tc;
  const rise = (vh * th) / 2;
  const roomX = Math.max(0, i.vx > 0 ? bounds.right - margin - i.x : i.x - bounds.left - margin);
  const tx = Math.abs(i.vx) > 1 ? clamp((2 * roomX) / Math.abs(i.vx), 0.04, tc) : tc;
  const xNat = i.x + (i.vx * tx) / 2;
  const xa = clamp(xNat, bounds.left + margin, Math.max(bounds.left + margin, bounds.right - margin));
  /** The height the fall starts from: where the coast ends, a little below it so the two visibly part. */
  const top = H + rise;
  const ha = Math.max(Math.min(top, 6 * u1), top - Math.min(10 * u0, Math.max(0, top * 0.12)));

  // ---- when it has to be upright, small and over to the left: before its bells reach the mast's top ----
  const hm = arms.y - (mast.top - HALF_LEN * u1 - 2);
  const tm = ta + (ha > hm ? Math.min(0.72, fallenInv(1 - hm / ha)) : 0) * D;
  const settle = clamp(tm, 0.74 * T, 0.83 * T);
  /** Over the arms by here: the rest of the way is straight down. */
  const overAt = 0.62 * T;

  // ---- the turns ----
  const va = i.va ?? 0;
  const a0 = wrap(i.a), a1 = a0 + va * 0.125;
  /** +1: the pad is to the right, so the nose turns right and the engines, now on the left, push toward it. */
  const dir = arms.x - xa >= -2 ? 1 : -1;
  const flip = dir * lerp(28, 86, unit((H - 30) / 260));
  const lean = -dir * lerp(6, 13, k);
  const roll0 = i.roll ?? 0, roll1 = 180 * Math.round(roll0 / 180);

  const flipAt = [0.07 * T, 0.36 * T] as const, rightAt = [0.44 * T, 0.68 * T] as const, levelAt = [0.66 * T, settle] as const;
  const boostAt = [0.29 * T, 0.5 * T] as const;
  // the extra turn, where there is one; its end pose is the start's, so once over it is left out
  const turn = i.flip ? ([i.flip.from * T, i.flip.to * T] as const) : null;
  const spin = (t: number) => (turn && t < turn[1] ? dir * 360 * seg(t, ...turn) : 0);
  const burnAt = Math.max(ta + 0.3 * D, boostAt[1] + 0.03 * T, turn?.[1] ?? 0), settleAt = settle;

  // the near miss: a crooked, wobbling approach that is gone, speed and all, by the catch
  const miss = i.miss ?? 0;
  const crooked = (t: number) => (miss ? seg(t, 0.6 * T, 0.74 * T) * (1 - seg(t, 0.85 * T, 0.99 * T)) : 0);
  const wobble = (t: number) => miss * crooked(t) * (9 + 9 * Math.sin((t / T - 0.6) * 2 * Math.PI * 5.5));

  const angleAt = (t: number) =>
    a0 + va * 0.25 * coast(unit(t / 0.25)) + (flip - a1) * seg(t, ...flipAt) + (lean - flip) * seg(t, ...rightAt) - lean * seg(t, ...levelAt) + TIP * seg(t, settleAt, 0.9 * T) * (1 - seg(t, 0.91 * T, T)) + wobble(t);

  const at = (p: number): BoosterState => {
    const q = unit(p), t = q * T;
    let x = i.x + i.vx * tx * coast(unit(t / tx)) + (xa - xNat) * s5(unit(t / ta)) + (arms.x - xa) * seg(t, 0.6 * ta, overAt);
    const s = unit((t - ta) / D);
    const h = H + vh * th * coast(unit(t / th)) + (ha - top) * s5(unit(t / ta)) - ha * fallen(s);
    let y = arms.y - h;
    const body = angleAt(t);
    const a = body + spin(t);
    x -= 9 * u1 * crooked(t);
    const size = seg(t, 0.15 * T, settle);
    const u = lerp(u0, u1, size);

    // The fences: the window's strip and the mast. Nothing in a plain flight touches them; a separation at an edge is eased inside.
    const e = extents(a, u), on = seg(t, 0, 0.3);
    const low = smooth(unit((y + e.b - (mast.top - 10)) / 10));
    x += over(bounds.left + e.l - x, 2) * on;
    x -= over(x + e.r - bounds.right, 2) * on;
    x -= over(x + e.r - (mast.x - 0.5), 0.5) * low * on;
    y += over(bounds.top + e.t - y, 2) * on;
    y -= over(y + e.b - bounds.bottom, 0.5) * on;

    // ---- the engines: the centre ones at parting, a short boostback, then the landing burn, each eased in and out ----
    const part = 0.18 * (1 - seg(t, 0.05 * T, 0.2 * T));
    const boost = seg(t, boostAt[0], boostAt[0] + 0.08 * T) * (1 - seg(t, boostAt[1] - 0.09 * T, boostAt[1]));
    const burnIn = seg(t, burnAt, burnAt + 0.16 * D), burnOut = seg(t, T - 0.14 * T, T);
    const burn = burnIn * (1 - burnOut);
    // the engines are out while it turns over for a click
    const cut = turn ? seg(t, turn[0], turn[0] + 0.05 * T) * (1 - seg(t, turn[1] - 0.05 * T, turn[1])) : 0;
    const throttle = unit(part + 0.6 * boost + burn * (0.95 - 0.35 * seg(t, ta + 0.55 * D, T - 0.14 * T))) * (1 - cut);
    const spread = unit(0.45 * boost + burn * lerp(0.8, 0.15, seg(t, ta + 0.5 * D, T - 0.2 * T)));

    // the fins lean against whatever turn is under way, and hold a little against the lean of the fall
    const d = 0.008, rate = (angleAt(Math.min(T, t + d)) - angleAt(Math.max(0, t - d))) / (2 * d);
    const air = seg(t, 0.04 * T, 0.18 * T) * (1 - seg(t, settle, T));
    const tilt = 28 * Math.tanh((-rate * 0.16 + (body - 0) * -0.25 * seg(t, rightAt[0], rightAt[1])) / 28) * air;

    const phase: BoosterPhase = q >= 1 ? 'caught' : t >= settleAt ? 'settle' : t >= burnAt ? 'burn' : t >= boostAt[1] ? 'fall' : t >= boostAt[0] ? 'boostback' : t >= flipAt[0] ? 'flip' : 'part';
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
    { u: 16, s: -6 * to, ...way(t, -to, 0) },
    { u: -13, s: 6 * to, ...way(t, to, 0) },
  ];
  const cue = (t: number, kind: CueKind, jets: Jet[]): Cue => ({ p: unit(t / T), kind, jets });
  let cues: Cue[] = [
    cue(0, 'stage', [{ u: 16, s: -6, ...way(0, -1, 0) }, { u: 16, s: 6, ...way(0, 1, 0) }]),
    cue(flipAt[0], 'flip', couple(flipAt[0], Math.sign(flip - a1) || 1)),
    cue(flipAt[1], 'flipStop', couple(flipAt[1], -(Math.sign(flip - a1) || 1))),
    cue(boostAt[0], 'boostback', [{ u: -HALF_LEN, s: 0, ...way(boostAt[0], 0, -1) }]),
    cue(rightAt[0], 'right', couple(rightAt[0], Math.sign(lean - flip) || -1)),
    cue(levelAt[0], 'level', couple(levelAt[0], -(Math.sign(lean) || 1))),
    cue(burnAt, 'burn', [{ u: -HALF_LEN, s: -5, ...way(burnAt, -0.5, -0.87) }, { u: -HALF_LEN, s: 5, ...way(burnAt, 0.5, -0.87) }]),
    // the tip toward the arms
    cue(settleAt, 'settle', couple(settleAt, 1)),
    cue(T, 'catch', [{ u: 8, s: -8, ex: -1, ey: 0 }]),
  ];
  // one more push from the left to get it over to the arms
  if (miss) cues.push(cue(0.83 * T, 'wobble', [{ u: 14, s: -6, ...way(0.83 * T, -1, 0) }, { u: -12, s: -7, ...way(0.83 * T, -1, 0) }]));
  if (turn) {
    cues = cues.filter((c) => c.kind !== 'boostback' || boostAt[0] < turn[0] || boostAt[0] > turn[1]);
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

  return { duration, at, cues, cuesBetween, flipFrom };
}
export type BoosterPath = ReturnType<typeof createBoosterPath>;

/** A cue's jets as puffs in window px (flame3d's Puff3), for the booster where `s` has it. */
export function cuePuffs(cue: Cue, s: Pick<BoosterState, 'x' | 'y' | 'a' | 'u'>, random: () => number = Math.random) {
  const sin = Math.sin(s.a * R), cos = Math.cos(s.a * R);
  const small = cue.kind === 'burn' || cue.kind === 'boostback';
  return cue.jets.flatMap((j) => Array.from({ length: small ? 3 : 2 }, () => {
    const speed = (small ? 45 : 90) + random() * 60;
    return {
      x: s.x + (j.s * cos + j.u * sin) * s.u, y: s.y + (j.s * sin - j.u * cos) * s.u,
      vx: j.ex * speed + (random() - 0.5) * 30, vy: j.ey * speed + (random() - 0.5) * 30,
      life: (small ? 0.42 : 0.28) + random() * 0.1, s0: 0.45 * s.u, s1: (small ? 1.5 : 1.1) * s.u, a: 0.8,
    };
  }));
}

/**
 * The booster's clock. It always starts at the plain rate, so that it leaves the ship at the ship's own speed, and eases to whatever rate
 * the pad asks for (2.5 to hurry).
 */
export function createBoosterClock() {
  let p = 0, rate = 1, seen = -1;
  return {
    get p() { return p; },
    get rate() { return rate; },
    /** `dt` seconds on: returns the stretch of the path covered, (p0, p1]. */
    step(dt: number, target: number, duration: number) {
      const p0 = seen;
      rate += (target - rate) * (1 - Math.exp(-dt / 0.14));
      p = Math.min(1, p + (dt * rate) / duration);
      seen = p;
      return { p0, p1: p };
    },
  };
}

/**
 * Hot staging, seconds from separation (negative: still stacked): the booster throttles down to its thin centre flame, the ship lights
 * against its top with a short flash out of the vents, and they part. Before STAGING.throttle[0] the booster is at full cluster.
 */
export const STAGING = { throttle: [-0.3, -0.08], ship: [-0.12, 0.04], flash: [-0.1, -0.02, 0.18] } as const;
export function staging(t: number) {
  const down = seg(t, ...STAGING.throttle);
  return {
    throttle: lerp(1, 0.18, down), spread: 1 - down,
    /** How far the ship's flame is lit, 0 to 1. */
    ship: seg(t, ...STAGING.ship),
    flash: seg(t, STAGING.flash[0], STAGING.flash[1]) * (1 - seg(t, STAGING.flash[1], STAGING.flash[2])),
  };
}
