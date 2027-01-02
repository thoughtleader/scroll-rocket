/**
 * The ship in orbit of the planet. A long ellipse with the planet at one end, as Kepler has it: far out it all but hangs, close in it whips round. The far end
 * lies on our side, over the page, and the near end behind the planet and past the window's edge, so nearly all of the time it is in sight. It comes in
 * at speed at the left, up of the middle, and goes round behind; coming round in front it turns tail first on its thrusters, holds there a moment with its engine
 * dark, lights it and brakes, and turns nose first again; it does that once more a lap later, and is in its slow orbit. Two burns on the next laps swing that up
 * over the planet's poles; after those it lights up now and then for a small change. The second of the two, the turn up over the poles, is announced: a second
 * ahead of the burn it starts to roll its steel side into view, side jets start the roll and stop it, and it settles as the new orbit is made. The small
 * changes after it wait a pass or two while the ship is wanted for something else (`put`).
 * When the planet moves (the page is scrolled) the whole orbit follows it, at the ship's own pace. Pure: px and seconds, y down, z toward the viewer.
 */
import { bankKeys, crossing, leadPhase, markPhase, polarFar, polarRoll, slewRoll } from '../assets/polar-handoff';
import { clamp, lerp, smooth, wrap } from './math';

const DEG = Math.PI / 180, TAU = 2 * Math.PI;
/** How an orbit lies: its far end in planet radii, how far it is tipped open to us and how far it is turned on the screen (deg: 0 round the equator, 90 over the poles). */
type Lie = { far: number; inc: number; ax: number };
const FIRST: Lie = { far: 3, inc: 24, ax: 17 }, HALFWAY: Lie = { far: 2.8, inc: 40, ax: 54 };
/** The orbits over the poles it changes between: each from and to. */
const POLAR = { far: [2.5, 3.1], inc: [48, 62], ax: [80, 102] } as const;
/** The middle of those: what the way ahead takes the next one to be, before it has been picked. */
const POLAR_MID: Lie = { far: 2.8, inc: 55, ax: 91 };
/** The near end in planet radii, the far end's limit in px (it is drawn in a strip), seconds for one lap once it has slowed, and where it joins (the angle: PI is the left end, then behind). */
const NEAR = 1.32, FAR_PX = 190, LAP = 15, JOIN = 1.2 * Math.PI;
/** How much quicker still it goes round where nobody sees it. */
const AWAY = 1.6;
/** Burns start this far before the far end (rad), where it has come into view, and an orbit change burns this long, s. */
const MARK = markPhase, BURN = 1.9;
/**
 * The turn up over the poles (assets/polar-handoff): it is announced from this far before the far end (rad), which at the slow pace is LEAD_S s ahead of the mark, and
 * is over TURN_S s after it. It needs this long a clear view from there (the roll out, the jets, the pass by the ring), s; with no such view, or with something
 * else going on, it stays in its orbit for another lap, but the change itself comes no later than TURN_LAPS passes after the one before it, announced or not.
 */
const LEAD = leadPhase, LEAD_S = -bankKeys[0][0] / 1000, TURN_S = bankKeys[2][0] / 1000, TURN_VIEW = 3.2, TURN_LAPS = 3;
/** Round a small planet at the window's edge it is this much longer than the lead coming clear of that edge, s: still in time for the jets and all of the roll. */
const TURN_IN = 0.4;
/** Coming in: how many times the slow pace at most and the speed (px/s) that may be, the share of it the engine takes off a second, how much of it goes on the first burn, and seconds to turn end for end. */
const FAST = 3.4, FAST_PX = 175, BRAKE = 0.32, FIRST_BURN = 0.45, FLIP = 0.9;
/** Turned round, it holds tail first this long with the engine dark, and the braking burn then takes this long to come up to full, s. */
const BEAT = 0.45, IGNITE = 0.35;
/**
 * How much quicker it goes round when it wants to go home, and over how long that comes on and goes off, s (never in one step). That is where nobody sees it:
 * in view it is held to the speed the ship may be seen at. Past the window's right edge the whole of it is back from the first to the second of HURRY_EDGE, px.
 */
const HURRY = 2.6, HURRY_T = 0.3, HURRY_EDGE = [12, 60] as const;
/** A planet spun up by a scroll carries it round quicker: this share of what the moons gain, coming on and going off over these seconds. */
const WHIRL = 0.45, WHIRL_UP = 0.7, WHIRL_DOWN = 1.6;
/** How hard the orbit is pulled after the planet, px/s2, and how quickly it swings into a new lie, 1/s. */
const PULL = 190, SWING = 1.5;
/** An orbit this near its planet, px (or a planet's radius, if that is more), goes on as it is; from twice as far the ship flies after the planet and does not go round. That comes on and goes off over LAG_T s. */
const NEAR_BY = 40, LAG_T = 0.3;
/** What the ship may go faster by, for a scroll's push or an orbit catching its planet up, than it would on a still orbit (or than the orbit's own top speed, if that is more): this share of that top speed. */
const SPARE = 0.12;
/** The share of the top speed the ship's way round is held to where it is seen (--rocket-seen-cap). */
const SEEN = 0.99;
/** A clear view keeps this far inside the window's edges, px; the way ahead is looked along in steps this long, s, and a whole lap, to see how long a pass can be, in longer ones. */
const EDGE = 24, AHEAD = 0.1, LAP_AHEAD = 0.2;
/** The clear view it takes to see the gear open (the hatch 1.3 s, a pause of 0.32 s with it open, then 2.2 s out) and satellites leave (upright, the hatch, the first one), s. */
export const GEAR_VIEW = 3.82, SATS_VIEW = 4.5;

export type Orbit = Lie & {
  on: boolean;
  /** The angle, and how often it has come round to the mark in front of the planet. */
  th: number; pass: number;
  /** Where the lie is changing to, and how fast it is. */
  want: Lie; v: Lie;
  /** The planet's place in it, and its speed: the planet's own, once it has caught up. */
  cx: number; cy: number; cvx: number; cvy: number;
  /** Seconds of an orbit change's burn left, the pass that has the next one, and the engine's level, 0 to 1. */
  burn: number; next: number; thrust: number;
  /** Its height toward the viewer from the planet's middle, px, and its speed there; seconds since it joined. */
  z: number; vz: number; age: number;
  /** How many times the slow pace it goes round at, and what it came in at. */
  pace: number; came: number;
  /** Turned tail first, 0 to 1 (`tail` is what it is turning to), and the way it was going at the last step, deg. */
  flip: number; tail: 0 | 1; dir: number;
  /** Seconds it has held tail first, its engine still dark, before the braking burn. */
  beat: number;
  /** It wants to go home: round to the near side, quicker. */
  hurry: boolean;
  /** How many times quicker the hurry has it going round by now, out of sight: 1 with no call home, up to HURRY. */
  hf: number;
  /** Something has hold of it, or it is getting away: this much off or on its pace (`tug` is where that is heading). */
  held: number; tug: number;
  /** How many times its own pace the planet's spin has it going at (1 with the page still). */
  quick: number;
  /** How far the orbit still is from its planet, 0 (there) to 1 (a long way off: the ship flies after it and does not go round), and how many of its two braking cues it has begun. */
  lag: number; cue: number;
  /** Home: the pad's x and the height it is caught at (none known: any height will do). The ship's place at the last step, how much more room than it needs it has there to go home (px), and seconds it has wanted to. */
  hx: number; hy: number; sx: number; sy: number; room: number; asked: number;
  /**
   * The turn up over the poles: 0 not yet, 1 announced (rolling, the burn still ahead), 2 under way, 3 over (or let go of). Its clock, s from the burn's start at
   * the slow pace (below 0: still ahead); how much of the lead it had, s; and what it has the hull rolled by, deg, on top of the roll it flies with.
   */
  turn: 0 | 1 | 2 | 3; turnT: number; lead: number; bank: number;
  /** How many of that turn's jet pulses the flight has let off (it writes this), and the pass by which the turn comes, announced or not. */
  jets: number; by: number;
  /**
   * Written by the flight: nothing else is going on (no hatch open, no satellites leaving, no visitor, no call home); the window's width and height, px (none
   * known: all of it is in view); how much of the turn's roll it shows (0: the change comes unannounced) and whether its first pass comes in close, in front of the ring.
   */
  free: boolean; vw: number; vh: number; turnK: number; close: number;
  /**
   * Written by the flight: satellites were let out not long ago (`orbitQuiet`), or this flight opens with them and they have still to come (`turnWaits`), and the
   * change up over the poles itself waits, however many passes that takes.
   */
  hold: boolean;
  /**
   * A small change of orbit may be put off (orbitWaits). Written by the flight: a move a host cued is to come or under way, or the dish, the probe or the
   * arm is out (`put`), and how many passes in a row a change may wait for that (`waits`, --rocket-burn-waits; 0: none). `waited`: how many it has by now.
   */
  put: boolean; waits: number; waited: number;
  /** Written by the flight (--rocket-seen-cap): in view the ship is never seen faster than its top speed, whatever quick part of its way it is on. */
  capped: boolean;
  /** What its swing into a new lie moved it by in the last step, px/s: a move its velocities do not have. */
  ux: number; uy: number;
  /** Written by the flight (--rocket-go-aim): the share of its pull that the orbit's middle goes after its planet with (1: all of it). */
  pullK: number;
};
/** Nobody touching the page sends it home after a while; round a planet it stays this many times as long, or it would never see its orbit over the poles. */
export const ORBIT_STAYS = 2.5;
/** Once round at the slow pace, s. */
export const ORBIT_LAP = LAP;

export const createOrbit = (): Orbit => ({
  on: false, th: JOIN, pass: 0, ...FIRST, want: { ...FIRST }, v: { far: 0, inc: 0, ax: 0 }, cx: 0, cy: 0, cvx: 0, cvy: 0, burn: 0, next: 3, thrust: 0, pullK: 1, z: 0, vz: 0, age: 0,
  pace: 1, came: 1, flip: 0, tail: 0, dir: 0, beat: 0, hurry: false, hf: 1, held: 0, tug: 0, quick: 1, lag: 0, cue: 0,
  hx: 0, hy: Number.POSITIVE_INFINITY, sx: 0, sy: 0, room: Number.POSITIVE_INFINITY, asked: 0,
  turn: 0, turnT: 0, lead: 0, bank: 0, jets: 0, by: 0, free: true, vw: Number.POSITIVE_INFINITY, vh: Number.POSITIVE_INFINITY, turnK: 1, close: 0, hold: false,
  put: false, waits: 0, waited: 0, capped: false, ux: 0, uy: 0,
});

const LIE = ['far', 'inc', 'ax'] as const;
/** A step of the orbit swinging into a new lie: `at` and its speed `v`, toward `want` (its far end toward `far`, where that is not the one wanted in the end). */
function swing(at: Lie, v: Lie, want: Lie, h: number, far = want.far) {
  for (const q of LIE) { v[q] += (SWING * SWING * ((q === 'far' ? far : want[q]) - at[q]) - 2 * SWING * v[q]) * h; at[q] += v[q] * h; }
}

/** The angle of the far end: the point of the orbit farthest to the left, as it lies. */
const farEnd = (o: Lie) => Math.atan2(Math.sin(o.inc * DEG) * Math.sin(o.ax * DEG), -Math.cos(o.ax * DEG));
/** How far round it is from the far end, rad: it comes to the mark in front of the planet as this passes MARK. */
const phaseOf = (o: Lie & { th: number }) => wrap((o.th - farEnd(o)) / DEG) * DEG;
const atMark = (before: number, after: number) => before < MARK && after >= MARK && before > MARK - 1;
const atLead = (before: number, after: number) => before < LEAD && after >= LEAD && before > LEAD - 1;
/** The change that is due next is the first one up over the poles: it lies halfway, and has not been sent on yet. */
const polesNext = (o: Lie & { want: Lie }) => o.ax >= 40 && o.want.ax < 60;
/** It has swung into the orbit it wanted (all but): a turn is announced only from an orbit that lies still. */
const lies = (o: Lie & { want: Lie }) => Math.abs(o.want.ax - o.ax) < 2;
/** Where the far end is headed `since` s into the turn up over the poles: close in at first (`close`), in front of the ring, then out to the orbit picked. */
const farFor = (want: Lie, since: number, close: number) => (close > 0 && since >= 0 ? polarFar(since * 1000, want.far) : want.far);
/**
 * Where on its orbit it is, from the middle of a planet of radius `r`, how fast it goes there at `pace` times the slow pace, and how fast its angle turns. Written
 * into `out` when one is given. `away`: how much of the speed-up out of sight it gets (none where no planet hides it).
 */
export function orbitPoint(o: Lie & { th: number }, r: number, pace = 1, out = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 }, away = 1) {
  const near = NEAR, far = Math.max(near + 0.2, Math.min(o.far, FAR_PX / r)), e = (far - near) / (far + near), p = (2 * far * near) / (far + near);
  const nu = o.th - farEnd(o) - Math.PI, q = 1 + e * Math.cos(nu), R = (p / q) * r;
  const si = Math.sin(o.inc * DEG), ci = Math.cos(o.inc * DEG), ca = Math.cos(o.ax * DEG), sa = Math.sin(o.ax * DEG), c = Math.cos(o.th), s = Math.sin(o.th);
  const u = R * c, d = R * s, x = u * ca - d * si * sa;
  // past the middle of the planet it is behind it or beyond the window's edge: that part goes by quicker
  const w = ((pace * (TAU / LAP) * q * q) / (1 - e * e) ** 1.5) * (1 + AWAY * away * smooth(clamp((x / r + 0.35) / 0.6, 0, 1))), dR = ((R * e * Math.sin(nu)) / q) * w;
  const vu = dR * c - d * w, vd = dR * s + u * w;
  out.x = x; out.y = u * sa + d * si * ca; out.z = d * ci;
  out.vx = vu * ca - vd * si * sa; out.vy = vu * sa + vd * si * ca; out.vz = vd * ci; out.w = w;
  return out;
}
/** The pace it comes in at. */
const paceIn = (r: number) => { const p = orbitPoint({ th: JOIN, ...FIRST }, r); return clamp(FAST_PX / Math.hypot(p.vx, p.vy, p.vz), 1, FAST); };
/** Where the way up ends, and the speed it has there: on the orbit, already going round. */
export const orbitJoin = (r: number) => orbitPoint({ th: JOIN, ...FIRST }, r, paceIn(r));
const heading = (vx: number, vy: number) => Math.atan2(vx, -vy) / DEG;

/**
 * Join it from wherever the ship is, at whatever speed: the orbit starts out where that puts it, and is drawn to the planet. What speed the orbit itself
 * is left with is no more than `top`, or a ship still chasing a planet that jumped away would carry on past it and out of the window.
 */
export function orbitStart(o: Orbit, ship: { x: number; y: number; vx: number; vy: number }, r: number, top = Number.POSITIVE_INFINITY) {
  const p = orbitJoin(r), pace = paceIn(r);
  Object.assign(o, createOrbit(), { on: true, pace, came: pace, dir: heading(ship.vx, ship.vy), z: p.z });
  o.cx = ship.x - p.x; o.cy = ship.y - p.y; o.cvx = ship.vx - p.vx; o.cvy = ship.vy - p.vy;
  const v = Math.hypot(o.cvx, o.cvy);
  if (v > top) { o.cvx *= top / v; o.cvy *= top / v; }
}

/**
 * Back into orbit from a way home that was called off (a scroll relit the engine). The arrival from the climb (orbitStart) is for a ship that comes in at speed:
 * a first lap at several times the slow pace, braked tail first. This one comes from a fall and has nothing to brake, so it goes round at the slow pace from
 * its first step, as a ship that has made its two braking passes does. `kept`: it was going round when it was called home, and it goes back to the orbit it
 * left, as that lies and where on it it was; with none to go back to (called home before it had one) it gets a first orbit, at the join. The orbit starts out
 * where the ship is and is drawn to its planet at (x, y) as an orbit that a scroll left behind is (orbitMove), so the ship flies back at its own pace. And what
 * the ship is seen to do has no step: the orbit is given the speed that, with the ship's own share of its way round (none, where it is held on an orbit still
 * far from its planet), is the speed the ship has. Of that no more than `top`, as for any orbit.
 */
export function orbitRejoin(o: Orbit, ship: { x: number; y: number; vx: number; vy: number }, x: number, y: number, r: number, top = Number.POSITIVE_INFINITY, kept = true, rest = true) {
  if (!kept) Object.assign(o, createOrbit());
  // (the orbit stood still while the ship was away: its swing into a new lie gathers from rest, --rocket-handover. Resumed at the speed it had, it moved the ship
  // in one frame by up to 44 px/s that its velocity did not have)
  if (rest) o.v = { far: 0, inc: 0, ax: 0 };
  // (a turn up over the poles it was called home out of is let go of, as the call lets go of it)
  Object.assign(o, {
    on: true, pass: Math.max(o.pass, 2), cue: 2, waited: 0, pace: 1, came: 1, flip: 0, tail: 0, beat: 0, burn: 0, thrust: 0, pullK: 1, age: 0, hurry: false, hf: 1, held: 0, tug: 0, quick: 1,
    asked: 0, ux: 0, uy: 0, room: Number.POSITIVE_INFINITY, turn: o.turn === 2 ? 3 : o.turn === 1 ? 0 : o.turn, dir: heading(ship.vx, ship.vy),
  });
  o.next = Math.max(o.next, o.pass + 1);
  const at = orbitPoint(o, r);
  o.cx = ship.x - at.x; o.cy = ship.y - at.y; o.z = at.z;
  o.lag = smooth(clamp(Math.hypot(x - o.cx, y - o.cy) / Math.max(NEAR_BY, r) - 1, 0, 1));
  const p = orbitPoint(o, r, 1, at, 1 - o.lag), g = 1 - o.lag * (1 - smooth(clamp((p.x / r + 0.35) / 0.6, 0, 1)));
  o.cvx = ship.vx - p.vx * g; o.cvy = ship.vy - p.vy * g;
  const v = Math.hypot(o.cvx, o.cvy);
  if (v > top) { o.cvx *= top / v; o.cvy *= top / v; }
}

const here = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 }, then = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 }, still = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
/**
 * How much of its way round the ship takes, 0 to 1, going `at` on an orbit that moves no faster than `top`. Where the orbit is still far from its planet the
 * ship is held on it and carried along (not where it is out of sight anyway: there it comes on round). And the three speeds seen as one, its own way round, a
 * scroll's push on that and the orbit catching the planet up, come to no more than it would have on a still orbit, a little to spare.
 */
function share(o: Orbit, at: typeof here, r: number, top: number) {
  let g = 1 - o.lag * (1 - smooth(clamp((at.x / r + 0.35) / 0.6, 0, 1)));
  const a = at.vx * at.vx + at.vy * at.vy, cv = Math.hypot(o.cvx, o.cvy), cap = Math.max(top, Math.sqrt(a) / o.quick) + SPARE * top + (1 - o.lag) * cv;
  const b = o.cvx * at.vx + o.cvy * at.vy, c = cv * cv - cap * cap;
  if (a > 0 && a * g * g + 2 * b * g + c > 0) g = clamp((-b + Math.sqrt(Math.max(0, b * b - a * c))) / a, 0, g);
  return g;
}

/**
 * How many times quicker a ship called home goes round from `at` (its place from the planet's middle and its unhurried speed there): all of the hurry so far
 * (`hf`) where it is out of sight, behind the planet or past the window's right edge, and in view only as much of it as keeps the ship at `top` px/s or under.
 * Where its own pace is already over that it is not hurried at all.
 */
function hurried(o: Orbit, at: typeof here, r: number, top: number) {
  return lerp(clamp(top / Math.max(1e-6, Math.hypot(at.vx, at.vy)), 1, o.hf), o.hf, unseen(o, at, r));
}
/** How far out of sight the ship is at `at`, 0 to 1: past the window's right edge, or behind the planet. */
function unseen(o: Orbit, at: typeof here, r: number) {
  const out = smooth(clamp((o.cx + at.x - o.vw - HURRY_EDGE[0]) / (HURRY_EDGE[1] - HURRY_EDGE[0]), 0, 1));
  const hid = at.z < 0 ? smooth(clamp((0.95 - Math.hypot(at.x, at.y) / r) / 0.25, 0, 1)) : 0;
  return Math.max(out, hid);
}
/** The most of `g` of its way round that keeps the speed seen, the orbit's own (`cvx`, `cvy`) and that together, to `cap`. */
function within(o: Orbit, at: typeof here, g: number, cap: number) {
  const x = o.cvx + o.ux, y = o.cvy + o.uy, a = at.vx * at.vx + at.vy * at.vy, b = x * at.vx + y * at.vy, c = x * x + y * y - cap * cap;
  return a > 0 && a * g * g + 2 * b * g + c > 0 ? clamp((-b + Math.sqrt(Math.max(0, b * b - a * c))) / a, 0, g) : g;
}

/**
 * `h` seconds on round a planet at (x, y) of radius `r`; the orbit itself moves no faster than `top` px/s. Returns the ship's place, speed and attitude.
 * `rnd` picks the next orbit; `whirl` is how many times their resting pace the planet's moons go round at (a scroll spins it up).
 */
export function orbitMove(o: Orbit, h: number, x: number, y: number, r: number, top: number, rnd: () => number = Math.random, whirl = 1) {
  const first = o.age === 0;
  o.age += h;
  // after the planet: up to speed, along, and down again so as to stop on it
  // (held to a top speed that is seen, --rocket-seen-cap: what the swing into a new lie adds to the move is taken off what it may fly after the planet at)
  const chase = o.capped ? top - Math.hypot(o.ux, o.uy) : top;
  const ex = x - o.cx, ey = y - o.cy, d = Math.hypot(ex, ey), go = Math.min(chase, 3 * d, Math.sqrt(1.3 * PULL * d)) / Math.max(d, 1e-6);
  const dx = ex * go - o.cvx, dy = ey * go - o.cvy, dv = Math.hypot(dx, dy), pull = PULL * o.pullK * h, k = dv > pull ? pull / dv : 1, sped = Math.hypot(o.cvx, o.cvy);
  o.cvx += dx * k; o.cvy += dy * k; o.cx += o.cvx * h; o.cy += o.cvy * h;
  const chasing = Math.hypot(o.cvx, o.cvy) > sped + 0.3 * PULL * h ? 1 : 0;
  // an orbit left far behind by its planet (the page jumped) flies after it, and the ship goes round again as it comes up to it
  const off = smooth(clamp(d / Math.max(NEAR_BY, r) - 1, 0, 1));
  o.lag = first ? off : o.lag + (off - o.lag) * (1 - Math.exp(-h / LAG_T));
  if (off === 0 && o.lag < 1e-3) o.lag = 0;
  // round it goes; each time it comes into view in front of the planet is a pass
  const before = phaseOf(o);
  o.held += (o.tug - o.held) * (1 - Math.exp(-h / 0.22));
  const quick = 1 + WHIRL * Math.max(0, whirl - 1);
  o.quick += (quick - o.quick) * (1 - Math.exp(-h / (quick > o.quick ? WHIRL_UP : WHIRL_DOWN)));
  const going = o.pace * (1 + o.held) * o.quick;
  // called home it goes round quicker: that comes on gently, and in view it is no quicker than it may be seen (`top`)
  o.hf += ((o.hurry ? HURRY : 1) - o.hf) * (1 - Math.exp(-h / HURRY_T));
  if (!o.hurry && o.hf < 1.002) o.hf = 1;
  const at = orbitPoint(o, r, going, here, 1 - o.lag);
  if (o.hf > 1) { const f = hurried(o, at, r, top); at.w *= f; at.vx *= f; at.vy *= f; at.vz *= f; }
  let g = o.lag > 0 || o.quick > 1 ? share(o, at, r, top) : 1;
  // in view it is never seen faster than `top` (--rocket-seen-cap): the quick first lap and the quicker far side are for where it cannot be seen
  const hidden = o.capped ? unseen(o, at, r) : 1;
  if (hidden < 1) g = lerp(within(o, at, g, SEEN * top), g, hidden); // (a hair under: the orbit swinging into a new lie adds a little)
  o.th = (o.th + at.w * g * h) % TAU;
  const after = phaseOf(o), came = atMark(before, after);
  // the turn up over the poles is announced a little ahead of its burn, where the ship is there to be seen for it and has nothing else on; if not, it goes
  // round as it is once more (the change itself is not put off past the pass `by`, but for satellites just let out: `hold`, which keeps the two well apart)
  if (o.turn === 0 && atLead(before, after) && o.pass + 1 >= o.next && polesNext(o)) {
    if (!o.hold && o.turnK > 0 && o.pace === 1 && o.flip === 0 && d < 12 && !o.hurry && o.free && lies(o) && turnSeen(o, r)) { o.turn = 1; o.turnT = -LEAD_S; o.lead = 0; o.jets = 0; }
    else if (o.hold || (o.turnK > 0 && o.pass + 1 < o.by)) o.next = o.pass + 2;
  }
  // (a braking cue begins at a pass, and the second only at one that finds the first over and the ship nose first again)
  if (came) { o.pass++; if (o.cue < 2 && o.flip === 0) o.cue++; }
  // the passes: two to brake on, two to swing up over the poles, then a small change every one or two (if it is where it should be by then), which may be
  // put off for a pass (orbitWaits)
  const due = came && o.pass >= o.next && o.pace === 1 && d < 12 && !o.hurry;
  if (due && orbitWaits(o)) { o.waited++; o.next = o.pass + 1; } else if (due) {
    o.waited = 0;
    const pick = ([lo, hi]: readonly [number, number], now: number) => { const v = lerp(lo, hi, rnd()); return Math.abs(v - now) < 0.3 * (hi - lo) ? (now > (lo + hi) / 2 ? lo : hi) : v; };
    // (the first change up over the poles: its announcement, if it had one, becomes the turn itself, the roll carrying on from where the lead got it to)
    if (polesNext(o)) { if (o.turn === 1) { o.lead = clamp(LEAD_S + o.turnT, 0, LEAD_S); o.turn = 2; o.turnT = 0; } else o.turn = 3; }
    if (o.ax < 40) o.by = o.pass + TURN_LAPS;
    o.want = o.ax < 40 ? { ...HALFWAY } : { far: pick(POLAR.far, o.far), inc: pick(POLAR.inc, o.inc), ax: pick(POLAR.ax, o.ax) };
    o.next = o.pass + (o.want.ax < 60 || rnd() < 0.5 ? 1 : 2); o.burn = BURN;
  } else if (came && o.turn === 1) o.turn = 0; // (announced, and the change did not come: there is nothing to turn for)
  o.burn = Math.max(0, o.burn - h);
  // the turn's clock runs with the orbit (a planet spun up by a scroll takes it through sooner); called home, or with something else begun, it lets go of the
  // turn: the roll goes back and no more jets come, and the orbit swings on as any change does
  if (o.turn === 1 || o.turn === 2) {
    if (o.hurry || !o.free) { if (o.turn === 1 && o.pass + 1 < o.by) o.next = Math.max(o.next, o.pass + 2); o.turn = o.turn === 1 ? 0 : 3; }
    else { o.turnT = o.turn === 1 ? Math.min(0, o.turnT + h * o.quick) : o.turnT + h * o.quick; if (o.turnT >= TURN_S) o.turn = 3; }
  }
  // its roll: out to show the steel as the burn comes and goes, and home again as the new orbit is made; never a quick twirl, whatever cut it short
  // (a burn that comes a little late finds the roll waiting where the lead got it to)
  const rolled = o.turn === 1 || o.turn === 2 ? o.turnK * polarRoll(o.turnT * 1000, (o.turn === 1 ? LEAD_S : o.lead) * 1000) : 0;
  if (rolled !== o.bank) o.bank = slewRoll(o.bank, rolled, h * 1000);
  // (what the swing into a new lie moves it by is in none of its velocities: kept for the cap on what is seen, above)
  const held = orbitPoint(o, r, going, still, 1 - o.lag);
  swing(o, o.v, o.want, h, farFor(o.want, o.turn === 2 ? o.turnT : -1, o.close));
  // slowing down, on the first pass and again on the second: it turns tail first, holds there with the engine dark, then lights it and brakes. The burn done and
  // the flame out, it turns nose first again
  const aim = o.cue < 1 ? o.came : o.cue === 1 ? lerp(o.came, 1, FIRST_BURN) : 1;
  o.tail = !o.hurry && (o.pace > aim || (o.tail === 1 && o.thrust > 0)) ? 1 : 0;
  o.flip = clamp(o.flip + (o.tail ? h : -h) / FLIP, 0, 1);
  o.beat = o.tail && o.flip === 1 ? o.beat + h : 0;
  const braking = o.beat >= BEAT && o.pace > aim;
  // turned or turning away from its way, the engine is for braking only: not even to catch the planet up
  const lit = braking ? 1 : o.flip > 0 ? 0 : Math.max(chasing, o.burn > 0 ? smooth(clamp(o.burn / 0.4, 0, 1)) : 0);
  o.thrust += clamp(lit - o.thrust, -h / 0.35, h / (braking ? IGNITE : 0.25));
  // it slows only as fast as the flame has come up
  if (braking) o.pace = Math.max(aim, o.pace - BRAKE * o.came * o.thrust * h);
  const p = orbitPoint(o, r, going, then, 1 - o.lag), vx = o.cvx + p.vx * g, vy = o.cvy + p.vy * g, was = o.dir;
  o.z = p.z; o.vz = p.vz * g; o.dir = heading(vx, vy); o.ux = (p.x - held.x) / h; o.uy = (p.y - held.y) / h;
  // what room it has to go home from here, and how long it has wanted to
  o.sx = o.cx + p.x; o.sy = o.cy + p.y; o.room = o.hy - o.sy - homeRoom(o.hx - o.sx); o.asked = o.hurry ? o.asked + h : 0;
  // `turn` is how far the way it goes has swung round in this step, deg: the ship swings with it
  return { x: o.sx, y: o.sy, vx, vy, turn: wrap(o.dir - was), a: o.dir + 180 * smooth(o.flip) };
}

/** Down to its slow pace and nose first, with no call home: there is time now for what it unfolds, and for a visitor. */
export const orbitSettled = (o: Orbit) => o.on && o.pace === 1 && o.flip === 0 && !o.hurry && o.pass >= 2;
/**
 * The engine dark, and to stay so for `need` s: a move the hull makes on a quiet lap begins only then, or the engine would light off the way the nose points in
 * the middle of it. A change of orbit is made at the mark, when the count of passes has come to `next`: with none due at the mark ahead there is the lap, and with
 * one due there is the time to that mark (`lap`, the shortest a lap is, less `since`, both s: how long ago the ship last went up at the mark). A change
 * that will be put off at that mark (orbitWaits) is none.
 */
export const orbitCalm = (o: Orbit, since: number, need: number, lap: number) =>
  o.thrust === 0 && o.burn === 0 && (o.pass + 1 < o.next || orbitWaits(o) || lap - since >= need);
/**
 * Whether the change of orbit that is due would be put off for another pass, as things stand: the ship is wanted for something else (`put`) and has not yet
 * been left its change `waits` times in a row. Only the small changes after the turn up over the poles: never the two brakes, nor either of the two burns
 * that take it up over the poles.
 */
export const orbitWaits = (o: Orbit) => o.put && o.turn === 3 && !polesNext(o) && o.waited < o.waits;
/** A pull on it from outside: `tug` below 0 holds it back, above 0 is the dash it gets away with (it lights its engine), 0 lets it be. */
export function orbitTug(o: Orbit, tug: number) { o.tug = tug; if (tug > 0) o.burn = Math.max(o.burn, BURN); }
/** The turn up over the poles is being made, or announced: nothing else should start. */
export const orbitTurning = (o: Orbit) => o.turn === 1 || o.turn === 2;
/**
 * The turn up over the poles and the satellites keep well apart, so that a flight is remembered for one or two things: after either has been going on, the
 * other waits for this long a quiet stretch, ms (as long as the satellites wait on a later flight).
 */
export const QUIET_MS = 90000;
/** Whether the other of the two may start at `now`: `last` is when the first was last going on, on the same clock (below 0: it has not been, this flight). */
export const orbitQuiet = (last: number, now: number, quiet = QUIET_MS) => last < 0 || now - last >= quiet;
/**
 * Which of the two a flight opens with. Left to their own timing the turn would always come first and a flight nobody keeps up would end before the satellites,
 * so they take turns, flight by flight: the satellites on the first flight of a visit (or what `firstOpens` has it open with), the turn on the next, and so on (the new stack after a lost ship flies
 * the next flight). `last`: what the flight before opened with (null: there was none). `forced` (dev checks): what this one opens with whatever its turn; the
 * flights after it carry on from that.
 */
export type Opens = 'sats' | 'turn';
export const orbitOpens = (last: Opens | null, forced: Opens | null = null): Opens => forced ?? (last === 'sats' ? 'turn' : 'sats');
/**
 * Whether the turn waits for satellites that have not been yet: only on a flight that opens with them, and only until they are asked for (`asked`: from then they
 * keep the turn off themselves, orbitQuiet). Never where they cannot come at all (`can` false: no planet in 3D to let them out round, or nothing of theirs runs,
 * as under a frame-exact trace): there the turn comes when it always did.
 */
export const turnWaits = (opens: Opens | null, asked: boolean, can: boolean) => opens === 'sats' && can && !asked;
/**
 * How long in its slow orbit before the satellites are due, ms: the short wait on a flight that opens with them, or the turn would wait for them through a
 * flight that ends before they come; far longer on one that opens with the turn (they are for whoever stays on after it). `flight`: which flight of the visit
 * it is, from 1. The first keeps the short wait whatever it opens with.
 * `first` (--rocket-sats-first): on a flight that opens with its satellites they come sooner still, ahead of the ship's own gear (GEAR_WAIT_AFTER).
 */
export const SATS_WAIT = 40000, SATS_WAIT_LATER = 90000, SATS_WAIT_FIRST = 20000;
export const satsWait = (opens: Opens | null, flight: number, first = false) => (first && opens === 'sats' ? SATS_WAIT_FIRST : opens === 'sats' || flight <= 1 ? SATS_WAIT : SATS_WAIT_LATER);
/**
 * What the first flight of a page load opens with (--rocket-opens, `by`), told from what the page has anyway and nothing kept from one load to the next:
 * 0, the satellites on every load, as it was; 1, by the calendar day (`day`: a whole number that goes up by one each day, the reader's own days): the
 * satellites one day and the turn up over the poles the next; 2, by the page (`page`: a whole number that is the page's own, core/tune planetFor's hash of
 * its path): the same page always opens the same way, the front page with the satellites; 3, by the page too, but from bits of that hash that its world is
 * not read from (`draw`, core/tune pageDraw), so that every world opens either way. The flights after it take turns as they did (orbitOpens).
 */
export const firstOpens = (by: number, day: number, page: number, draw = 0): Opens =>
  (Math.abs(Math.round(by >= 2.5 ? draw : by >= 1.5 ? page : by >= 0.5 ? day : 0)) % 2 ? 'turn' : 'sats');
/**
 * How long the ship is parked in its orbit before its own gear first comes out, s: as it always was, and the longest a flight may draw (--rocket-wait-jitter).
 * A flight that opens with its satellites draws no longer than GEAR_WAIT_SATS: its gear must be in again before they come due (SATS_WAIT into the slow orbit,
 * and the gear's longest turn is some 27 s), or the hatch would come late on a flight nobody keeps up, and might not come before it is called home.
 */
export const GEAR_WAIT = 2.4, GEAR_WAIT_MOST = 12, GEAR_WAIT_SATS = 8;
/** Under --rocket-sats-first the gear of a flight that opens with its satellites waits until they are out, s. Chance has no part in it: the same on every such flight. */
export const GEAR_WAIT_AFTER = 45;
/**
 * What a flight is dealt at its liftoff: which of the two it opens with, and how long its own gear waits before it first comes out, so that the same seconds
 * do not come round on every flight. `last`, `forced`: as for orbitOpens; `first`: what the first flight of the page load opens with (firstOpens). `jitter`
 * (--rocket-wait-jitter, 0 to 1): how far the wait may go from GEAR_WAIT toward the longest (0: it is GEAR_WAIT on every flight, as it was), and `u`: the
 * flight's draw, 0 to 1. The satellites' own waits (satsWait) and the quiet stretch are not drawn: they stand as they are. `satsFirst`
 * (--rocket-sats-first): a flight that opens with its satellites puts its gear after them instead, at GEAR_WAIT_AFTER.
 */
export const flightDeal = (last: Opens | null, forced: Opens | null, first: Opens, jitter: number, u: number, satsFirst = false) => {
  const opens = forced ?? (last === null ? first : orbitOpens(last));
  return { opens, gear: satsFirst && opens === 'sats' ? GEAR_WAIT_AFTER : lerp(GEAR_WAIT, opens === 'sats' ? GEAR_WAIT_SATS : GEAR_WAIT_MOST, clamp(jitter, 0, 1) * clamp(u, 0, 1)) };
};
/**
 * The wait a flight was dealt for its first gear, s (0: none was dealt, and the gear's own dwell stands). flight/sats writes it at each liftoff; the gear
 * (rocketParts3d) reads it, and clears it once its first turn of the flight has begun: the turns after that come as they always did.
 */
export const gearFirst = { s: 0 };
/**
 * A long stay's second chapter: whether one more batch of satellites may be let out on this flight. `most` (--rocket-batches): how many batches a flight may
 * have (1: only its first, as it was; never more than BATCHES_MOST). Only after a first batch (`had`: how many this flight has had), only into an empty orbit
 * (`out`: what is still round the planet, satellites, pieces and rocks together), and only when the quiet stretch has run out since anything last went on
 * there (`last`, on the clock of `now`: the satellites and what came of them, a job of the gear's with them, or the turn up over the poles). So two batches
 * are never out at once, a batch follows the last act by a minute and a half at the least, and what is round the planet is never there for good.
 */
export const BATCHES_MOST = 3;
export const mayEncore = (most: number, had: number, out: number, last: number, now: number, quiet = QUIET_MS) =>
  had >= 1 && had < Math.min(most, BATCHES_MOST) && out === 0 && last >= 0 && now - last >= quiet;
/** Dev checks: back to the halfway orbit, to turn up over the poles again (announced) once it lies there. False where it has not settled into its orbit. */
export function orbitTurnAgain(o: Orbit) {
  if (!orbitSettled(o)) return false;
  o.want = { ...HALFWAY }; o.turn = 0; o.next = o.pass + 1; o.by = o.pass + 1 + TURN_LAPS;
  return true;
}

const probe = { far: 0, inc: 0, ax: 0, th: 0 }, probeV = { far: 0, inc: 0, ax: 0 }, there = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
/**
 * Walks on round the orbit from angle `th` at `pace`, up to a lap, and gives the longest clear view in a row, s: on the near side, and inside a window `right` px wide
 * and `bottom` px tall. No more than `most`. `now`: only the view it has from the start counts, on the orbit as it is swinging. Without it: the passes of the orbit
 * as it will lie once it has swung there, or a change on the way would pass for an orbit that is never long in view. `wait`: with `now`, the view may begin up to
 * this many seconds from the start (it is just coming into the window).
 */
function clearRun(o: Orbit, r: number, th: number, pace: number, right: number, bottom: number, most: number, step: number, now: boolean, wait = 0) {
  const from = now ? o : o.want;
  probe.far = from.far; probe.inc = from.inc; probe.ax = from.ax; probe.th = th;
  probeV.far = now ? o.v.far : 0; probeV.inc = now ? o.v.inc : 0; probeV.ax = now ? o.v.ax : 0;
  // (a run is counted between the places seen in view, so the first of them is nothing yet)
  // (`since`: seconds into the turn up over the poles, whose first pass may come in close: under way already, or begun at the mark ahead; below 0, not in it)
  let run = -step, best = 0, want = o.want, due = now && o.pass + 1 >= o.next && !orbitWaits(o), since = now && o.turn === 2 ? o.turnT : -1;
  for (let gone = 0; gone < TAU && best < most; gone += there.w * step) {
    orbitPoint(probe, r, pace, there);
    const x = o.cx + there.x, y = o.cy + there.y;
    if (there.z > 0 && x < right - EDGE && y > EDGE && y < bottom - EDGE) { run += step; best = Math.max(best, run); }
    else if (now && (run >= 0 || (wait -= step) < 0)) break;
    else run = -step;
    const before = due ? phaseOf(probe) : 0;
    probe.th += there.w * step;
    // round at the mark again it may change its orbit: looked along as swinging that way from there (which orbit over the poles is left to chance)
    if (due && atMark(before, phaseOf(probe))) { if (polesNext(o) && o.turn < 3 && o.turnK > 0) since = 0; want = o.ax < 40 ? HALFWAY : POLAR_MID; due = false; }
    swing(probe, probeV, want, step, farFor(want, since, o.close));
    if (since >= 0) since = since + step < crossing.end / 1000 ? since + step : -1;
  }
  return Math.min(best, most);
}
/** How many seconds of clear view the ship has ahead of it, counted no further than `most`: 0 when it is not in view now. */
export const orbitView = (o: Orbit, r: number, right: number, bottom: number, most: number) =>
  clearRun(o, r, o.th, o.pace * (1 + o.held) * o.quick * o.hf, right, bottom, most, AHEAD, true);
/**
 * Whether something that takes `need` s to be seen may start now: the ship stays in view that long. Where no pass of this orbit is ever so long (a small planet at
 * the window's edge) a rule of thumb for being in front, `front`, decides instead, so it still happens.
 */
export const orbitSeen = (o: Orbit, r: number, need: number, right: number, bottom: number, front: boolean) =>
  !orbitTurning(o) && (orbitView(o, r, right, bottom, need) >= need || (front && clearRun(o, r, 1.5 * Math.PI, o.pace, right, bottom, need + LAP_AHEAD, LAP_AHEAD, false) < need + LAP_AHEAD));

/**
 * Whether the turn up over the poles may be announced now: the ship is coming into the window as its roll starts (in clear view by the burn, or TURN_IN after)
 * and stays there for the turn. A planet too small for any pass that long: in front will do, as for the gear.
 */
const turnSeen = (o: Orbit, r: number) =>
  clearRun(o, r, o.th, o.pace * (1 + o.held) * o.quick, o.vw, o.vh, TURN_VIEW, AHEAD, true, LEAD_S + TURN_IN) >= TURN_VIEW ||
  (o.z > 0 && clearRun(o, r, 1.5 * Math.PI, o.pace, o.vw, o.vh, TURN_VIEW + LAP_AHEAD, LAP_AHEAD, false) < TURN_VIEW + LAP_AHEAD);

/**
 * How deep in the planet's shadow the ship is, 0 to 1, at (x, y) round a planet of radius `r`: dark as it goes behind, close in to the disc (an orbit still far from its planet has none to go behind).
 * `right`, the window's right edge, where it is known: a planet that stands at that edge sends the ship round its far side out of the window, and nobody would see it leave the
 * shadow there. So past the edge the dark lasts, and it goes as the ship comes back: from where all of it is inside (EDGE) over as far again.
 */
export const orbitShade = (o: Orbit, x: number, y: number, r: number, right = Number.POSITIVE_INFINITY) =>
  Math.max(
    smooth(clamp((-o.z / r - 0.1) / 0.8, 0, 1)) * (1 - smooth(clamp((Math.hypot(x - o.cx, y - o.cy) / r - 1.05) / 1.1, 0, 1))),
    smooth(clamp((x - right) / EDGE + 2, 0, 1)) * (1 - smooth(clamp(((right - o.cx) / r - 1.05) / 1.1, 0, 1))),
  ) * (1 - o.lag);

/** How far above the arms (px) it must be to start down: a flight home needs room to fall, flip and be caught. It waits no longer than HOME_WAIT s for that. */
export const HOME_ROOM = 110, HOME_WAIT = 9;
/** Room to fall belly first long enough to be seen before the flip, px, and how much more of it each px to the side of the pad takes; with HOME_FULL it has all a flight home uses. */
const HOME_SEEN = 150, HOME_SIDE = 0.6, HOME_FULL = 250;
/** A place this little short (px) of the most room the lap ahead has will do. */
const HOME_NEAR = 20;
/** What a flight home keeps under it for turning upright and setting down, px; from low down it is this share of the height there is, and never under FLIP_LEAST (the turn itself takes that). */
const FLIP_ROOM = 90, FLIP_SHARE = 0.5, FLIP_LEAST = 72;
/** The height kept for the flip and the set-down by a flight home that starts `room` px over the arms: the rest of the way it falls belly first. */
export const flipRoom = (room: number) => clamp(FLIP_SHARE * room, FLIP_LEAST, FLIP_ROOM);
/** The height over the arms a flight home wants from `dx` px to the side of them: enough to be seen falling belly first while it also comes across. Never less than HOME_ROOM. */
export const homeRoom = (dx: number) => clamp(HOME_SEEN + HOME_SIDE * Math.abs(dx), HOME_ROOM, HOME_FULL);
const canLeave = (z: number, x: number, cx: number, r: number, right: number) => (z > 0 || x < cx - 1.4 * r) && x < right - 24;
/** (--rocket-home-over) How near the window's right edge, px, a flight home may leave from over the top of the far side, still going out. */
const OVER_NEAR = 40;
/**
 * Called home at the window's right edge, over the planet and still going out (--rocket-home-over): the way round to where it may leave from takes it out of sight
 * for up to a second and takes some 3.5 s, so it leaves from where it is. Only within OVER_NEAR of the edge, where the quarter lap ahead does go out of the
 * window, with the ship clear above the planet and room under it to fall and turn upright.
 */
export function orbitLeavesOver(o: Orbit, x: number, y: number, vx: number, r: number, right: number) {
  if (!(vx > 0) || x > right || x < right - OVER_NEAR || y > o.cy - r - orbitTall(r, o.z) / 2 || o.hy - y < homeRoom(o.hx - x)) return false;
  probe.far = o.far; probe.inc = o.inc; probe.ax = o.ax;
  for (let i = 1; i <= 18; i++) {
    probe.th = o.th + (i * TAU) / 72;
    orbitPoint(probe, r, 1, there);
    if (o.cx + there.x > right + 8) return true;
  }
  return false;
}
/**
 * It can leave for home from here: on the near side or well out to the left, in view and clear of the window's edge at `right`, and with room enough over the
 * arms for where it is (homeRoom). Short of room it lets the place go by for a better one further round, if the lap has one, but waits no longer than HOME_WAIT s.
 */
export function orbitLeaves(o: Orbit, x: number, r: number, right: number) {
  if (!canLeave(o.z, x, o.cx, r, right)) return false;
  if (o.room >= 0 || o.asked >= HOME_WAIT) return true;
  // the most room any place it could leave from has, once round from here
  probe.far = o.far; probe.inc = o.inc; probe.ax = o.ax;
  let best = Number.NEGATIVE_INFINITY;
  for (let i = 1; i <= 72; i++) {
    probe.th = o.th + (i * TAU) / 72;
    orbitPoint(probe, r, 1, there);
    if (canLeave(there.z, o.cx + there.x, o.cx, r, right)) best = Math.max(best, o.hy - o.cy - there.y - homeRoom(o.hx - o.cx - there.x));
  }
  return o.room >= best - HOME_NEAR;
}

/** How tall the ship looks there, px, round a planet of radius `r`: with the planet's size but less so, bigger on the near side. */
export const orbitTall = (r: number, z = orbitJoin(r).z) => 4.1 * Math.sqrt(Math.max(r, 1)) * (1 + 0.2 * clamp(z / (2 * Math.max(r, 1)), -1, 1));

/** The lies it is in, or swings through on its way up over the poles, for `orbitDrop`: its turn on the screen and its tip toward us, end to end. */
const DROP_AX = [FIRST.ax, HALFWAY.ax, 66, 78, POLAR.ax[0], 90, 96, POLAR.ax[1]], DROP_INC = [FIRST.inc, HALFWAY.inc, POLAR.inc[0], POLAR_MID.inc, POLAR.inc[1]];
const dropLie = { far: 0, inc: 0, ax: 0, th: 0 }, dropAt = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
/**
 * How far below the middle of a planet of radius `r` the ship comes on the lowest of its orbits, px: the lowest point of any of them (their longest far end),
 * and under that half the ship's own length as it looks there (it stands upright to let its satellites out, wherever it is). Looked for, not worked out: a
 * few thousand points, so it is asked when the window is laid out and never in a frame.
 */
export function orbitDrop(r: number) {
  let most = 0;
  dropLie.far = Math.max(FIRST.far, HALFWAY.far, POLAR.far[1]);
  for (const ax of DROP_AX) for (const inc of DROP_INC) {
    dropLie.ax = ax; dropLie.inc = inc;
    for (let i = 0; i < 96; i++) {
      dropLie.th = (i * TAU) / 96;
      orbitPoint(dropLie, r, 1, dropAt);
      most = Math.max(most, dropAt.y + orbitTall(r, dropAt.z) / 2);
    }
  }
  return most;
}
/**
 * The lowest the middle of a planet of radius `r` may stand for the ship to stay out of the corner button on every orbit, window px: `floor` is the button's
 * top edge and `clear` the room kept over it. The planet's track ends there if that is higher than where the planet itself would stop (ScrollTarget).
 */
export const orbitRests = (floor: number, r: number, clear: number) => floor - clear - orbitDrop(r);
