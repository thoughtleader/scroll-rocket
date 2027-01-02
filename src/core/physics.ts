/** The ship's flight, one fixed step at a time: the chase, the transfers, the way home. Pure: it works on the state objects and on what the host hands it. */
import { OVER_FLOOR, PART_AT, WIDE, arcClimb, arcCruise, arcLean, arcTop, arcWay, bow, bowLate, bowOut, bowRate, bowRoom, cruisePush, overEarly, overFloor, overPace, overRoom, overWide, wideWay } from './arc';
import type { Geometry } from './geometry';
import { clamp, lerp, smooth, wrap } from './math';
import { orbitJoin, orbitMove, orbitRejoin, orbitStart } from './orbit';
import type { PadEvent, PadState } from './pad';
import { type Ax, type Mind, type Ship, type Sky, type World } from './state';

/** The simulation runs on a fixed step (position, velocity, angle, spin), whatever the frame rate. */
export const STEP = 1 / 240;
/** With the target's moons out, the flight lane may widen this far to the left (px) so the rocket can step aside from one. */
const MOON_SIDE = 80;
/**
 * The set-down: the fastest it comes down on its engine (px/s), how gently it sheds that (px/s^2), the speed it meets the arms at, how far it tips toward them
 * (deg: they are on the right), and the most its fall may gather as it turns upright with the engine still out (px/s^2). `turnTop`: a fall faster than this
 * (px/s) turns upright faster in proportion than --rocket-flip-turn, or the engine would light too low to stop it.
 * A --rocket-flip-turn too low for the height left is raised: to what turns `turnRoom` deg in the time that height takes at the drop's speed, and never above
 * `turnLeast`, or the ship would reach the arms lying over.
 */
const DOWN = { v: 130, a: 55, touch: 12, tip: 4, drop: 160, turnTop: 200, turnRoom: 225, turnLeast: 170 } as const;
// The belly-first fall gathers speed as it goes down (--rocket-fall-gather): it starts no slower than `slow` times the fall's own speed and ends no faster than `fast`.
const GATHER = { slow: 0.9, fast: 1.5 } as const;
/** Belly-first pose: nose left, so the drawing's local-left edge (where the heat is) faces down. */
export const BELLY = -90;
/**
 * The turn out of orbit, called home (--rocket-deorbit, the length of the whole beat in ms; 0: none). Shares of that length: a pointer's call takes `quick` of it;
 * the thrusters' retro puff lasts to `puff`, and the turn to belly first comes on over the same stretch; by `bend` the speed it came round at has been bent into
 * the fall; the glow of the fall starts at `glow` and takes `glowUp` to come up. `turn` is the fastest the nose swings round, deg/s: a deliberate swing, well under
 * the landing flip's rate (240), so that a nose that has half a turn to make is never seen to whip round; `spin` how fast it gathers that, deg/s² (a seventh of
 * a second to the full rate, so the turn still starts briskly).
 */
export const DEORBIT = { quick: 450 / 700, puff: 250 / 700, bend: 600 / 700, glow: 400 / 700, glowUp: 900 / 700, turn: 170, spin: 1200 } as const;
/**
 * How long that beat is for this call home, ms (0: none). `round`: the ship was going round the planet when it was called. Called home anywhere else (on its way
 * up, on its way to the planet, hovering on a page with no planet) there is no beat: it has no orbit's speed to bend into the fall, and the beat cost a climbing
 * ship about a second to the flip (it climbed on through it and then fell that much further, slowly). Such a call goes over to the fall at once, and what it
 * was doing is carried into it (COAST): it coasts on, slows, and falls. Of the turn it keeps how the nose comes round (`stepLand`: eased in, at the same top
 * rate), and the drawing's sway still comes on over a beat's length and gives way to the swing (flight/draw asks for the length as for an orbit's call).
 */
export const deorbitMs = (deorbit: number, quick: boolean, round = true) => (round ? Math.max(0, deorbit) * (quick ? DEORBIT.quick : 1) : 0);
/**
 * Called home with no orbit to turn out of, the ship keeps the speed it has and the fall takes it over: nothing changes that speed faster than gravity and the
 * thrusters together can (`coastMost`, px/s²: the most the chase itself can push it down with), and that push comes on over `in` s. So a ship on its way up
 * coasts up a little further, slows, tips over and falls; its speed has no step anywhere. The coast costs the fall no time: where the ship stops rising the
 * fall's speed is set again (`coastFall`), to be at the flip when a fall begun at the call would have been.
 */
export const COAST = { in: 0.12 } as const;
export const coastMost = (grav: number, rcs: number) => Math.max(0, grav) + Math.max(0, rcs);
/** The speed a fall settles at, px/s, for `dist` px of it to take about `secs` s under `grav`: a short gathering, then a steady plummet. */
export const fallSpeed = (dist: number, secs: number, grav: number) => {
  const a = 0.8 * grav;
  return clamp(a * (secs - Math.sqrt(Math.max(0, secs * secs - (2 * dist) / a))), 60, 2600);
};
/** And the other way: how long `dist` px of a fall take that settles at `v` px/s, s. */
export const fallTime = (dist: number, v: number, grav: number) => dist / v + v / (1.6 * grav);
/**
 * The fall's speed from where a coast ends, px/s: `dist` px are left to the flip and `left` s of the time the fall was given at the call. Never slower than the
 * speed it was given then (`planned`), and never faster than a quarter over that or than the ship was going up (`rose`, px/s), whichever is more: a short
 * coast changes next to nothing, and a long one cannot make the fall rush.
 */
export const coastFall = (dist: number, left: number, planned: number, rose: number, grav: number) =>
  Math.max(planned, Math.min(fallSpeed(dist, Math.max(0.25, left), grav), Math.max(rose, 1.25 * planned)));
/**
 * The sway the drawing adds to the nose in the belly-first fall, deg: a slow one that grows with the fall's speed (`fall`, 0 to 1 of its top speed) and a small quick
 * one, both on the frame's time `t`, ms. It comes on evenly from nothing over the turn out of orbit (`since`: ms since the call home, `turnMs`: deorbitMs), so the
 * nose as drawn has no step where the orbit hands over to the turn; and it gives way while the nose itself swings fast (`rate`, deg/s: none of it from SWAY_YIELD
 * of the turn's top rate up, all of it under the first of them), so what is drawn never turns faster than the turn does. With no turn (0) it is all there from
 * the call, as it was.
 */
const SWAY_YIELD = [0.4, 0.9] as const;
export const flopSway = (t: number, since: number, turnMs: number, fall: number, rate = 0) =>
  (Math.sin(t / 210) * 5 * fall + Math.sin(t / 95) * 1.6)
  * (turnMs > 0 ? smooth(clamp(since / turnMs, 0, 1)) * (1 - smooth(clamp((Math.abs(rate) / DEORBIT.turn - SWAY_YIELD[0]) / (SWAY_YIELD[1] - SWAY_YIELD[0]), 0, 1))) : 1);
/**
 * The sway a ship falling belly first is drawn with at `t`, deg (flight/draw adds it to the nose as drawn, and only while it falls so). Where the fall ends, in
 * the flip or because it is called off, it is handed to the nose itself, which goes on from where it is seen: let drop, the nose as drawn stepped by up to 6
 * degrees in that frame.
 */
export const swayAt = (ship: Ship, deorbit: number, t: number) =>
  ship.phase === 'land' && ship.stage === 'flop' ? flopSway(t, t - ship.landT, deorbitMs(deorbit, ship.landQuick), clamp(ship.vy / Math.max(1, ship.vTerm), 0, 1), ship.angV) : 0;
/** A bend this short is still no step, s: what is left of one that has little room (a low start, or the window's edge ahead); and how near an edge it may drift, px. */
const BEND_LEAST = 0.15, EDGE = 24;
/**
 * (--rocket-home-over) A call from nearer the window's right edge than EDGE has no room left to stop in: the speed is bent into the fall over at least OVER_BEND s,
 * and from low down the push that stops it going out is an even OVER_STOP px/s² (the room's own law would stop it dead within a frame or two).
 */
const OVER_BEND = 0.35, OVER_STOP = 260;
/**
 * The loop over the join (--rocket-over-short). In a short window the planet stands hardly higher than where the ship parts, and the way to it was a hairpin: out,
 * all but a stop in mid air, and back. A bow upward takes it over instead: `lift` px, level and still at the parting, highest `late / (late + 2)` of the way
 * along. It is all of it while the join is no more than half of `rise` px above the parting and none from `rise` up, and it comes on as the window gets shorter,
 * as the over-top goes out (core/arc overRoom). As over the top, the way's own clock runs quicker where the ship would all but stand (core/arc overPace).
 */
const LOOP = { lift: 72, late: 5.8, rise: 200 };
const LOOP_PEAK = LOOP.late / (LOOP.late + 2), LOOP_K = 1 / (LOOP_PEAK ** LOOP.late * (1 - LOOP_PEAK) ** 2);
/** How much of the loop's height the ship is lifted by, the share `q` of the way along (0 to 1), and how fast that changes with `q`. */
const loopUp = (q: number) => LOOP_K * q ** LOOP.late * (1 - q) ** 2;
const loopRate = (q: number) => LOOP_K * q ** (LOOP.late - 1) * (1 - q) * (LOOP.late * (1 - q) - 2 * q);

/**
 * The arch home from low down (--rocket-low-arch: its pull, px/s²). With little room the fall's own law made a dash of it: the speed it was called home with was
 * all but stopped, then the ship was hauled across to the pad by the share of height fallen. A call out of an orbit with under `room` px to the catch, all of it
 * from `blend` px less than that, is one arch instead: the ship keeps its speed, one pull, eased in over `in` s, takes it down to the fall's speed, and the way
 * across is one plan that ends over the pad at the flip (never planned over less than `least` s). The pull and the push are fixed at the call. A ship still
 * climbing then is pulled hard enough to stop `rise` px higher (and what it climbs while the pull comes on), where that takes more than the tuned pull. The way
 * across is pushed no harder than `push` px/s², unless the plan itself needs more (a ship going fast past the pad): then `spare` times its hardest, or it would
 * come to the flip off the pad. The window comes first: what it takes to stop short of its right edge, or of its top, is pulled whatever that is.
 * With way on (--rocket-arch-way, px/s) the ship is not let all but stand at the top of it: while it would be slower than that there (no more than `over` times
 * what the way to the pad takes), it is pushed across, up to `hard` px/s². A ship going for the pad faster than that at the call, or from it `back` times
 * faster, is left as it was.
 * (`lightest`: the least pull there is but none: --rocket-low-arch under it flies as it. Pulled more gently the ship hung and sank, up to 4 s longer on the way.)
 */
const ARCH = { room: 380, blend: 80, in: 0.2, push: 160, spare: 1.1, least: 0.25, rise: 18, over: 3.4, back: 1.5, hard: 400, lead: 0.08, near: 0.04, soon: 0.7, lightest: 100 } as const;
/** How long `d` px of that arch take, s: from `v` px/s (down is positive), pulled at `a` px/s² to `top` px/s, and falling at that from there. */
export const archTime = (d: number, v: number, a: number, top: number) => {
  const pull = v < top ? a : -a, run = (top * top - v * v) / (2 * pull); // the px it takes to come to `top`
  return run >= d ? (Math.sqrt(Math.max(0, v * v + 2 * pull * d)) - v) / pull : (top - v) / pull + (d - run) / top;
};

/** Smootherstep and its slope. */
/** How long the ship takes to turn upright in orbit, or back to its way, s. */
const POISE_S = 1.7;
const S5 = (p: number) => p * p * p * (p * (6 * p - 15) + 10);
const S5d = (p: number) => 30 * p * p * (1 - p) * (1 - p);
/** A parting this far short of the usual place along the arc (core/arc PART_AT) is one frame's worth: it is taken as the usual place. */
const PART_SLACK = 0.02;
/**
 * How far along the arc it is after a parting at `from`, `q` being the share of the time to the planet gone by: the usual curve (arcCruise), or,
 * parted short of the usual place, that curve stretched to start where it parted.
 */
export const cruiseFrom = (q: number, from: number) => (from < PART_AT ? from + ((arcCruise(q) - PART_AT) * (1 - from)) / (1 - PART_AT) : arcCruise(q));
/** The bow of the way to the planet keeps this far inside the edge that would hold the ship, px. */
const BOW_CLEAR = 6;
/** The share of the top speed, the speed at the parting, above which the way to the planet is slowed: 1.25 times that is the top. */
const PACED_FROM = 0.8;
/**
 * The speed the ship is seen at where its plan asks for `v` and `top` is the most it may go, px/s. Up to the parting speed (PACED_FROM of `top`) it is the plan's; above
 * that it bends over, with no corner, and comes ever nearer `top` without reaching it.
 */
export const paced = (v: number, top: number) => { const from = PACED_FROM * top, room = top - from; return v <= from ? v : from + room * Math.tanh((v - from) / room); };
/**
 * The nose on the way to the planet (--rocket-nose-lead). It is turned on a spring (stiffness NOSE_K, damping NOSE_C) that trails a steadily turning path by
 * NOSE_C / NOSE_K s of that turning, so it is aimed at where the way has the ship heading NOSE_AHEAD s on: a little more than the spring trails, since the tightest
 * turn of a way is also where the nose may turn no faster than it does out of orbit. And the sideways bow comes in over the first BOW_IN s after the parting: laid
 * on at once it swung the path 40 degrees aside in a sixth of a second, more than a nose turned at an unhurried rate could follow.
 */
const NOSE_K = 40, NOSE_C = 11, NOSE_AHEAD = (1.2 * NOSE_C) / NOSE_K, BOW_IN = 0.35;
/**
 * Into an orbit (--rocket-join-keep). The steered way never plans on less than JOIN_SLOW s to go, which over its last third of a second brakes it: it came to
 * its orbit some 20 px short and at about 0.4 of its parting speed, and the orbit was thrown back and pulled in again. With the speed kept, the least time to go
 * is JOIN_ON (where the way ends anyway), from a keep of JOIN_FULL up: the way then reaches the join itself, at the speed it was steered to.
 */
const JOIN_SLOW = 0.35, JOIN_ON = 0.12, JOIN_FULL = 0.75;
/**
 * The least --rocket-over-push does anything at but nothing (0), px/s²: held to less, the ship cannot follow its way, runs into the edge of its canvas and stops
 * there. And the push right after the parting (--rocket-push-ease, 0 to 1): where the bow swings out hardest it is held to a share `PART_PUSH` lower, rising to the
 * limit over the first `PART_PUSH_S` s, so that the ship leans into its way rather than snapping over.
 */
export const PUSH_LEAST = 600;
const PART_PUSH = 0.4, PART_PUSH_S = 0.55;
export function pushLimit(push: number, ease: number, el: number) {
  if (!(push > 0)) return 0;
  const most = Math.max(PUSH_LEAST, push), u = clamp(el / PART_PUSH_S, 0, 1);
  return Math.max(PUSH_LEAST, most * (1 - PART_PUSH * clamp(ease, 0, 1) * (1 - u * u * (3 - 2 * u))));
}

/**
 * The lean right after the parting (--rocket-lean-most, deg; 0: none, as it was). On the way to a low planet the sideways bow swings the path out hard at once and
 * the nose followed it to near 60 degrees. Held here it leans away from the planet no further than that many: it bends over from LEAN_SOFT under it and comes ever
 * nearer it (`heldLean`). That is for the first LEAN_HOLD s after the parting, while it rises away from the booster; by LEAN_END s it is back on the nose it would
 * have had, which is kept beside it all along, so from then on the flight is the same to the last bit. Let go while that one still leans further, it goes a few
 * degrees past the limit on the way back. Only the nose: not the path or speed.
 */
const LEAN_SOFT = 10, LEAN_HOLD = 0.8, LEAN_END = 1.2;
/**
 * The way is chosen at the parting, by where the planet then is, and looked at once more if the planet then moves down: the first time, within `until` s of the
 * parting, that it moves faster than `moving` px/s (its speed read over `follow` s) and would be in the wide curve's ground `lead` s on, about as far as a jumped
 * planet still travels (from `near` px short of it). The curve is then planned from where the ship is, but only if the page moves this fast (the planet over `jump`
 * px/s: a jump or a fling), the ship has not swung out to the left faster than `left` of the speed it parted at, and the canvas leaves the bow `room` px. Under a
 * wheel, which may turn back, the way chosen at the parting stays: a way changed for a scroll that then turned was worse than the one it replaced.
 */
const YOUNG = { follow: 0.35, moving: 12, jump: 500, lead: 0.3, until: 1.4, room: 40, near: 30, left: 0.5 } as const;
/** The nose drawn for one that would be at `a` deg (negative: leaning away from the planet), with the lean held to `most` deg. The other side is left alone. */
export function heldLean(a: number, most: number) {
  const knee = Math.max(0, most - LEAN_SOFT), room = most - knee;
  return -a > knee && room > 0 ? -(knee + room * Math.tanh((-a - knee) / room)) : a;
}

/**
 * The sideways bow (core/arc bowOut) with its start eased: over the first `ease` of the way it comes in from nothing, and from there on it is the bow as it was.
 * Never wider than that bow, so the room it was given (bowRoom) still holds.
 */
export function bowIn(q: number, early: number, ease: number) {
  const o = bowOut(q, early);
  if (ease > 0 && q < ease) { const u = q / ease, e = u * u * (3 - 2 * u); o.rate = o.rate * e + (o.at * 6 * u * (1 - u)) / ease; o.at *= e; }
  return o;
}

export function createPhysics({ ship, world, mind, sky, geo, time, now, seq, burst }: {
  ship: Ship; world: World; mind: Mind; sky: Sky; geo: Geometry;
  /** The rocket's clock as of the last `now()`. */
  time: { clock: number };
  now: () => number;
  /** The pad sequencer: the landing tells it when the ship is in the arms' reach and down. */
  seq: { readonly s: PadState; send: (e: PadEvent) => boolean };
  /** Dust where it touches down. */
  burst: (t: number, px: number, py: number, n: number, speed: number, rise: number) => void;
}) {
  const scrollTarget = sky;
  const { gx, bodyHalf, xBand, earthOf, parkY, shipSeatY, catchY } = geo;
  /** How fast the ship really went on its last step round the planet, px/s. Called home it goes round quicker than the speed the orbit gives: the turn out of orbit starts from this. */
  const went = { vx: 0, vy: 0 };
  /**
   * The turn out of orbit (DEORBIT): the landing it belongs to (its start, ms) and the seconds stepped since; the speed the ship had at the call; the fall's own
   * speed, worked under the air's law beside it; and how long the one is bent into the other, s (0: not at all). `up`: called home with no orbit, it is still on
   * what it was doing (rising; or, too low for a belly-first fall, on an engine that is going out); `due`: how long the fall was to take from that call, s.
   * `from`: the height the fall is counted from (where it was called, or where its rise ended). `grown`: the most speed the gathering fall (--rocket-fall-gather)
   * has come to, which it never goes back under. `seen`: the sway the last frame drew on the nose (swayAt), `clock` that of the frame now being stepped.
   */
  const bend = { t0: -1, at: 0, vx: 0, vy: 0, fx: 0, fy: 0, len: 0, up: false, due: 0, from: 0, grown: 0, clock: 0, seen: 0 };
  /** The turn upright over the pad: the landing it belongs to (its start, ms) and the least top rate the height there was then asks of it, deg/s (DOWN.turnRoom). */
  const upright = { t0: -1, least: 0 };
  /** The landing burn: the landing it was lit in (its start, ms; a go-around's next landing fixes its own) and the rate it sheds its speed at from that light, px/s^2. */
  const burn = { t0: -1, a: DOWN.a as number };
  /** The arch home from low down (ARCH), taken at the call: its share of the way down (0: none, 1: all of it), its pull and the most it pushes across, px/s², and
   *  the speed the fall's own law last asked for. */
  const arch = { by: 0, pull: 0, push: 0, way: 0, vx: 0, vy: 0 };
  /**
   * The way to the planet this parting began (its start, ms): the speed the ship parted at, px/s, the share of the way over which the sideways bow comes in, and
   * `--rocket-over-top` as it stood then, as far as the window has room for it (core/arc overRoom; 0 for a planet high in the window, and where there is no
   * planet to go over to: that way ends at rest on a post). With it the ship's speed is the one it was just seen to move at, and (`lagX`, `lagY`) is what the way's plan is ahead of that, px/s.
   * `lean`: the most its nose leans just after this parting, deg (heldLean; 0: not held, or no longer), and (`a`, `av`) the nose and its rate as they would be unheld.
   * `wide`: this one is flown as one wide curve (--rocket-wide-arc, core/arc wideWay), which has no loop over the join, and holds its lean by what its nose is aimed at (core/arc WIDE.lean).
   * (`px`, `py`): where it parted; `again`: the choice of the wide curve has been made a second time (YOUNG).
   */
  const wayUp = { t0: -1, part: 0, ease: 0, over: 0, lift: 0, lagX: 0, lagY: 0, lean: 0, a: 0, av: 0, wide: false, px: 0, py: 0, again: false };
  /** The planet's height when the clock last went on, that time, and how fast it moves down the window, px/s. */
  const drift = { y: 0, at: Number.NaN, v: 0 };
  /** Whether a join at (`x`, `y`) is flown to by the wide curve, with a planet on its way down taken `ahead` s on (0: as it stands). */
  const wideAt = (x: number, y: number, ahead = 0) => {
    const low = catchY() - WIDE.floor;
    if (world.tune.wideArc < 0.5 || y >= low) return false;
    return wideWay((ahead ? Math.min(y + drift.v * ahead, low - 1) + YOUNG.near : y) - wayUp.py, x - wayUp.px, world.dims.vh);
  };
  /** The wide curve's rise to a join at `y`: no more than the window has room for over the higher of the two. */
  const wideRise = (y: number) => clamp(WIDE.room * (Math.min(ship.y, y) - bodyHalf()), 0, WIDE.rise);
  /**
   * How wide the sideways bow may be, of a way from here to a join at (`x`, `y`) that it comes to going `toX` px/s sideways, planned to take `T` s (`pace`: how long a far
   * one takes, over the straight way at the top speed). The canvas's edge would hold the ship (clampChase).
   */
  const room = (x: number, y: number, toX: number, T: number, pace: number, early: number, late: boolean) =>
    bowRoom(ship.x, ship.vx, x, toX, Math.max(T, (pace * Math.hypot(y - ship.y, x - ship.x)) / topSpeed()), early, Math.min(gx(), scrollTarget.glLeft + 50) + BOW_CLEAR, late);
  /**
   * Back in orbit from a way home that a scroll called off, the nose has still to come round to its way: from belly first, or from wherever the turn out of
   * orbit had got it to. It comes round as it turns out of orbit: never faster than DEORBIT.turn, and its rate changed no faster than DEORBIT.spin (`on`, until
   * it is on its way again).
   */
  // (`call`: the same hold while a ship called home is still in orbit, --rocket-call-turn.)
  const back = { on: false, flame: 1, call: false };
  // Until its nose is within this many degrees of the way it goes, a ship called back keeps its engine dark: a burn then would push it the wrong way.
  const AIMED = 5;
  // With --rocket-go-aim that ship shows why it gathers speed. While it gains speed the orbit goes after its planet with `pull` of its pull as long as the nose is
  // `far` degrees or more off the way it goes, and with all of it from `near`, so the nose is round before the speed comes (it brakes with all of it: it goes no
  // lower). The flame may light from `lit` off. Where the orbit has no burn of its own by the time the nose is within `aimed` and the speed grows (called home
  // and straight back, it was still all but where it left), a small one of its own is lit for `burn` s.
  const GO = { pull: 0.3, far: 80, near: 30, lit: 40, aimed: 15, burn: 0.3 } as const;
  const show = { done: false, left: 0, level: 0, was: 0, gains: false };

  const orbAt = (th: number, k: number) => {
    const Ax = 24 * world.tune.orbit, Ay = 12 * world.tune.orbit, w = world.tune.orbSpd;
    return { x: k * Ax * (Math.cos(th) - 1.2), y: k * Ay * Math.sin(th), vx: -k * Ax * w * Math.sin(th), vy: k * Ay * w * Math.cos(th) };
  };
  const orbitStep = (h: number) => {
    ship.orbK += (ship.orbKT - ship.orbK) * Math.min(1, h * 0.8);
    if (ship.orbK < 0.0005 && ship.orbKT === 0) { ship.x -= ship.orb.ox; ship.y -= ship.orb.oy; ship.orb.ox = ship.orb.oy = ship.orb.vx = ship.orb.vy = 0; return; }
    ship.orb.th += world.tune.orbSpd * h; ship.orb.wp += (h * 2 * Math.PI) / 5.2;
    const o = orbAt(ship.orb.th, ship.orbK);
    ship.x += o.x - ship.orb.ox; ship.y += o.y - ship.orb.oy; ship.orb.ox = o.x; ship.orb.oy = o.y; ship.orb.vx = o.vx; ship.orb.vy = o.vy;
  };
  /** Its attitude in orbit: it banks a little into the direction of travel, and breathes (under 3 degrees, a 5 s period). */
  const restAng = () => clamp(ship.orb.vx * 0.4, -10, 10) + 2.2 * Math.sin(ship.orb.wp) * clamp(ship.orbK * 2, 0, 1);
  // A transfer is physical: only the tail engine makes a big velocity change, and it can only push the way the nose points. So: turn nose-forward (RCS spin),
  // burn, coast, flip end for end at the turnover point (d = v^2 / 2a), a hard retrograde burn that ends at the post, then turn back nose-up. 0 orbit, 1 turn, 2 burn, 3 coast, 4 flip, 5 brake, 6 settle.
  const XF = ['orbit', 'turn', 'burn', 'coast', 'flip', 'brake', 'settle'];
  /** Turn toward `want` on a spring (stiffness k, damping c); returns the remaining turn. */
  const aim = (want: number, h: number, k = 90, c = 12, most = Infinity, spin = Infinity) => {
    const turn = wrap(want - ship.ang), was = Math.abs(ship.angV);
    ship.angV += (turn * k - ship.angV * c) * h;
    // (a turn with a top rate never swings faster than `most` deg/s, and gathers that rate no faster than `spin` deg/s²; one that came in faster comes down to
    // `most` at that same `spin`: kept as it came, a call home begun inside the first lap's flip swung the nose on at up to 281 deg/s for 0.6 s)
    if (most < Infinity) { const top = Math.min(Math.max(most, was - spin * h), was + spin * h); ship.angV = clamp(ship.angV, -top, top); }
    ship.ang = wrap(ship.ang + ship.angV * h);
    return turn;
  };

  // ---- the target planet's moons (ScrollTarget): the rocket plans round them, early and cheaply ----
  // Every ~120ms it looks a few seconds ahead at where each moon will be against where the rocket will sit. Only a predicted conjunction inside the clearance
  // (the moon's radius + the rocket's half size + the tuned clearance, an ellipse because the rocket is tall) earns anything: ONE small shift of its
  // post (a burn out, a burn to stop), held until the moon is past. No push field, no steering, no extra damping. Mostly it burns nothing.
  const planAvoid = (t: number, bx: number, by: number) => {
    if (scrollTarget.moonN <= 0 || seq.s.stacked || ship.orbit.on) { ship.avoid.x = ship.avoid.y = 0; ship.avoid.hold = 0; return; } // (no dodges on a booster)
    if (t < ship.avoid.hold) return;
    if (ship.avoid.hold > 0) { ship.avoid.x = ship.avoid.y = 0; ship.avoid.hold = 0; } // the moon is past: its post is the lane again (inside the deadband that costs nothing)
    if (t < ship.avoid.next) return;
    ship.avoid.next = t + 120;
    // Where it will be: here if it is parked, its post if it is on its way.
    const parked = Math.abs(bx - ship.x) < world.tune.band && Math.abs(by - ship.y) < world.tune.band && Math.hypot(ship.vx, ship.vy) < 40;
    const px = parked ? ship.x : bx, py = parked ? ship.y : by;
    let worst = 1e9, wt = 0, wdx = 0, wdy = 0, wax = 1;
    for (let i = 0; i < scrollTarget.moonN; i++) {
      for (let tau = 0; tau <= 3.5; tau += 0.25) {
        scrollTarget.moonAt(i, tau, ship.mAt);
        if (ship.mAt.r <= 0) break;
        // In 3D only a moon near the rocket's depth is in its way: one well in front of or behind it is passed by.
        const gate = ship.r3d && ship.mAt.z !== undefined ? 1 - smooth(clamp((Math.abs(ship.zR + (world.r3dDepthCfg >= 0.5 ? 46 * ship.zf * Math.sin((2 * Math.PI * now()) / 1000 / 6.5 + 0.7) : 0) - ship.mAt.z) - 30) / 70, 0, 1)) : 1;
        if (gate < 0.5) continue;
        const ax = (world.tune.size / 2) * ship.zK + ship.mAt.r + world.tune.moonClear, ay = (bodyHalf() + 2) * ship.zK + ship.mAt.r + world.tune.moonClear;
        const dx = px - ship.mAt.x, dy = py - ship.mAt.y, nd = Math.hypot(dx / ax, dy / ay);
        if (nd < worst) { worst = nd; wt = tau; wdx = dx; wdy = dy; wax = ax; }
      }
    }
    if (worst >= 1) return;
    let ux = wdx, uy = wdy;
    if (worst < 0.05) { ux = -wax; uy = 0; } // dead centre: step aside toward the page's edge side
    const nd = Math.max(worst, 0.05), k = 1.15 / (worst < 0.05 ? 1 : nd);
    let pxs = ux * (k - 1), pys = uy * (k - 1);
    if (worst < 0.05) { pxs = ux * 1.15; pys = 0; }
    const L = Math.hypot(pxs, pys), want = clamp(L, world.tune.band * 1.25, 80); // big enough to be one deliberate burn, never a fuss
    if (L > 1e-3) { pxs *= want / L; pys *= want / L; }
    ship.avoid.x += pxs; ship.avoid.y += pys; ship.avoid.hold = t + (wt + 1) * 1000;
  };
  /** One axis of the burn-and-coast law: returns the acceleration to command (0 = coast). e = target - position, v = velocity on this axis. */
  const burnAxis = (A: Ax, ax: string, e: number, v: number, t: number, snap: { f: boolean }, hold = false) => {
    const sg = Math.sign, av = Math.abs(v), ae = Math.abs(e), band = world.tune.band, gap = world.tune.burnGap * 1000;
    const aFor = (d: number) => world.tune.rcs * lerp(0.22, 0.55, clamp(d / 300, 0, 1));
    const begin = (m: 1 | 2, dir: number, a: number, vc: number) => {
      A.m = m; A.dir = dir; A.a = a; A.vc = vc; ship.fuel.n++;
      ship.fuel.log.push([Math.round(t), ax, m === 1 ? 'acc' : 'brk']); if (ship.fuel.log.length > 400) ship.fuel.log.shift();
    };
    if (A.m === 1) {
      // The main burn runs to its cruise speed, or stops early if it must already brake (or the post moved behind it).
      if (v * A.dir >= A.vc || ae <= (v * v) / (2 * A.a) * 1.12 + 1 || e * A.dir < 0) { A.m = 0; A.endT = t; } else return A.dir * A.a;
    }
    if (A.m === 2) {
      if (v * A.dir <= 0 || av < 4) { A.m = 0; A.endT = t; A.a = 0; snap.f = true; return 0; }
      return -A.dir * A.a;
    }
    // Coasting. Inside the deadband it just drifts (a slow drift costs nothing); outside it, a move: burn, coast, brake.
    const inBand = ae < band, toward = v * sg(e) > 0, aB = A.a > 0 ? A.a : aFor(ae);
    if (av > 6) {
      const hot = inBand ? av > 40 : !toward || ae <= (v * v) / (2 * aB) * 1.12 + 1;
      if (hot) { begin(2, sg(v), aB, 0); return -sg(v) * aB; }
      if (inBand || av >= 30) return 0;
    }
    const urgent = t < ship.avoid.hold || ae > 4 * band;
    if (!inBand && !hold && t - A.endT > gap * (urgent ? 0.25 : 1)) {
      const a = aFor(ae);
      begin(1, sg(e), a, Math.min(topSpeed(), Math.sqrt(a * ae * 0.9)));
      return sg(e) * a;
    }
    return 0;
  };
  /** The fastest it goes: with a booster not much more than the pace it went up at (the speed at the parting), whatever the scroll asks for. */
  const topSpeed = () => (seq.s.booster ? Math.min(world.tune.vmax, (1.25 * 3 * world.tune.stageUp) / (world.tune.stageAt / 1000)) : world.tune.vmax);
  /** The planet to orbit: only on a booster flight, and only in 3D (flat, there is no going round behind it). */
  const planet = () => (seq.s.booster && world.r3dCfg >= 0.5 && sky.gl && sky.pos && sky.pos.r > 1 ? sky.pos : null);
  const xfGo = (ph: number, t: number) => {
    ship.xf.ph = ph; ship.xf.t0 = t; ship.xf.tt = 0;
    ship.fuel.log.push([Math.round(t), 'xf', XF[ph]!]); if (ship.fuel.log.length > 400) ship.fuel.log.shift();
    if (ph === 2 || ph === 5) ship.fuel.n++;
  };
  /** An eased rotation (smootherstep: soft at both ends, no constant spin rate) from the attitude it has now to `want`, taking about `dur` s for a half turn. */
  const rotBegin = (want: number, dur: number) => { ship.xf.a0 = ship.ang; ship.xf.dA = wrap(want - ship.ang); ship.xf.rd = Math.max(0.25, (dur * Math.abs(ship.xf.dA)) / 180); ship.xf.tl = 0; };
  const rotStep = (h: number) => { ship.xf.tl += h; const p = clamp(ship.xf.tl / ship.xf.rd, 0, 1); ship.ang = wrap(ship.xf.a0 + ship.xf.dA * S5(p)); ship.angV = (ship.xf.dA * S5d(p)) / ship.xf.rd; return p; };
  /** sx, sy: the post's vector from the rocket (raw, before any smoothing). The slot it aims for is the point on the orbit whose velocity runs the way it is travelling. */
  const xfStart = (t: number, sx: number, sy: number) => {
    const Ax = Math.max(0.01, 24 * world.tune.orbit), Ay = Math.max(0.01, 12 * world.tune.orbit);
    let ux = sx, uy = sy, D = Math.hypot(ux, uy) || 1, th = 0, eo = orbAt(0, 0);
    ux /= D; uy /= D;
    for (let i = 0; i < 2; i++) {
      th = Math.atan2(-ux / Ax, uy / Ay); eo = orbAt(th, 1);
      const ex = sx + eo.x, ey = sy + eo.y; D = Math.hypot(ex, ey) || 1; ux = ex / D; uy = ey / D;
    }
    ship.xf.eox = eo.x; ship.xf.eoy = eo.y; ship.xf.thS = th; ship.xf.so = Math.hypot(eo.vx, eo.vy);
    ship.vx += ship.orb.vx; ship.vy += ship.orb.vy; ship.orb.ox = ship.orb.oy = ship.orb.vx = ship.orb.vy = 0; // the orbit's own motion becomes plain velocity for the transfer
    ship.xf.ux = ux; ship.xf.uy = uy; ship.xf.th = 0;
    ship.xf.aA = seq.s.booster ? 130 : lerp(380, 900, clamp((D - world.tune.hop) / 320, 0, 1)); ship.xf.aB = ship.xf.aA * world.tune.brkRatio;
    ship.xf.vc = Math.min(topSpeed(), Math.sqrt((2 * D) / (1 / ship.xf.aA + 1 / ship.xf.aB)) * 0.98);
    ship.xf.want = (Math.atan2(ux, -uy) * 180) / Math.PI;
    rotBegin(ship.xf.want, lerp(0.3, world.tune.flipT / 1000, world.tune.elegance));
    xfGo(1, t);
  };
  /** The braking burn is over: the motion now belongs to the orbit (same position, same velocity), and the nose eases round to its orbit attitude. */
  const xfArrive = (t: number) => {
    const o = orbAt(ship.xf.thS, 1);
    ship.orb.th = ship.xf.thS; ship.orbK = 1; ship.orbKT = 1; ship.orb.ox = o.x; ship.orb.oy = o.y; ship.orb.vx = o.vx; ship.orb.vy = o.vy;
    ship.xf.sub = 1; // the orbit's velocity comes off the free velocity at the next step (this step still moves it at its full speed)
    const dl = wrap(ship.ang - restAng());
    ship.xf.dA = dl > 150 && ship.xf.dA < 0 ? dl - 360 : dl < -150 && ship.xf.dA > 0 ? dl + 360 : dl; // a half turn goes on the way the flip went
    xfGo(6, t);
  };
  /** One fixed step of a transfer (vacuum: no gravity, no drag). sx, sy: the post's vector from the rocket (smoothed). It owns the step. */
  const stepXf = (h: number, t: number, sx: number, sy: number) => {
    const el = world.tune.elegance, Tf = lerp(0.3, world.tune.flipT / 1000, el), rin = lerp(0.02, world.tune.thrRamp / 1000, el), Ts = lerp(0.5, 2.5, el);
    const ex = sx + ship.xf.eox, ey = sy + ship.xf.eoy, so = ship.xf.so, ux = ship.xf.ux, uy = ship.xf.uy;
    const TH_BURN = world.tune.main * 0.15 * 0.4, TH_BRAKE = world.tune.main * 0.15 * 1.25; // the plume's display throttle: a hard brake is a much bigger flame than the cruise burn
    const speed = Math.hypot(ship.vx, ship.vy), sa = (ship.ang * Math.PI) / 180, nx = Math.sin(sa), ny = -Math.cos(sa);
    let thT = 0, shape = 1;
    ship.xf.tt += h; // sim time in this phase (a stalled frame must not time a turn out)
    // A transfer can start with speed already on and the post close (the chase leaves it coasting): the turn and the flip then take longer than the distance allows and it sails
    // past the slot (up to ~90 px). Once the braking distance is all that is left, RCS retro-thrust takes the speed off at the brake's own rate while it turns, so it stops on the slot.
    if (ship.xf.ph === 1 || ship.xf.ph === 3 || (ship.xf.ph === 4 && ship.xf.tl < ship.xf.rd)) {
      const sp = Math.hypot(ship.vx, ship.vy);
      if (sp > so + 0.6) {
        const remA = (ex * ship.vx + ey * ship.vy) / sp;
        if (remA > -1 && remA <= (sp * sp - so * so) / (2 * ship.xf.aB) + 1) { // only while the post is still ahead along the velocity
          const dv = Math.min(ship.xf.aB * h, sp - so);
          ship.vx -= (ship.vx / sp) * dv; ship.vy -= (ship.vy / sp) * dv; ship.fuel.dv += dv;
          if (sp - dv - so < 0.6 && Math.hypot(ex, ey) < 8) { ship.xf.th = 0; xfArrive(t); }
        }
      }
    }
    if (ship.xf.ph === 1) {
      if (rotStep(h) >= 1) xfGo(2, t);
    } else if (ship.xf.ph === 2) {
      aim(ship.xf.want, h, 140, 24); thT = 1; ship.xf.thTop = TH_BURN;
      const s = ship.vx * ux + ship.vy * uy, rem = ex * ux + ey * uy;
      if (s >= ship.xf.vc || rem <= (s * s) / (2 * ship.xf.aB) + s * 0.5 + 2) xfGo(3, t);
    } else if (ship.xf.ph === 3) {
      aim(ship.xf.want, h, 140, 24);
      const rem = speed > 1 ? (ex * ship.vx + ey * ship.vy) / speed : 0;
      // The flip starts early, in the coast, so that it ends as the brake lights: a flip-time (and half the thrust ramp) of travel before the braking distance.
      if (speed < 3) xfArrive(t);
      else if (rem <= (speed * speed - so * so) / (2 * ship.xf.aB) + speed * (Tf + rin * 0.5) + 2) { ship.xf.want = (Math.atan2(-ship.vx, ship.vy) * 180) / Math.PI; rotBegin(ship.xf.want, Tf); xfGo(4, t); }
    } else if (ship.xf.ph === 4) {
      const p = rotStep(h);
      const rem = speed > 1 ? (ex * ship.vx + ey * ship.vy) / speed : 0;
      if (p >= 1) { aim(ship.xf.want, h, 140, 24); if (rem <= (speed * speed - so * so) / (2 * ship.xf.aB) + speed * rin * 0.5 + 2) xfGo(5, t); }
    } else if (ship.xf.ph === 5) {
      if (speed > 20) ship.xf.want = (Math.atan2(-ship.vx, ship.vy) * 180) / Math.PI;
      aim(ship.xf.want, h, 140, 24); thT = 1; ship.xf.thTop = TH_BRAKE;
      // The hardest burn, with a gentle tail: it eases off as the speed nears the orbit's own, so the last of it glides in. It never takes more than what is left.
      shape = clamp(Math.sqrt(Math.max(0, speed - so) / 60), 0, 1);
      const dv = Math.min(ship.xf.aB * ship.xf.th * shape * h, Math.max(0, speed - so));
      if (speed > 1e-3) { ship.vx -= (ship.vx / speed) * dv; ship.vy -= (ship.vy / speed) * dv; }
      ship.fuel.dv += dv;
      if (speed - so < 0.6) { thT = 0; xfArrive(t); }
    } else {
      if (ship.xf.sub) { ship.vx -= ship.orb.vx; ship.vy -= ship.orb.vy; ship.xf.sub = 0; }
      orbitStep(h);
      const p = clamp(ship.xf.tt / Ts, 0, 1), nang = wrap(restAng() + ship.xf.dA * (1 - S5(p)));
      ship.angV = wrap(nang - ship.ang) / h; ship.ang = nang;
      if (p >= 1) { ship.xf.ph = 0; ship.xf.endT = t; ship.xf.want = 0; ship.xf.th = 0; }
    }
    // The post drifts sideways during a transfer (the planet comes nearer as the page scrolls, its lane moves): while it coasts, flips and brakes, a little RCS side-thrust nulls the cross-track
    // error so the braking burn ends on the slot, not beside it (the retro burn only fixes the distance along the track).
    if (ship.xf.ph >= 3 && ship.xf.ph <= 5) {
      const sp = Math.hypot(ship.vx, ship.vy);
      if (sp > 8) {
        const px = -ship.vy / sp, py = ship.vx / sp, cross = ex * px + ey * py, rem = Math.max(0, (ex * ship.vx + ey * ship.vy) / sp), ttg = Math.max(0.3, rem / sp);
        const dvp = clamp(cross / ttg - (ship.vx * px + ship.vy * py), -ship.xf.aB * 0.5 * h, ship.xf.aB * 0.5 * h);
        ship.vx += px * dvp; ship.vy += py * dvp; ship.fuel.dv += Math.abs(dvp);
      }
    }
    ship.xf.th += clamp(thT - ship.xf.th, -h / rin, h / rin);
    if (ship.xf.ph === 2 || ship.xf.ph === 3) { const a = ship.xf.aA * ship.xf.th * h; ship.vx += nx * a; ship.vy += ny * a; ship.fuel.dv += a; } // the main engine pushes along the nose (the ramp-out thrust included)
    ship.x += ship.vx * h; ship.y += ship.vy * h;
    ship.Tact = ship.xf.thTop * ship.xf.th * shape; ship.Rx = ship.Ry = 0;
    ship.out.T += ship.Tact * h; ship.out.h += h;
    for (const A of [ship.bAx, ship.bAy]) { A.m = 0; A.a = 0; A.endT = t; }
  };
  const stepChase = (h: number) => {
    const t = time.clock, round = planet();
    // (a scroll still under way shows in how fast the planet moves; the clock goes on once a frame, not once a step)
    if (!round) drift.at = Number.NaN;
    else if (t !== drift.at) {
      const dt = (t - drift.at) / 1000;
      drift.v = dt > 0 && dt <= 0.25 ? drift.v + ((round.cy - drift.y) / dt - drift.v) * (1 - Math.exp(-dt / YOUNG.follow)) : 0;
      drift.y = round.cy; drift.at = t;
    }
    arcTop.most = world.tune.topMost;
    // In orbit the planet has it: it goes round, nose first, and the engine is lit only to change the orbit or to catch the planet up.
    if (!round) ship.orbit.on = false;
    else if (!ship.orbit.on && !seq.s.stacked && ship.arc.s >= 1 && ship.y < catchY() - 40) {
      // (a way home that a scroll called off has no launch behind it: that ship goes back to its orbit at the slow pace. The quick first lap is the arrival from the climb.)
      back.on = ship.launchT < -1e8;
      if (back.on) orbitRejoin(ship.orbit, ship, round.cx, round.cy, round.r, topSpeed(), ship.landRound, world.tune.handover >= 0.5); else orbitStart(ship.orbit, ship, round.r, topSpeed());
      if (back.on) back.flame = 0;
      show.done = false; show.left = show.level = 0;
      ship.goAround = false;
    }
    if (!ship.orbit.on) { ship.poise = ship.poiseK = 0; back.on = back.call = false; }
    // (on its way back to the orbit it was called out of: flight/sats keeps the hatch shut until it is there)
    ship.returning = back.on;
    if (ship.orbit.on && round) {
      const o = ship.orbit;
      // (where home is: the orbit keeps count of the room it has to go down from where it is, core/orbit orbitLeaves)
      o.hx = world.dims.pad.x; o.hy = catchY();
      // (and the window it is seen in, and how its turn up over the poles is set: the orbit times that turn itself)
      o.vw = world.dims.cw; o.vh = world.dims.vh; o.turnK = world.tune.polarTurn; o.close = world.tune.polarClose;
      o.capped = world.tune.seenCap >= 0.5 || (back.on && world.tune.goUp >= 0.5);
      const aimed = back.on && world.tune.goAim > 0;
      o.pullK = aimed && show.gains ? lerp(GO.pull, 1, clamp((GO.far - Math.abs(wrap(o.dir - ship.ang))) / (GO.far - GO.near), 0, 1)) : 1;
      const p = orbitMove(o, h, round.cx, round.cy, round.r, topSpeed(), Math.random, sky.whirl ?? 1);
      // (how fast it really went this step, for the turn out of orbit: on its first step round there is no step before to measure from)
      if (o.age > h) { went.vx = (p.x - ship.x) / h; went.vy = (p.y - ship.y) / h; } else { went.vx = p.vx; went.vy = p.vy; }
      ship.x = p.x; ship.y = p.y; ship.vx = p.vx; ship.vy = p.vy;
      ship.ctl.legacy = false; ship.xf.ph = 0; ship.orbK = ship.orbKT = 0; ship.orb.ox = ship.orb.oy = 0; ship.inLane = false;
      // (standing upright to let its satellites out, the engine stays dark: a burn then would point nowhere it is going)
      const off = Math.abs(wrap(p.a - ship.ang));
      back.flame += clamp(((back.on || back.call) && off > (aimed ? GO.lit : AIMED) ? 0 : 1) - back.flame, -h / 0.1, h / 0.25);
      // (--rocket-go-aim's own small burn, once in a way back: never over a flame already seen, nor with the dish or the arm out)
      const speed = Math.hypot(went.vx, went.vy);
      if (aimed && o.thrust * back.flame > 0.2) show.done = true;
      show.gains = speed > show.was;
      if (aimed && !show.done && o.thrust === 0 && off <= GO.aimed && show.gains && !sky.stow.busy) { show.done = true; show.left = GO.burn; }
      show.was = speed;
      if (sky.stow.busy || !aimed) show.left = 0;
      show.level += clamp((show.left > 0 ? 1 : 0) - show.level, -h / 0.35, h / 0.25);
      show.left -= h * back.flame; // (its time runs only while it shows: a nose that swings off again does not use it up unseen)
      ship.Rx = ship.Ry = 0; ship.Tact = world.tune.main * 0.075 * Math.max(o.thrust, show.level) * (1 - S5(ship.poiseK)) * back.flame;
      ship.fuel.dv += ship.Tact * h; ship.out.T += ship.Tact * h; ship.out.h += h;
      // it points along its way (tail first while it brakes), and what is left of the attitude it came in with dies away. Asked to stand (to let its
      // satellites out of the nose) it turns upright on its thrusters, holds, and turns back to its way when it is let go.
      const was = ship.ang, rate = ship.angV;
      ship.poiseK = clamp(ship.poiseK + (ship.poise ? h : -h) / POISE_S, 0, 1);
      const up = S5(ship.poiseK), want = wrap(p.a + wrap(-p.a) * up);
      ship.ang = wrap(ship.ang + p.turn * (1 - up)); ship.ang = wrap(ship.ang + wrap(want - ship.ang) * (1 - Math.exp(-h / 0.16)));
      ship.angV = wrap(ship.ang - was) / h;
      // Called home in its braking turn on the first lap (--rocket-call-turn), it lets go of that turn while the orbit goes quicker, and the same law swung the nose
      // round at over 400 deg/s: from the call on it is held the same way, until the ship is on its way again or the turn home begins.
      // (a nose already swinging faster than that, on a bend it takes out of sight, is left to finish it: held there it would carry the swing on into view)
      if (o.hurry && world.tune.callTurn >= 0.5 && Math.abs(rate) <= DEORBIT.turn) back.call = true;
      if (back.on || back.call) {
        // Back from a way home called off: that law would swing the nose half round in a sixth of a second (over 1000 deg/s, its rate changed by 800 in one
        // frame). Held to the turn's own top rate and gather, it is the same law once the nose is on its way; a rate it came in with above that only slows.
        const most = Math.max(DEORBIT.turn, Math.abs(rate) - DEORBIT.spin * h), to = clamp(clamp(ship.angV, rate - DEORBIT.spin * h, rate + DEORBIT.spin * h), -most, most);
        if (to !== ship.angV) { ship.angV = to; ship.ang = wrap(was + to * h); }
        // (on its way, and the orbit about its planet again: from here on it is any orbit's nose. Until then the orbit is still coming in, and where the two
        // speeds cancel the ship's way swings round faster than the nose may follow)
        else if (Math.abs(wrap(want - ship.ang)) < 1) {
          if (o.lag === 0 && Math.hypot(round.cx - o.cx, round.cy - o.cy) < 2) back.on = false;
          if (!o.hurry) back.call = false;
        }
      }
      return;
    }
    const e = earthOf(ship.y, ship.ctl.thumb);
    const g = world.tune.grav * e, kd = world.tune.drag * e;
    const lt = (t - ship.launchT) / 1000;
    // The engine spools up from nothing at liftoff (it hovers on the pad, then creeps off), and every change of throttle is slewed.
    const tmax = world.tune.main * smooth(clamp(lt / Math.max(0.2, world.tune.spool), 0, 1)) * ship.ctl.coughF * ship.fxNow.thrust;
    const coast = ship.fxNow.thrust < 0.3;
    // On its booster it climbs as a heavy rocket does: full flame, hardly moving at first, gathering speed all the way to the parting (height goes with time cubed).
    if (seq.s.stacked && ship.launchT > -1e8) {
      const T = world.tune.stageAt / 1000, k = world.tune.stageUp / (T * T * T);
      ship.ctl.legacy = true;
      ship.vy = Math.max(-3 * k * lt * lt, -world.tune.vmax * 1.2);
      // Straight up past the tower, then leaning over toward the middle of the window, and pointing the way it goes.
      const slope = ship.arc.s < 1 ? arcLean(parkY() - ship.y, world.tune.stageUp, world.tune.lean).slope : 0;
      ship.vx = slope * ship.vy;
      ship.x += ship.vx * h; ship.y += ship.vy * h;
      ship.Rx = ship.Ry = 0; ship.Tact = world.tune.main * 0.17 * smooth(clamp(lt / 0.7, 0, 1));
      ship.fuel.dv += ship.Tact * h; ship.out.T += ship.Tact * h; ship.out.h += h;
      if (ship.arc.s < 1) ship.arc.s = arcClimb(parkY() - ship.y, world.tune.stageUp);
      aim((-Math.atan(slope) * 180) / Math.PI, h, 40, 11);
      return;
    }
    // Then on its own engine, which is far weaker for its weight than the whole stack's was: it keeps about the speed it had, builds a little and eases onto its post.
    if (ship.arc.s < 1) {
      const arc = ship.arc, to3 = round && orbitJoin(round.r), goalX = round && to3 ? round.cx + to3.x : ship.ctl.tx;
      let goal = round && to3 ? round.cy + to3.y : ship.ctl.ty0;
      if (arc.t0 < 0 || wayUp.t0 !== arc.t0) { wayUp.part = Math.hypot(ship.vx, ship.vy); wayUp.ease = wayUp.over = wayUp.lift = wayUp.lagX = wayUp.lagY = wayUp.lean = 0; wayUp.wide = wayUp.again = false; wayUp.px = ship.x; wayUp.py = ship.y; }
      // Into its orbit it comes with speed (--rocket-join-keep): the way ends going the orbit's way there, but no slower than that share of the speed it parted
      // at. The orbit starts from whatever speed the ship brings (core/orbit orbitStart) and takes what is over off itself, on its braking passes.
      const keep = to3 ? Math.max(1, (world.tune.joinKeep * wayUp.part) / Math.max(1e-6, Math.hypot(to3.vx, to3.vy))) : 1, toX = to3 ? to3.vx * keep : 0, toY = to3 ? to3.vy * keep : 0;
      if (arc.t0 < 0) { // (into an orbit it goes at speed, so it is there sooner)
        const way = arcWay(ship.y, -ship.vy, goal, catchY(), world.dims.vh);
        arc.t0 = t; arc.q = 0; arc.pace = 1; arc.T = way.T * (to3 ? 0.88 : 1); arc.up = way.up; arc.low = way.low;
        wayUp.over = to3 && way.low > 0 ? world.tune.overTop * overRoom(world.dims.vh) : 0; arc.out = world.tune.bow * (1 + overWide(way.low, wayUp.over));
        wayUp.lean = to3 && way.low > 0 ? world.tune.leanMost : 0; wayUp.a = ship.ang; wayUp.av = ship.angV;
        wayUp.ease = clamp((world.tune.noseLead * BOW_IN) / arc.T, 0, 0.4);
        // (a short window's loop over the join, LOOP: no higher than keeps the ship clear of the window's top)
        const loop = to3 ? world.tune.overTop * world.tune.overShort * (1 - overRoom(world.dims.vh)) * smooth(clamp((2 * (LOOP.rise - (ship.y - goal))) / LOOP.rise, 0, 1)) : 0;
        wayUp.lift = loop * clamp(goal - bodyHalf() - 8, 0, LOOP.lift);
        // (--rocket-wide-arc) Where that way would cross itself it is one wide curve instead (core/arc WIDE), with no higher rise than the window has room for.
        wayUp.wide = !!to3 && wideAt(goalX, goal);
        if (wayUp.wide) {
          goal = Math.min(goal, catchY() - WIDE.clear);
          arc.T = Math.max(WIDE.least, arc.T); arc.out = world.tune.bow * WIDE.out;
          arc.up = wideRise(goal);
          wayUp.ease = wayUp.lift = wayUp.lean = 0;
        }
        // Parted well short of the usual height (a window too short for the whole climb): the rest of the way starts from where it is, so its size does not jump.
        arc.from = arc.s < PART_AT - PART_SLACK ? arc.s : PART_AT; arc.s = Math.max(arc.s, arc.from);
        // The bow is no wider than the canvas has room for, on the way as it is planned here: as long as a far planet takes.
        arc.out = Math.min(arc.out, room(goalX, goal, toX, arc.T, to3 ? 1.3 : 1.5, wayUp.wide ? WIDE.late : overEarly(arc.low, wayUp.over), wayUp.wide));
      } else if (to3 && !wayUp.wide && !wayUp.again && (t - arc.t0) / 1000 < YOUNG.until && drift.v > YOUNG.moving && wideAt(goalX, goal, YOUNG.lead)) {
        // A page jumped down after the parting, its planet now going into the ground where the way chosen there would cross itself (YOUNG): the wide curve, from
        // where the ship is, on a clock of its own. It starts at the ship's own speed and its pushes are limited (`soft`), so nothing jumps. With no room left to
        // bow out into, the way it is on is the better one: the wide curve would run into the canvas's edge and stand there.
        const way = arcWay(ship.y, -ship.vy, goal, catchY(), world.dims.vh), end = Math.min(goal, catchY() - WIDE.clear), T = Math.max(WIDE.least, way.T * 0.88);
        const out = Math.min(world.tune.bow * WIDE.out, room(goalX, end, toX, T, 1.3, WIDE.late, true));
        wayUp.again = true;
        if (drift.v > YOUNG.jump && ship.vx > -YOUNG.left * wayUp.part && out >= YOUNG.room) {
          wayUp.wide = true; wayUp.ease = wayUp.over = wayUp.lift = wayUp.lean = 0;
          arc.q = 0; arc.T = T; arc.out = out; arc.up = wideRise(end); arc.low = way.low; arc.from = arc.s;
        }
      }
      wayUp.t0 = arc.t0;
      // (the wide curve ends clear over the height under which no orbit begins: a planet all but that low is joined from there, and the orbit goes down to it)
      if (wayUp.wide) goal = Math.min(goal, catchY() - WIDE.clear);
      // A scroll that moves the planet away makes the trip longer, not faster.
      const far = Math.hypot(goal - ship.y, goalX - ship.x), was = arc.T, need = ((to3 ? 1.3 : 1.5) * far) / topSpeed();
      if ((1 - arc.q) * arc.T < need && arc.q < 0.97) arc.T = Math.min(need / (1 - arc.q), arc.T + 6 * h);
      const el = (t - arc.t0) / 1000, left = (1 - arc.q) * arc.T;
      if (left > 0.12) {
        // The way there without the bow is steered; the bow, out toward the middle of the window and (the planet low) up over the top, is laid over it.
        // All of it is planned on the way's own clock, which this step takes `pace` of (below): `hk` of that clock goes by, and the speeds planned are the ship's over `pace`.
        const k = arc.pace, hk = h * k, wasY = (ship.vy + wayUp.lagY) / k, wasX = (ship.vx + wayUp.lagX) / k;
        const to = Math.max(left, to3 ? lerp(JOIN_SLOW, JOIN_ON, clamp(world.tune.joinKeep / JOIN_FULL, 0, 1)) : JOIN_SLOW), q = arc.q, b = bow(q), r = bowRate(q) / was, n = q + hk / arc.T, dr = (bowRate(Math.min(1, n)) / arc.T - r), db = bow(Math.min(1, n)) - b;
        const early = overEarly(arc.low, wayUp.over), o = wayUp.wide ? bowLate(q, WIDE.late) : bowIn(q, early, wayUp.ease), o1 = wayUp.wide ? bowLate(Math.min(1, n), WIDE.late) : bowIn(Math.min(1, n), early, wayUp.ease);
        ship.ctl.legacy = false; ship.xf.ph = 0;
        const lift = wayUp.lift, n1 = Math.min(1, n), lr = lift > 0 ? (lift * loopRate(q)) / was : 0, ldr = lift > 0 ? (lift * loopRate(n1)) / arc.T - lr : 0;
        const vy = wasY + arc.up * r + lr, vx = wasX + (arc.out * o.rate) / was, y = ship.y + arc.up * b + (lift > 0 ? lift * loopUp(q) : 0), x = ship.x + arc.out * o.at;
        const ay = cruisePush(goal - y, vy, to, toY) * hk, ax = cruisePush(goalX - x, vx, to, toX) * hk;
        // A planet that is moved away late (a jump down the page) is followed at the ship's own speed, however far it went: it joins its orbit from where that leaves it.
        const vyN = vy + ay, vxN = vx + ax, fast = Math.hypot(vxN, vyN), hold = fast > 1.1 * topSpeed() ? (1.1 * topSpeed()) / fast : 1;
        const nowY = vyN * hold - arc.up * (r + dr) - lr - ldr, nowX = vxN * hold - arc.out * (o1.rate / arc.T);
        // What it moves this step, bow and all, is what is seen, and that is never faster than its top speed (the governor below keeps it under; this only holds the line).
        let dy = vyN * hold * hk - arc.up * db - (lift > 0 ? lift * (loopUp(n1) - loopUp(q)) : 0), dx = vxN * hold * hk - arc.out * (o1.at - o.at);
        const seen = Math.hypot(dx, dy) / h;
        if (seen > topSpeed()) { dy *= topSpeed() / seen; dx *= topSpeed() / seen; }
        // Over a top, a loop or the wide curve (`soft`), what is seen changes no faster than --rocket-over-push: where the way turns hard it is rounded off, and the steering
        // brings the ship back to the way. (`ship.vx`, `ship.vy` are what was seen on the step before, as set below.)
        const soft = wayUp.over > 0 || lift > 0 || wayUp.wide;
        const push = pushLimit(world.tune.overPush, world.tune.pushEase * wayUp.over, el); // (eased for the top it goes over: a short window's loop is as it was)
        if (soft && push > 0) {
          const ex = dx / h - ship.vx, ey = dy / h - ship.vy, e = Math.hypot(ex, ey), most = push * h;
          if (e > most) { dx = (ship.vx + (ex * most) / e) * h; dy = (ship.vy + (ey * most) / e) * h; }
        }
        // A wide curve taken up after the parting is planned with the planet still moving, and the join it ends on then stands and moves otherwise than planned: where
        // that takes the ship to the canvas's edge, which would stop it dead (clampChase), it slows for the edge in good time.
        if (wayUp.wide && wayUp.again && push > 0) {
          const most = Math.sqrt(push * Math.max(0, ship.x - Math.min(gx(), scrollTarget.glLeft + 50) - 1)) * h;
          if (dx < -most) dx = -most;
        }
        ship.y += dy; ship.x += dx;
        // The governor. The steered speed and the bow's own rate add up, and on a short way with a full bow the sum was over twice the speed at the parting. The way is
        // kept and the clock is slowed instead: the next step takes the share of it that brings the planned speed there (this step's, carried on half a step) down
        // to `paced`. Below the parting speed nothing changes, so it still leaves the booster at the speed it did. The one thing under it (--rocket-over-top): over the
        // top of the way to a low planet the plan all but stops the ship, and there the clock runs quicker instead (core/arc overPace), the floor coming on as the
        // engine does.
        const plan = Math.hypot(1.5 * nowX - 0.5 * wasX, 1.5 * nowY - 0.5 * wasY);
        const floor = Math.max(overFloor(arc.low, wayUp.over), wayUp.wide ? OVER_FLOOR : lift > 0 ? OVER_FLOOR * world.tune.overTop : 0) * wayUp.part * smooth(clamp(el / 0.3, 0, 1));
        arc.pace = overPace(plan, floor, plan > 1e-6 ? paced(plan, topSpeed()) / plan : 1, k, h);
        ship.vy = nowY * arc.pace; ship.vx = nowX * arc.pace;
        // Over the top with way on, it turns the top as fast as it climbed to it, and the plan is then half a step of that turning ahead of what was just seen.
        // Whatever takes the ship from here (a call home) goes on from what was seen, with no step.
        if (soft) { wayUp.lagX = ship.vx - dx / h; wayUp.lagY = ship.vy - dy / h; ship.vx = dx / h; ship.vy = dy / h; }
        ship.Rx = ship.Ry = 0; ship.Tact = world.tune.main * 0.075 * smooth(clamp(el / 0.3, 0, 1)) * smooth(clamp((left - 0.5) / 1.1, 0, 1));
        ship.fuel.dv += ship.Tact * h; ship.out.T += ship.Tact * h; ship.out.h += h;
        arc.q = n; arc.s = Math.max(arc.s, Math.min(0.9999, cruiseFrom(q, arc.from)));
        // It points the way it goes, over the top too, and stands up again as it slows.
        const way = Math.atan2(ship.vx, lerp(Math.max(70, -ship.vy), -ship.vy, to3 ? smooth(q) : arc.low)) * lerp(1, to3 ? 1 : smooth(clamp((Math.hypot(ship.vx, ship.vy) - 25) / 60, 0, 1)), to3 ? 1 : arc.low);
        // (--rocket-nose-lead) Aimed at the path alone the nose trails it wherever it turns. Aimed at where the way has the ship heading a little further on it is
        // on its path: the steered way's own push and how that push changes, the bow's rate carried on as it is changing. It turns no faster than in the turn
        // out of orbit, and gathers that rate as gently. (With no planet the way ends at rest on a post, where there is no heading to aim at: over its last second
        // the nose is aimed at the path again.)
        const lead = world.tune.noseLead;
        // (--rocket-lean-most) Held, the nose is aimed as ever on a copy of it kept beside the one drawn (heldLean), which is put in its place for the step.
        const drawn = ship.ang;
        // (the wide curve holds its lean by what the nose is aimed at, and lets go by aiming farther: no copy of the nose, and so nothing to hand back)
        const most = wayUp.wide ? WIDE.lean + WIDE.give * Math.max(0, el - WIDE.hold) ** 2 : 180;
        if (wayUp.lean > 0) { ship.ang = wayUp.a; ship.angV = wayUp.av; }
        if (lead > 0) {
          const sX = vxN * hold, sY = vyN * hold, L = Math.max(to - hk, 0.05), on = Math.min(lead * NOSE_AHEAD * arc.pace * (to3 ? 1 : smooth(clamp((left - JOIN_SLOW) / 0.6, 0, 1))), L), dX = goalX - (x + sX * hk), dY = goal - (y + sY * hk);
          const pX = (nowX + (cruisePush(dX, sX, L, toX) - (arc.out * (o1.rate / arc.T - o.rate / was)) / hk) * on + (((-6 * dX) / L + 3 * (sX + toX)) / (L * L)) * on * on) * arc.pace;
          const pY = (nowY + (cruisePush(dY, sY, L, toY) - (arc.up * dr + ldr) / hk) * on + (((-6 * dY) / L + 3 * (sY + toY)) / (L * L)) * on * on) * arc.pace;
          const then = Math.atan2(pX, lerp(Math.max(70, -pY), -pY, to3 ? smooth(q) : arc.low)) * lerp(1, to3 ? 1 : smooth(clamp((Math.hypot(pX, pY) - 25) / 60, 0, 1)), to3 ? 1 : arc.low);
          const want = (then * 180) / Math.PI;
          aim(most < 180 ? heldLean(want, most) : want, h, NOSE_K, NOSE_C, DEORBIT.turn / lead, DEORBIT.spin / lead);
        } else {
          const want = (way * 180) / Math.PI;
          aim(most < 180 ? heldLean(want, most) : want, h, NOSE_K, NOSE_C);
        }
        if (wayUp.lean > 0) {
          const held = 1 - smooth(clamp((el - LEAN_HOLD) / (LEAN_END - LEAN_HOLD), 0, 1));
          wayUp.a = ship.ang; wayUp.av = ship.angV;
          // (let go: the ship keeps the nose and rate just aimed, as they are)
          if (held <= 0) wayUp.lean = 0;
          else {
            ship.ang = wrap(ship.ang + held * (heldLean(ship.ang, wayUp.lean) - ship.ang));
            ship.angV = wrap(ship.ang - drawn) / h;
          }
        }
        return;
      }
      ship.arc.s = 1; ship.xf.endT = t;
    }
    const d = ship.ctl.ty + ship.orb.oy - ship.y, ex = ship.ctl.tx + ship.orb.ox - ship.x;
    // Away from the pad's thick air the flight is a transfer: burn, coast, flip, brake (stepXf). Near the pad the old engine-and-spring law lifts it off.
    // Called back from a way home over the catch arms (--rocket-go-up): with the page at its end its post is far above it there, and the transfer law would turn it
    // round while it fell on, or the climb join its orbit faster than it may be seen. It climbs straight out to the height the orbit takes it from.
    const away = world.tune.goUp >= 0.5 && ship.launchT < -1e8 && !!round && !seq.s.stacked && !ship.man;
    const legacy = away || (e > 0.5 && ship.xf.ph === 0 && ship.y > parkY() - 90);
    ship.ctl.legacy = legacy;
    if (!legacy && ship.vy < 0) ship.goAround = false; // clear of the pad's zone and climbing
    if (ship.man) ship.xf.ph = 0;
    // The thumb's own target (before the short smoothing) decides between a nudge and a transfer, so a long move is planned for its whole length from the start.
    const dRaw = ship.ctl.tyRaw + ship.orb.oy - ship.y, DR = Math.hypot(ex, dRaw), longMove = DR > Math.max(world.tune.hop, world.tune.band);
    // Leaving a park on a scroll with the dish, arm or hatch still out: they fold away first (as before a landing), then the first burn lights. Only a scroll starts the wait
    // (not the pointer's sidestep or the orbit's drift), it is capped, and a dodge never waits.
    let stowHold = false;
    if (!away && scrollTarget.stow.busy && !ship.man && ship.xf.ph === 0 && ship.bAx.m === 0 && ship.bAy.m === 0 && t >= ship.avoid.hold && (ship.stowHoldT >= 0 || (ship.scrolledOutT >= 0 && t - ship.scrolledOutT < 5000)) && (Math.abs(d) > world.tune.band || Math.abs(ex) > world.tune.band)) {
      if (ship.stowHoldT < 0) ship.stowHoldT = t;
      if (t - ship.stowHoldT < 1500) { stowHold = true; scrollTarget.stow.req = true; }
    } else ship.stowHoldT = -1;
    if (!scrollTarget.stow.busy || (ship.stowHoldT < 0 && ship.scrolledOutT >= 0 && t - ship.scrolledOutT >= 5000)) ship.scrolledOutT = -1;
    if (!legacy && !ship.man && !stowHold && ship.xf.ph === 0 && ship.bAx.m === 0 && ship.bAy.m === 0 && lt > 1.2 && !coast && !seq.s.stacked && !seq.s.landQueued && longMove && t - ship.xf.endT > world.tune.burnGap * 1000 * (DR > 4 * world.tune.band ? 0.25 : 1)) xfStart(t, ship.ctl.tx - ship.x, ship.ctl.tyRaw - ship.y);   // (none on a booster, nor with a landing waiting for the arms: asked home, it starts no new one)
    if (ship.xf.ph !== 0) { stepXf(h, t, ship.ctl.tx - ship.x, ship.ctl.ty - ship.y); return; }
    // Burn, then coast: a command only while a burn is on. Nothing here steers continuously.
    const bs = { f: false };
    // Called off in the landing flip it climbs straight out: the y law would brake its own fall again every step and leave it hanging over the pad.
    const ayCmd = away || (ship.goAround && legacy) ? -world.tune.rcs * 0.55 : burnAxis(ship.bAy, 'y', d, ship.vy, t, bs, (longMove && !legacy) || stowHold);
    if (bs.f) { ship.vy = 0; ship.Ry = 0; ship.Tact = 0; bs.f = false; }
    const axCmd = burnAxis(ship.bAx, 'x', ex, ship.vx, t, bs, (longMove && !legacy) || stowHold);
    if (bs.f) { ship.vx = 0; ship.Rx = 0; bs.f = false; }
    let Tc = 0, rx = 0, ry = 0;
    if (!coast) {
      // The main engine takes what gravity does not (it only pushes up, along the body); RCS makes up the rest. With no burn on it only holds against gravity (none in space).
      Tc = clamp(g - kd * ship.vy - ayCmd, 0, tmax);
      ry = clamp(ayCmd - (g - kd * ship.vy - Tc), -world.tune.rcs, world.tune.rcs);
      rx = clamp(axCmd, -world.tune.rcs, world.tune.rcs);
    }
    // Slew: throttle and thrusters ramp in and out instead of stepping.
    const up = (world.tune.main / Math.max(0.2, world.tune.ramp)) * h, dn = up * 2.5, sr = world.tune.rcs * 4 * h;
    ship.Tact += clamp(Tc - ship.Tact, -dn, up);
    ship.Ry += clamp(ry - ship.Ry, -sr, sr); ship.Rx += clamp(rx - ship.Rx, -sr, sr);
    const brake = ship.fxNow.brake ? 6 : 0;
    ship.vy += (g - ship.Tact + ship.Ry - (kd + brake + 3 * ship.ctl.avd) * ship.vy + ship.ctl.avy) * h;
    ship.vx += (ship.Rx - (kd + brake + 3 * ship.ctl.avd) * ship.vx + ship.ctl.avx) * h;
    ship.vy = clamp(ship.vy, seq.s.booster ? -topSpeed() : -world.tune.vmax * 1.2, world.tune.vmax * 1.6);
    ship.vx = clamp(ship.vx, -world.tune.vmax, world.tune.vmax);
    // (climbing back it is the speed that is held, not each side of it: both near their own most came to 1.4 times it)
    if (away) { const v = Math.hypot(ship.vx, ship.vy); if (v > topSpeed()) { ship.vx *= topSpeed() / v; ship.vy *= topSpeed() / v; } }
    ship.x += ship.vx * h; ship.y += ship.vy * h;
    // In orbit it travels its slow ellipse about the post (no thrust, so no puff and no fuel).
    orbitStep(h);
    ship.fuel.dv += (Math.abs(ship.Rx) + Math.abs(ship.Ry) + ship.Tact) * h;
    ship.out.T += ship.Tact * h; ship.out.rx += (ship.Rx + ship.ctl.avx) * h; ship.out.ry += (ship.Ry + ship.ctl.avy) * h; ship.out.h += h;
    // Nose up, leaning a little into a sideways move; in orbit it sways a few degrees, slowly.
    if (ship.orbK > 0.3 && !ship.man) aim(restAng(), h, 40, 9);
    else if (ship.ctl.station && !ship.man) aim(Math.sin(t / 5200) * 5, h, 10, 3.2);
    else if (away) aim(clamp(ship.vx * 0.05, -22, 22), h, 90, 12, DEORBIT.turn, DEORBIT.spin);
    else aim(clamp(ship.vx * 0.05, -22, 22), h);
  };
  const stepLand = (h: number) => {
    const t = time.clock, pad = { x: world.dims.pad.x, y: catchY() };
    const e = Math.max(earthOf(ship.y, ship.anchorY), smooth(clamp((t - ship.landT) / 250, 0, 1)));
    const g = world.tune.grav * e, kd = world.tune.drag * e;
    const cq = Math.max(0, world.tune.grav - world.tune.drag * ship.vTerm) / (ship.vTerm * ship.vTerm);
    if (ship.stage === 'flop') {
      // The turn out of orbit (DEORBIT; tuned to 0 there is none and it falls at once, as it did): the fall below is worked on a speed of its own, and what the ship
      // does is the speed it was called home with bent into that, eased at both ends, so nothing steps at the call. The bend is over before the flip (from low
      // down there is little time for it), and sooner where the ship was heading for the window's right edge or its top (it may drift no nearer than it may leave from).
      // Only a call out of an orbit has that turn (`deorbitMs`). Any other call (`coast`) is the fall's from its first step, and comes to it with the speed it
      // had: the fall's law would stop a climbing ship dead (the belly's drag is set for the slow fall, and at a climb's speed it is many times gravity), so
      // what the law may do to the speed in one step is held to what gravity and the thrusters can (COAST), eased on. It coasts up, slows and falls; where it
      // stops rising the fall's speed is set again, for the way down there is from there and what is left of the fall's time. It is not turned upright while it rises.
      const D = deorbitMs(world.tune.deorbit, ship.landQuick, ship.landRound) / 1000, coast = !ship.landRound && world.tune.deorbit > 0;
      if (bend.t0 !== ship.landT) {
        bend.t0 = ship.landT; bend.at = 0; bend.vx = bend.fx = ship.vx; bend.vy = bend.fy = ship.vy;
        const reach = (ship.yFlip - ship.y) / Math.max(ship.vTerm, ship.vy, 1);
        const edge = ship.vx > 0 ? (2 * (world.dims.cw - EDGE - ship.x)) / ship.vx : Infinity, top = ship.vy < 0 ? (2 * (ship.y - EDGE)) / -ship.vy : Infinity;
        bend.len = D > 0 ? Math.min(DEORBIT.bend * D, Math.max(edge <= 0 && world.tune.homeOver > 0 ? OVER_BEND : BEND_LEAST, Math.min(0.8 * reach, edge, top))) : 0;
        bend.clock = t; bend.seen = 0;
        bend.up = coast && ship.vy < 0; bend.from = ship.y; bend.grown = 0; bend.due = fallTime(Math.max(1, ship.yFlip - ship.y), ship.vTerm, world.tune.grav);
        arch.by = D > 0 && world.tune.lowArch > 0 ? smooth(clamp((ARCH.room - (pad.y - ship.y)) / ARCH.blend, 0, 1)) : 0;
        arch.vx = ship.vx; arch.vy = ship.vy;
        // (not for a ship making for the pad faster than that at the call, which goes by it, nor for one going from it `back` times faster: either way the
        // push would only bring its turn back across up to the top)
        const going = ship.vx * Math.sign(pad.x - ship.x);
        arch.way = going > world.tune.archWay || going < -ARCH.back * world.tune.archWay ? 0 : world.tune.archWay;
        if (arch.by > 0) {
          arch.pull = Math.max(ARCH.lightest, world.tune.lowArch, ship.vy < 0 ? (ship.vy * ship.vy) / (2 * ARCH.rise) : 0);
          const t = Math.max(ARCH.least, archTime(Math.max(0, ship.yFlip - ship.y), ship.vy, arch.pull, ship.vTerm)), d = pad.x - ship.x;
          // (the plan's push changes at an even rate, so it is hardest at one of its ends: at the call, or at the flip)
          arch.push = Math.max(ARCH.push, ARCH.spare * Math.max(Math.abs(cruisePush(d, ship.vx, t)), Math.abs((2 * ship.vx - (6 * d) / t) / t)));
        }
      }
      // (on a frame's first step the ship is still as the last frame drew it)
      if (bend.clock !== t) { bend.seen = swayAt(ship, world.tune.deorbit, bend.clock); bend.clock = t; }
      const bent = bend.at >= bend.len, s = bent ? 1 : S5(bend.at / bend.len);
      let fx = bent ? ship.vx : bend.fx, fy = bent ? ship.vy : bend.fy;
      const wasX = fx, wasY = fy, seenX = ship.vx, seenY = ship.vy;
      // Belly-first, horizontal: gravity against the belly's drag, to the terminal speed the fall time sets; drifting across to the pad.
      // With --rocket-fall-gather that speed grows with the height already fallen, as under one even pull: from under the fall's own to over it. Down and across together
      // it is held to what the flip after it would have built to (`most`), so the landing comes in no faster; it starts no slower than keeps the fall as short. A low
      // call's arch is left as it was.
      let drag = cq;
      if (world.tune.fallGather > 0 && arch.by < 1 && !bend.up) {
        const most = Math.min(ship.vTerm * world.tune.burnDrop, DOWN.v, Math.sqrt(2 * DOWN.a * Math.max(0, pad.y - ship.yFlip)));
        const fast = clamp(most / ship.vTerm, 1, GATHER.fast), slow = Math.max(GATHER.slow, 2 - fast);
        const share = clamp((ship.y - bend.from) / Math.max(1, ship.yFlip - bend.from), 0, 1);
        bend.grown = Math.max(bend.grown, Math.min(ship.vTerm * Math.sqrt(lerp(slow * slow, fast * fast, share)), Math.max(ship.vTerm, Math.sqrt(Math.max(0, most * most - fx * fx)))));
        const vt = lerp(ship.vTerm, bend.grown, world.tune.fallGather * (1 - arch.by));
        drag = Math.max(0, world.tune.grav - world.tune.drag * vt) / (vt * vt);
      }
      fy += (g - kd * fy - drag * e * Math.abs(fy) * fy) * h;
      const p = clamp((ship.y - ship.y0) / Math.max(1, (ship.yFlip - ship.y0) * 0.6), 0, 1); // over the pad well before the flip: the rest is straight down
      fx += (40 * (lerp(ship.x0, pad.x, smooth(p)) - ship.x) - 9 * fx) * h;
      if (coast) {
        const most = coastMost(world.tune.grav, world.tune.rcs) * smooth(clamp(bend.at / COAST.in, 0, 1)) * h, dv = Math.hypot(fx - wasX, fy - wasY);
        if (dv > most) { fx = wasX + ((fx - wasX) * most) / dv; fy = wasY + ((fy - wasY) * most) / dv; }
        if (bend.up && fy >= 0) { bend.up = false; bend.from = ship.y; bend.grown = 0; ship.vTerm = coastFall(Math.max(1, ship.yFlip - ship.y), bend.due - bend.at, ship.vTerm, -bend.vy, world.tune.grav); }
      }
      if (bent) { ship.vx = fx; ship.vy = fy; } else {
        bend.fx = fx; bend.fy = fy; ship.vx = lerp(bend.vx, fx, s); ship.vy = lerp(bend.vy, fy, s);
        // (the place it falls from goes along with what is left of the speed it came with, so the fall has nothing to pull it back from)
        ship.x0 += (1 - s) * bend.vx * h;
      }
      if (arch.by > 0) {
        // What each law would change the speed by on this step, shared out by the room there was at the call.
        const on = smooth(clamp(bend.at / ARCH.in, 0, 1));
        const top = seenY < 0 ? (seenY * seenY) / (2 * Math.max(1, ship.y - EDGE)) : 0; // the pull that stops it climbing short of the window's top
        const pull = Math.max(arch.pull * on, top);
        const left = Math.max(ARCH.least, archTime(Math.max(0, ship.yFlip - ship.y), seenY, arch.pull, ship.vTerm));
        let push = clamp(cruisePush(pad.x - ship.x, seenX, left), -arch.push, arch.push) * on;
        const ahead = world.dims.cw - EDGE - ship.x; // (none left: a call from past that margin, which --rocket-home-over makes, is stopped at an even push)
        // Called while climbing, the arch's top was all but a stop: what little way across the ship had there was all its speed. So it is held to
        // --rocket-arch-way px/s over the top (`want`; less where the pad is too near to shed that again short of it: `over` times what is left to go, by the
        // time left). Up to the top it is pushed to have that by `soon` of the climb left, and at any moment, within `near` s, to what that speed still needs
        // of it beside the least it moves up or down in the next `lead` s, no harder than `hard`; as it falls away the fall carries the speed and the plan
        // has it from there.
        const way = arch.way;
        if (way > 0 && seenY < way) {
          const d = pad.x - ship.x, side = d < 0 ? -1 : 1, want = Math.min(way, (ARCH.over * Math.abs(d)) / left), vyN = seenY + pull * ARCH.lead;
          const slow = seenY < 0 && vyN > 0 ? 0 : Math.min(Math.abs(seenY), Math.abs(vyN)); // (the least it moves up or down over that while)
          const floor = Math.sqrt(Math.max(0, want * want - slow * slow)), round = floor > 0 ? (floor - side * seenX) / ARCH.near : -Infinity;
          const rise = seenY < 0 ? (want - side * seenX) / Math.max(ARCH.in, (-seenY / pull) * ARCH.soon) : -Infinity;
          const need = Math.min(ARCH.hard, Math.max(round, rise)) * on;
          if (need > side * push) push = side * need;
        }
        const stop = seenX <= 0 ? 0 : ahead <= 0 && world.tune.homeOver > 0 ? OVER_STOP : (seenX * seenX) / (2 * Math.max(1, ahead));
        if (stop > ARCH.push / 2) push = Math.min(push, -stop);
        const nextX = ship.vx, nextY = ship.vy; // (the fall's own, as worked above)
        ship.vx = seenX + lerp(nextX - (bent ? seenX : arch.vx), push * h, arch.by);
        ship.vy = seenY + lerp(nextY - (bent ? seenY : arch.vy), clamp(ship.vTerm - seenY, -pull * h, pull * h), arch.by);
        arch.vx = nextX; arch.vy = nextY;
      }
      // The nose comes round to belly first on its thrusters: the turn comes on over the retro puff's stretch (till then it swings on as it did in orbit), is
      // never faster than the landing flip's and gathers its rate, never steps to it. A call on the way up has no puff, and its nose comes round the same way,
      // over the stretch an orbit's call would have had: begun at once it could change the nose's rate by 60 deg/s in one step and swing it at 400 and more.
      const into = (DEORBIT.puff * deorbitMs(world.tune.deorbit, ship.landQuick)) / 1000, on = into > 0 ? smooth(clamp(bend.at / into, 0, 1)) : 1;
      aim(BELLY, h, 90 * on, 12 * on, into > 0 ? DEORBIT.turn : Infinity, DEORBIT.spin);
      ship.Tact = Math.max(0, ship.Tact - (world.tune.main / Math.max(0.2, world.tune.ramp)) * 2.5 * h);
      ship.x += ship.vx * h; ship.y += ship.vy * h;
      bend.at += h;
      if (ship.y >= ship.yFlip && bend.at >= bend.len && !bend.up) {
        // The flip is drawn with no sway. As when a fall is called off (swayAt), the nose goes on from where it was last seen: let drop, it stepped by up to 6 degrees.
        ship.ang = wrap(ship.ang + bend.seen); ship.stage = 'flip';
      }
      ship.out.T += ship.Tact * h; ship.out.h += h;
    } else if (ship.stage === 'flip') {
      // Turn upright with the engine out: the belly lets go of the air as it comes round, so the fall gathers a little, gently. At that peak the engine lights, and
      // from the light on the fall only slows, eased to a soft touch, from right above; close in it tips a little toward the arms.
      // (called home with no orbit and too low for a belly-first fall, it comes straight here with the speed it had: see `hop` below; and a ship that comes
      // here off to one side of the pad is drawn over it no harder than the thrusters push)
      const coast = !ship.landRound && world.tune.deorbit > 0, side = coast ? coastMost(0, world.tune.rcs) : Infinity;
      if (bend.t0 !== ship.landT) { bend.t0 = ship.landT; bend.at = 0; bend.len = 0; bend.up = coast; }
      ship.vx += clamp(60 * (pad.x - ship.x) - 12 * ship.vx, -side, side) * h;
      // (with --rocket-flip-turn the turn upright is held to that rate, gathered as the turn out of orbit gathers its own; a very fast fall turns faster: DOWN.turnTop)
      // (and never held so far under it that the height left at the flip would not bring it upright: DOWN.turnRoom)
      if (upright.t0 !== ship.landT) {
        upright.t0 = ship.landT;
        const room = Math.max(1, pad.y - ship.y), drop = Math.max(ship.vy, Math.min(ship.vTerm * world.tune.burnDrop, DOWN.v, Math.sqrt(2 * DOWN.a * room)));
        upright.least = Math.min(DOWN.turnLeast, (DOWN.turnRoom * drop) / room);
      }
      const quick = Math.max(1, ship.vTerm / DOWN.turnTop), most = world.tune.flipTurn > 0 ? Math.max(world.tune.flipTurn, upright.least) * quick : Infinity;
      const hd = Math.max(0, pad.y - ship.y), turn = aim(DOWN.tip * smooth(clamp((36 - hd) / 26, 0, 1)), h, 50, 13, most, DEORBIT.spin * quick * quick);
      const gentle = Math.sqrt(2 * DOWN.a * hd); // the fastest it may be going at this height and still shed it gently by the touch
      // What the drop may build to: the fall's own speed times the tuned share, never past the burn's fastest nor past what the height left can shed gently.
      const peak = Math.min(ship.vTerm * world.tune.burnDrop, DOWN.v, gentle);
      // Lit once it is upright and the drop is at its peak; a burn that is on stays on (and one still on from the flight before the landing counts as lit).
      // Not the climb's own burn, though, of a ship called home on its way up (`hop`): that one goes out, and the ship rises on what speed it has until
      // gravity has it; a landing burn held from there would let it down at a crawl. Then it drops and lights as any other.
      const hop = bend.up, lit = !hop && (ship.Tact > 0 || (Math.abs(turn) < 40 && ship.vy >= peak - 0.5));
      let Tc = 0;
      if (lit) {
        // The rate it sheds its speed at is fixed at the light (--rocket-burn-even): the gentle one (0: the speed is kept until that rate must begin), or toward
        // the even one that takes all the height there is from here to bring this speed down to the touch (1: the brake begins with the flame; between, the
        // speed is kept a shorter while). Never harder than the gentle one, so a ship that lights low or fast is braked as it was.
        if (burn.t0 !== ship.landT) {
          burn.t0 = ship.landT;
          burn.a = world.tune.burnEven > 0 ? lerp(DOWN.a, Math.min(DOWN.a, Math.max(0, ship.vy * ship.vy - DOWN.touch * DOWN.touch) / (2 * Math.max(1, hd))), world.tune.burnEven) : DOWN.a;
        }
        const ease = Math.sqrt(2 * burn.a * hd); // the fastest it may be going at this height and still ease to the touch at that rate
        const vdes = Math.max(DOWN.touch, Math.min(ship.vy, DOWN.v, ease)); // never faster than it is going now: a descent that eases to a soft touch
        Tc = clamp(g - kd * ship.vy - (vdes - ship.vy) * 10, 0, world.tune.main);
      }
      const up = (world.tune.main / Math.max(0.2, world.tune.ramp)) * h;
      ship.Tact += clamp(Tc - ship.Tact, -up * 2.5, up * 2);
      const T = ship.Tact;
      if (lit) {
        // While the engine spools up the air still carries what it does not yet: under a flame the fall never gains (below the touch speed it may, so it cannot hang).
        const a = g - T - kd * ship.vy;
        ship.vy += (ship.vy > DOWN.touch ? Math.min(0, a) : a) * h;
      } else if (hop) {
        // (what is left of the engine still carries it, so its speed has no step; on its way down already, it gathers no faster than the drop does)
        const a = g - T - kd * ship.vy;
        ship.vy += (ship.vy < 0 ? a : Math.min(DOWN.drop, a)) * h;
        if (ship.vy >= 0 && T <= 0) bend.up = false;
      } else {
        // The air's hold, as in the flop, with a steady speed that has risen to the peak; the gain is capped, so the drop builds over a quarter of a second or so.
        const fast = Math.max(ship.vTerm, peak), cf = Math.max(0, world.tune.grav - world.tune.drag * fast) / (fast * fast);
        ship.vy += Math.min(DOWN.drop, g - kd * ship.vy - cf * e * Math.abs(ship.vy) * ship.vy) * h;
      }
      ship.x += ship.vx * h; ship.y += ship.vy * h;
      // Settling into the arms: they close on it just before it touches down.
      if (pad.y - ship.y < 6 && Math.abs(ship.x - pad.x) < 4 && seq.s.tower === 'open') seq.send({ type: 'armsReach' });
      if (ship.y >= pad.y - 0.5 && Math.abs(ship.x - pad.x) < 4) {
        seq.send({ type: 'touchdown' });
        ship.y = pad.y; ship.vy = -Math.sqrt(2 * world.tune.grav * Math.max(0, world.tune.bounce)); ship.stage = 'bounce'; ship.bounceT = t; ship.touched = false; ship.Tact = 0;
        if (!seq.s.booster) burst(t, pad.x, shipSeatY(), 16, 150, 26); // caught in the arms there is no ground under it to raise dust from
      } else if (ship.y > pad.y - 2 && Math.abs(ship.x - pad.x) >= 4) { ship.y = pad.y - 2; ship.vy = Math.min(ship.vy, 0); }
      ship.out.T += T * h; ship.out.h += h;
    } else {
      ship.Tact = 0; ship.thrNow = 0;
      ship.vx += (60 * (pad.x - ship.x) - 12 * ship.vx) * h;
      ship.vy += world.tune.grav * h;
      ship.x += ship.vx * h; ship.y += ship.vy * h;
      if (ship.y >= pad.y) { ship.y = pad.y; if (Math.abs(ship.vy) > 40) ship.vy = -ship.vy * 0.35; else { ship.vy = 0; ship.touched = true; } }
      aim(0, h, 50, 13); // held, it rights itself
    }
  };
  const clampChase = (yMin: number, yMax: number) => {
    if (ship.orbit.on) { ship.rising = false; return; } // the planet's own pull keeps it in bounds
    const hi = gx();
    // With moons out the lane's left wall gives way (a little over the page's edge), so it can step aside from one; its pull back to the lane is unchanged.
    const lo = scrollTarget.moonN > 0 ? Math.min(xBand(), hi - MOON_SIDE) : xBand();
    // It lifts off from the icon wherever that is, then drifts into the gutter lane; the lane's walls only hold once it is inside.
    if (!ship.inLane && ship.x >= lo - 0.5 && ship.x <= hi + 0.5) ship.inLane = true;
    // A launch's arc swings out over the page on its way; only the edge of the canvas it is drawn in holds it.
    if (ship.arc.s < 1) { ship.inLane = false; ship.x = Math.max(ship.x, Math.min(hi, scrollTarget.glLeft + 50)); } else if (!ship.inLane) { /* still crossing from the pad */ } else if (ship.x < lo) { ship.x = lo; ship.vx = Math.max(ship.vx, 0); } else if (ship.x > hi) { ship.x = hi; ship.vx = Math.min(ship.vx, 0); }
    if (ship.y < yMin) { ship.y = yMin; ship.vy = Math.max(ship.vy, 0); } else if (ship.y > yMax) {
      // Climbing out of the pill (the pad sits inside it): don't snap above it, let it rise out; the clamp bites once it is clear.
      if (!ship.rising) { ship.y = yMax; ship.vy = Math.min(ship.vy, 0); }
    } else ship.rising = false;
    // The pad holds it until the engine can lift it.
    if (ship.y > parkY()) { ship.y = parkY(); ship.vy = Math.min(ship.vy, 0); }
  };
  // Shy of the pointer: a cursor inside the radius makes the rocket sidestep once, calmly (its home point eases away to just past the radius and it
  // holds station there, so a resting cursor never draws it back in); the next sidestep waits out a cooldown, and the home returns once the cursor is gone.
  const jinkAway = (t: number) => {
    if (seq.s.stacked || ship.orbit.on) { ship.near = 0; ship.shyTgt = 0; return; } // no dodges on a booster, nor out of an orbit
    if (!mind.mouse || ship.phase !== 'chase' || ship.man || world.tune.shy <= 0) { ship.near = 0; if (!mind.mouse || world.tune.shy <= 0) ship.shyTgt = 0; return; }
    const dx = ship.x - mind.mouse.x, dy = ship.y - mind.mouse.y, d = Math.hypot(dx, dy);
    // Hysteresis: once it has sidestepped and is holding its new post, the cursor must come well inside the radius again to move it.
    const rad = world.tune.shy * (Math.abs(ship.shyTgt) > 20 ? 0.75 : 1);
    ship.near = d < rad ? 1 - d / rad : 0;
    if (Math.hypot(gx() - mind.mouse.x, ship.ctl.ty0 - mind.mouse.y) > world.tune.shy * 1.7) { ship.shyTgt = 0; return; }
    if (!ship.near || t - ship.shyCool < 2600) return;
    ship.shyCool = t; ship.jinkT = t; // a dodge is the rocket moving itself, not the visitor, so it does not re-arm the idle timer
    const stand = world.tune.shy * (1 + 0.3 * world.tune.dart) + 30; // the extra is station-keeping's own drift, so the new post stays clear of the radius
    const sy = Math.sign(dy) || Math.sign(ship.ctl.ty0 - mind.mouse.y) || 1;
    const need = Math.sqrt(Math.max(0, stand * stand - dx * dx));
    ship.shyTgt = clamp(mind.mouse.y + sy * need - ship.ctl.ty0, -150, 150);
  };
  return { XF, aim, planAvoid, stepChase, stepLand, clampChase, jinkAway, went };
}
export type Physics = ReturnType<typeof createPhysics>;
