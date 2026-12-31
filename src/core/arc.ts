/**
 * The way up, seen as half a circle from the side: the pad at 0, the planet at 1. The rocket swings toward you over the first half and away
 * over the second, so it grows, is biggest about the middle, and shrinks to its size at the planet. The planet is out of sight at first; it
 * comes in over the top right corner past the middle, a dot far off, and grows as the rocket nears it. Pure: the flight says how far along it is, the rest is read here.
 */
import { clamp, lerp, smooth } from './math';

/** Where along the arc the booster parts, and where the planet starts to show. */
export const PART_AT = 0.42, PLANET_FROM = 0.44;

/** How far along while the stack climbs: `up` px of the `stageUp` it parts at. */
export const arcClimb = (up: number, stageUp: number) => PART_AT * clamp(up / Math.max(1, stageUp), 0, 1);
/** How far along after parting: `q` 0 to 1 is the share of the time to the planet gone by. It carries on at about the climb's pace and settles. */
export const arcCruise = (q: number) => 1 - (1 - PART_AT) * (1 - clamp(q, 0, 1)) ** 1.3;

/** Px of climb after which the stack is past the tower and starts to lean over. */
const CLEAR = 45;
/** The lean of the climb toward the middle of the window, `up` px up: how far across it has gone (px) and its slope, straight up until it is clear and `lean` deg by the parting. */
export function arcLean(up: number, stageUp: number, lean: number) {
  const run = Math.max(1, stageUp - CLEAR), p = Math.max(0, up - CLEAR) / run, m = Math.tan((lean * Math.PI) / 180);
  return { across: 0.5 * m * run * p * p, slope: m * p };
}

/**
 * The roll of a launch, deg/s at most at `s`: one turn, begun as it lifts clear and spread over the whole way. It goes on through the parting, where it is a
 * quarter round, half black and half steel; a little quicker after that, so that it is not long with its steel back to us and has its window toward us again at the planet.
 */
export const rollRate = (s: number) => (s < PART_AT ? 41 : 74);
/** The roll it is asked for at `s`, deg. */
export const arcRoll = (s: number) => (s > 0.03 ? 360 : 0);
/** One frame of rolling toward `want` (deg), never faster than `max` deg/s and easing in and out: the new angle and rate. */
export function rollStep(phi: number, v: number, want: number, max: number, dt: number): [number, number] {
  const to = clamp((want - phi) * 1.4, -max, max), rate = v + clamp(to - v, -max * 1.6 * dt, max * 1.6 * dt);
  return [phi + rate * dt, rate];
}

/** The rocket's size at `s`, between its size on the pad and at the planet, with `swell` more of itself at the middle. */
export const arcSize = (s: number, pad: number, far: number, swell: number) => lerp(pad, far, smooth(clamp(s, 0, 1))) + swell * Math.sin(Math.PI * clamp(s, 0, 1)) ** 1.6;

/** The planet at `s`: how much of its way it has come, 0 out of sight, 1 where it stays. */
export const arcPlanet = (s: number) => clamp((s - PLANET_FROM) / (1 - PLANET_FROM), 0, 1);
/** How big it looks that far along (1 = where it stays): a dot for a good while, then ever bigger, eased in at the end. */
export const planetSize = (k: number) => lerp(0.08, 1, smooth(k) ** 1.25);
/**
 * Where it is then, px from its place `y`: it starts out of sight over the window's top right corner and comes down and in, never the other
 * way. It moves first and grows later, so that it is still small as it comes into view. Its place low in the window (`low`), it has farther to come and takes it evenly.
 */
export function planetWay(k: number, y: number, low: number) {
  const to = 1 - lerp(1 - (1 - k) ** 2, smooth(k), low);
  return { x: 24 * (1 - k) ** 4, y: -(y + 30) * to };
}

/** The share of its leaving (evenly in time) for which it holds its place while what goes round it is gathered in, and how much of the leaving that gathering takes. */
export const LEAVE_HOLD = 0.25, LEAVE_GATHER = 0.42;
/**
 * Leaving, `k` from 1 (where it stays) to 0 (gone), evenly in time. Not its way in run backward, which shrinks it to a dot where it stands: it holds
 * a moment and swells a touch while its moons and satellites are gathered in, then goes off up and to the right the way it came, ever faster, smaller as
 * it goes, and is out over the top of the window while it is still a third of its size. px from its place `y`; `r` is its radius there.
 */
export function planetLeave(k: number, y: number, r: number) {
  const u = 1 - clamp(k, 0, 1), wind = Math.sin(Math.PI * clamp(u / LEAVE_HOLD, 0, 1)), p = clamp((u - LEAVE_HOLD) / (1 - LEAVE_HOLD), 0, 1), go = p ** 2.2;
  return { x: 26 * go - 1.5 * wind, y: -(y + 34 + 0.4 * r) * go + 3 * wind, size: (1 + 0.03 * wind) * lerp(1, 0.3, smooth(p)) };
}

/** How high over the catch the top of an arc is when the planet's place is lower than that, px. */
const top = (vh: number, catchY: number) => Math.min(0.5 * vh, catchY - 90);
/** How far down toward the pad the planet's place `y` is: 0 at the top of the arc or above, 1 close by the pad. */
export const arcLow = (y: number, catchY: number, vh: number) => { const h = top(vh, catchY); return h < 40 ? 0 : smooth(clamp((y - (catchY - h)) / (0.6 * h), 0, 1)); };

/** A bow laid over the way to the planet, out and back: 0 and at rest at both ends, 1 in the middle; and its slope. */
export const bow = (q: number) => 16 * q * q * (1 - q) * (1 - q);
export const bowRate = (q: number) => 32 * q * (1 - q) * (1 - 2 * q);
/** The sideways bow: the farther `early` is above 0 the sooner it is widest, so that over the top of an arc it is on its way back and noses over toward the planet. */
export function bowOut(q: number, early: number) {
  const n = 2 + 2 * early, a = 2 / (2 + n), k = 1 / (a * a * (1 - a) ** n);
  return { at: k * q * q * (1 - q) ** n, rate: k * q * (1 - q) ** (n - 1) * (2 * (1 - q) - n * q) };
}

/**
 * The widest sideways bow, px, that keeps the ship right of `wall` all the way: it is steered from `x0`, going `v0` px/s, to be at `x1` going `v1` after `T` s, and
 * the bow (bowOut, widest as soon as `early` has it) is laid over that toward the left. Without this a wide bow in a tall window ran the ship along the edge of the
 * canvas it is drawn in, which stopped it dead sideways. Never less than 0.
 */
export function bowRoom(x0: number, v0: number, x1: number, v1: number, T: number, early: number, wall: number) {
  const n = 2 + 2 * early, a = 2 / (2 + n), k = 1 / (a * a * (1 - a) ** n);
  let room = Number.POSITIVE_INFINITY;
  for (let i = 1; i < 24; i++) {
    const q = i / 24, at = k * q * q * (1 - q) ** n;
    const x = x0 + v0 * T * q * (1 - q) * (1 - q) + (x1 - x0) * q * q * (3 - 2 * q) - v1 * T * q * q * (1 - q);
    if (at > 0.02) room = Math.min(room, (x - wall) / at);
  }
  return Math.max(0, room);
}

/**
 * The way from parting (`y0`, climbing at `v`) to the planet's place `y`: how long it takes, and how far it bows up. With the planet low it still
 * goes over the top of a full arc and comes down to meet it; with the planet high it goes straight there.
 */
export function arcWay(y0: number, v: number, y: number, catchY: number, vh: number) {
  const low = arcLow(y, catchY, vh), peak = catchY - top(vh, catchY), d = y0 - y;
  const T0 = cruiseTime(lerp(d, Math.max(d, y0 - peak + (y - peak)), low), v);
  const T = Math.min(8, Math.max(T0, (low * 3.1 * Math.max(0, (y0 + y) / 2 - peak)) / 140));
  return { low, T, up: low * Math.max(0, (y0 + y) / 2 - (v * T) / 8 - peak) };
}

/** Seconds from parting to the planet, `d` px away at `v` px/s: the engine adds only `push` px/s2 at first, then it eases to a stop. */
export const cruiseTime = (d: number, v: number, push = 15) => clamp((-4 * v + Math.sqrt(16 * v * v + 24 * push * Math.max(d, 0))) / (2 * push), 1.8, 6);
/** The push toward a place `d` away with `t` seconds left, to arrive there at speed `to`. */
export const cruisePush = (d: number, v: number, t: number, to = 0) => (6 * d) / (t * t) - (4 * v + 2 * to) / t;
