/**
 * The ship in orbit of the planet. A long ellipse with the planet at one end, as Kepler has it: far out it all but hangs, close in it whips round. The far end
 * lies on our side, over the page, and the near end behind the planet and past the window's edge, so nearly all of the time it is in sight. It comes in
 * at speed at the left, up of the middle, and goes round behind; coming round in front it turns tail first on its thrusters, holds there a moment with its engine
 * dark, lights it and brakes, and turns nose first again; it does that once more a lap later, and is in its slow orbit. Two burns on the next laps swing that up
 * over the planet's poles; after those it lights up now and then for a small change.
 * When the planet moves (the page is scrolled) the whole orbit follows it, at the ship's own pace. Pure: px and seconds, y down, z toward the viewer.
 */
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
const MARK = -0.95, BURN = 1.9;
/** Coming in: how many times the slow pace at most and the speed (px/s) that may be, the share of it the engine takes off a second, how much of it goes on the first burn, and seconds to turn end for end. */
const FAST = 3.4, FAST_PX = 175, BRAKE = 0.32, FIRST_BURN = 0.45, FLIP = 0.9;
/** Turned round, it holds tail first this long with the engine dark, and the braking burn then takes this long to come up to full, s. */
const BEAT = 0.45, IGNITE = 0.35;
/** How much quicker it goes round when it wants to go home. */
const HURRY = 2.6;
/** A planet spun up by a scroll carries it round quicker: this share of what the moons gain, coming on and going off over these seconds. */
const WHIRL = 0.45, WHIRL_UP = 0.7, WHIRL_DOWN = 1.6;
/** How hard the orbit is pulled after the planet, px/s2, and how quickly it swings into a new lie, 1/s. */
const PULL = 190, SWING = 1.5;
/** An orbit this near its planet, px (or a planet's radius, if that is more), goes on as it is; from twice as far the ship flies after the planet and does not go round. That comes on and goes off over LAG_T s. */
const NEAR_BY = 40, LAG_T = 0.3;
/** What the ship may go faster by, for a scroll's push or an orbit catching its planet up, than it would on a still orbit (or than the orbit's own top speed, if that is more): this share of that top speed. */
const SPARE = 0.12;
/** A clear view keeps this far inside the window's edges, px; the way ahead is looked along in steps this long, s, and a whole lap, to see how long a pass can be, in longer ones. */
const EDGE = 24, AHEAD = 0.1, LAP_AHEAD = 0.2;
/** The clear view it takes to see the gear open (the hatch 1.3 s, then 2.2 s out) and satellites leave (upright, the hatch, the first one), s. */
export const GEAR_VIEW = 3.5, SATS_VIEW = 4.5;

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
  /** Something has hold of it, or it is getting away: this much off or on its pace (`tug` is where that is heading). */
  held: number; tug: number;
  /** How many times its own pace the planet's spin has it going at (1 with the page still). */
  quick: number;
  /** How far the orbit still is from its planet, 0 (there) to 1 (a long way off: the ship flies after it and does not go round), and how many of its two braking cues it has begun. */
  lag: number; cue: number;
  /** Home: the pad's x and the height it is caught at (none known: any height will do). The ship's place at the last step, how much more room than it needs it has there to go home (px), and seconds it has wanted to. */
  hx: number; hy: number; sx: number; sy: number; room: number; asked: number;
};
/** Nobody touching the page sends it home after a while; round a planet it stays this many times as long, or it would never see its orbit over the poles. */
export const ORBIT_STAYS = 2.5;
/** Once round at the slow pace, s. */
export const ORBIT_LAP = LAP;

export const createOrbit = (): Orbit => ({
  on: false, th: JOIN, pass: 0, ...FIRST, want: { ...FIRST }, v: { far: 0, inc: 0, ax: 0 }, cx: 0, cy: 0, cvx: 0, cvy: 0, burn: 0, next: 3, thrust: 0, z: 0, vz: 0, age: 0,
  pace: 1, came: 1, flip: 0, tail: 0, dir: 0, beat: 0, hurry: false, held: 0, tug: 0, quick: 1, lag: 0, cue: 0,
  hx: 0, hy: Number.POSITIVE_INFINITY, sx: 0, sy: 0, room: Number.POSITIVE_INFINITY, asked: 0,
});

const LIE = ['far', 'inc', 'ax'] as const;
/** A step of the orbit swinging into a new lie: `at` and its speed `v`, toward `want`. */
function swing(at: Lie, v: Lie, want: Lie, h: number) {
  for (const q of LIE) { v[q] += (SWING * SWING * (want[q] - at[q]) - 2 * SWING * v[q]) * h; at[q] += v[q] * h; }
}

/** The angle of the far end: the point of the orbit farthest to the left, as it lies. */
const farEnd = (o: Lie) => Math.atan2(Math.sin(o.inc * DEG) * Math.sin(o.ax * DEG), -Math.cos(o.ax * DEG));
/** How far round it is from the far end, rad: it comes to the mark in front of the planet as this passes MARK. */
const phaseOf = (o: Lie & { th: number }) => wrap((o.th - farEnd(o)) / DEG) * DEG;
const atMark = (before: number, after: number) => before < MARK && after >= MARK && before > MARK - 1;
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

const here = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 }, then = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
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
 * `h` seconds on round a planet at (x, y) of radius `r`; the orbit itself moves no faster than `top` px/s. Returns the ship's place, speed and attitude.
 * `rnd` picks the next orbit; `whirl` is how many times their resting pace the planet's moons go round at (a scroll spins it up).
 */
export function orbitMove(o: Orbit, h: number, x: number, y: number, r: number, top: number, rnd: () => number = Math.random, whirl = 1) {
  const first = o.age === 0;
  o.age += h;
  // after the planet: up to speed, along, and down again so as to stop on it
  const ex = x - o.cx, ey = y - o.cy, d = Math.hypot(ex, ey), go = Math.min(top, 3 * d, Math.sqrt(1.3 * PULL * d)) / Math.max(d, 1e-6);
  const dx = ex * go - o.cvx, dy = ey * go - o.cvy, dv = Math.hypot(dx, dy), k = dv > PULL * h ? (PULL * h) / dv : 1, sped = Math.hypot(o.cvx, o.cvy);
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
  const at = orbitPoint(o, r, going * (o.hurry ? HURRY : 1), here, 1 - o.lag), g = o.lag > 0 || o.quick > 1 ? share(o, at, r, top) : 1;
  o.th = (o.th + at.w * g * h) % TAU;
  const came = atMark(before, phaseOf(o));
  // (a braking cue begins at a pass, and the second only at one that finds the first over and the ship nose first again)
  if (came) { o.pass++; if (o.cue < 2 && o.flip === 0) o.cue++; }
  // the passes: two to brake on, two to swing up over the poles, then a small change every one or two (if it is where it should be by then)
  if (came && o.pass >= o.next && o.pace === 1 && d < 12 && !o.hurry) {
    const pick = ([lo, hi]: readonly [number, number], now: number) => { const v = lerp(lo, hi, rnd()); return Math.abs(v - now) < 0.3 * (hi - lo) ? (now > (lo + hi) / 2 ? lo : hi) : v; };
    o.want = o.ax < 40 ? { ...HALFWAY } : { far: pick(POLAR.far, o.far), inc: pick(POLAR.inc, o.inc), ax: pick(POLAR.ax, o.ax) };
    o.next = o.pass + (o.want.ax < 60 || rnd() < 0.5 ? 1 : 2); o.burn = BURN;
  }
  o.burn = Math.max(0, o.burn - h);
  swing(o, o.v, o.want, h);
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
  o.z = p.z; o.vz = p.vz * g; o.dir = heading(vx, vy);
  // what room it has to go home from here, and how long it has wanted to
  o.sx = o.cx + p.x; o.sy = o.cy + p.y; o.room = o.hy - o.sy - homeRoom(o.hx - o.sx); o.asked = o.hurry ? o.asked + h : 0;
  // `turn` is how far the way it goes has swung round in this step, deg: the ship swings with it
  return { x: o.sx, y: o.sy, vx, vy, turn: wrap(o.dir - was), a: o.dir + 180 * smooth(o.flip) };
}

/** Down to its slow pace and nose first, with no call home: there is time now for what it unfolds, and for a visitor. */
export const orbitSettled = (o: Orbit) => o.on && o.pace === 1 && o.flip === 0 && !o.hurry && o.pass >= 2;
/** A pull on it from outside: `tug` below 0 holds it back, above 0 is the dash it gets away with (it lights its engine), 0 lets it be. */
export function orbitTug(o: Orbit, tug: number) { o.tug = tug; if (tug > 0) o.burn = Math.max(o.burn, BURN); }

const probe = { far: 0, inc: 0, ax: 0, th: 0 }, probeV = { far: 0, inc: 0, ax: 0 }, there = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
/**
 * Walks on round the orbit from angle `th` at `pace`, up to a lap, and gives the longest clear view in a row, s: on the near side, and inside a window `right` px wide
 * and `bottom` px tall. No more than `most`. `now`: only the view it has from the start counts, on the orbit as it is swinging. Without it: the passes of the orbit
 * as it will lie once it has swung there, or a change on the way would pass for an orbit that is never long in view.
 */
function clearRun(o: Orbit, r: number, th: number, pace: number, right: number, bottom: number, most: number, step: number, now: boolean) {
  const from = now ? o : o.want;
  probe.far = from.far; probe.inc = from.inc; probe.ax = from.ax; probe.th = th;
  probeV.far = now ? o.v.far : 0; probeV.inc = now ? o.v.inc : 0; probeV.ax = now ? o.v.ax : 0;
  // (a run is counted between the places seen in view, so the first of them is nothing yet)
  let run = -step, best = 0, want = o.want, due = now && o.pass + 1 >= o.next;
  for (let gone = 0; gone < TAU && best < most; gone += there.w * step) {
    orbitPoint(probe, r, pace, there);
    const x = o.cx + there.x, y = o.cy + there.y;
    if (there.z > 0 && x < right - EDGE && y > EDGE && y < bottom - EDGE) { run += step; best = Math.max(best, run); }
    else if (now) break;
    else run = -step;
    const before = due ? phaseOf(probe) : 0;
    probe.th += there.w * step;
    // round at the mark again it may change its orbit: looked along as swinging that way from there (which orbit over the poles is left to chance)
    if (due && atMark(before, phaseOf(probe))) { want = o.ax < 40 ? HALFWAY : POLAR_MID; due = false; }
    swing(probe, probeV, want, step);
  }
  return Math.min(best, most);
}
/** How many seconds of clear view the ship has ahead of it, counted no further than `most`: 0 when it is not in view now. */
export const orbitView = (o: Orbit, r: number, right: number, bottom: number, most: number) =>
  clearRun(o, r, o.th, o.pace * (1 + o.held) * o.quick * (o.hurry ? HURRY : 1), right, bottom, most, AHEAD, true);
/**
 * Whether something that takes `need` s to be seen may start now: the ship stays in view that long. Where no pass of this orbit is ever so long (a small planet at
 * the window's edge) a rule of thumb for being in front, `front`, decides instead, so it still happens.
 */
export const orbitSeen = (o: Orbit, r: number, need: number, right: number, bottom: number, front: boolean) =>
  orbitView(o, r, right, bottom, need) >= need || (front && clearRun(o, r, 1.5 * Math.PI, o.pace, right, bottom, need + LAP_AHEAD, LAP_AHEAD, false) < need + LAP_AHEAD);

/** How deep in the planet's shadow the ship is, 0 to 1, at (x, y) round a planet of radius `r`: dark as it goes behind, close in to the disc (an orbit still far from its planet has none to go behind). */
export const orbitShade = (o: Orbit, x: number, y: number, r: number) =>
  smooth(clamp((-o.z / r - 0.1) / 0.8, 0, 1)) * (1 - smooth(clamp((Math.hypot(x - o.cx, y - o.cy) / r - 1.05) / 1.1, 0, 1))) * (1 - o.lag);

/** How far above the arms (px) it must be to start down: a flight home needs room to fall, flip and be caught. It waits no longer than HOME_WAIT s for that. */
export const HOME_ROOM = 110, HOME_WAIT = 9;
/** Room to fall belly first long enough to be seen before the flip, px, and how much more of it each px to the side of the pad takes; with HOME_FULL it has all a flight home uses. */
const HOME_SEEN = 150, HOME_SIDE = 0.6, HOME_FULL = 250;
/** A place this little short (px) of the most room the lap ahead has will do. */
const HOME_NEAR = 20;
/** The height over the arms a flight home wants from `dx` px to the side of them: enough to be seen falling belly first while it also comes across. Never less than HOME_ROOM. */
export const homeRoom = (dx: number) => clamp(HOME_SEEN + HOME_SIDE * Math.abs(dx), HOME_ROOM, HOME_FULL);
const canLeave = (z: number, x: number, cx: number, r: number, right: number) => (z > 0 || x < cx - 1.4 * r) && x < right - 24;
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
