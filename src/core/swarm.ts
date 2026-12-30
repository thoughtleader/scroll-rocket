/**
 * The satellites the ship lets out round the planet, the rocks that come for them, and what is left of them all. The train shares one ellipse
 * (core/orbit orbitPoint), each a fixed time behind the next. A rock is pulled in along a curve that ends on a satellite, coming onto its orbit,
 * and both come apart. A blown one comes apart into pieces that stay in orbit, each at its own pace; a piece that meets a satellite takes that
 * one apart too (a chain reaction), one that meets a moon is gone and says which moon, one that meets the ship (when it is given) says so, and
 * in a while they have all burnt away. Fixed pools, nothing allocated in a step. Pure: px and seconds from the planet's middle, y down, z toward
 * the viewer.
 */
import { orbitPoint } from './orbit';

export const SATS = 10, PIECES = 96, ROCKS = 2;
/** In what stepSwarm returns: a piece has met the ship (the bits under it are the moons). */
export const SHIP = 4;
/** How many pieces a satellite comes apart into, and how long one lasts, s: this and up to as much again as the second. */
const PER = 8, LIFE = 40, LIFE_MORE = 20;
/** A piece this near (px) takes a satellite apart, once both are this old, s: the burst opens before the next one goes. */
const HIT = 4, ARM = 0.45;
/** A rock this near (px) a satellite's middle has struck it. */
const ROCK_HIT = 9;
/** How many pieces the ship comes apart into, and how long a piece sent after it takes to reach it, s. */
const WRECK = 22, HUNT = 2.6;
/** A satellite let out falls back to its place at no more than this share of the pace, and this share of what is left of the way a second. */
const FALL = 0.7, FALL_EASE = 0.45;
/** How quickly a lie eases into the one it is making for, 1/s, and how stiffly the offset from it springs back, 1/s: let out, and blown apart. */
const EASE = 0.6, LET = 1.2, BLOWN = 2.2;
const TAU = 2 * Math.PI, BURSTS = 8;

export type Lie = { far: number; inc: number; ax: number; th: number };
export type Body = Lie & {
  live: boolean;
  /** How many times the slow pace it goes round at. */
  pace: number;
  /** The lie and pace it is making for. */
  wfar: number; winc: number; wax: number; wpace: number;
  /** How far off its ellipse it still is, the speed of that, and how stiffly it springs back. */
  ox: number; oy: number; oz: number; vx: number; vy: number; vz: number; k: number;
  /** Where it is, from the planet's middle. */
  x: number; y: number; z: number;
  /** Seconds since it was made, seconds it lasts, and how far it has turned over, rad. */
  age: number; life: number; turn: number; rate: number;
  /** Seconds it has still to fall behind, to its place in the train. */
  lag: number;
  /** A piece's: of a satellite or the ship (0) or of a rock (1), and how big. */
  kind: 0 | 1; size: number;
};
export type Rock = Point & {
  live: boolean;
  /** Where it came in (or turned to another), how long it has been on its way and how long that takes, s. */
  fx: number; fy: number; fz: number; t: number; dur: number;
  /** The satellite it is making for, its orbit as last seen, and how wide it comes round, planet radii. */
  prey: number; like: Body; sweep: number;
  age: number; turn: number; rate: number;
};
export type Point = { x: number; y: number; z: number };
/** Something round that takes what runs into it: a moon, or the cloud of one that has been blown up. Radius 0: not there. */
export type Obstacle = Point & { r: number };
export type Burst = Point & { age: number; size: number };
export type Swarm = {
  sats: Body[]; pieces: Body[]; rocks: Rock[]; bursts: Burst[]; next: number;
  /** The piece sent after the ship (-1: none), and how long it has been on its way, s. */
  hunter: number; hunt: number;
  /** The planet's radius at the last step, px. */
  r: number; rnd: () => number;
};

const body = (): Body => ({ live: false, far: 2, inc: 30, ax: 30, th: 0, pace: 1, wfar: 2, winc: 30, wax: 30, wpace: 1, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, k: LET, x: 0, y: 0, z: 0, age: 0, life: Infinity, turn: 0, rate: 0, lag: 0, kind: 0, size: 1 });
const rock = (): Rock => ({ live: false, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, t: 0, dur: 1, prey: 0, like: body(), sweep: 1.6, age: 0, turn: 0, rate: 0 });

export const createSwarm = (rnd: () => number = Math.random): Swarm => ({
  sats: Array.from({ length: SATS }, body), pieces: Array.from({ length: PIECES }, body),
  rocks: Array.from({ length: ROCKS }, rock),
  bursts: Array.from({ length: BURSTS }, () => ({ x: 0, y: 0, z: 0, age: Infinity, size: 1 })), next: 0, hunter: -1, hunt: 0, r: 1, rnd,
});

export function clearSwarm(sw: Swarm) {
  for (const b of sw.sats) b.live = false;
  for (const b of sw.pieces) b.live = false;
  for (const b of sw.rocks) b.live = false;
  for (const b of sw.bursts) b.age = Infinity;
  sw.hunter = -1;
}
export const swarmBusy = (sw: Swarm) => sw.sats.some((b) => b.live) || sw.pieces.some((b) => b.live) || sw.rocks.some((b) => b.live);

/** Scratch for orbitPoint and for a body to work on, so that a step makes nothing. */
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
const SCRATCH = body();
const spread = (sw: Swarm, by: number) => (sw.rnd() * 2 - 1) * by;

/**
 * Let one out at `from`, thrown at (vx, vy), onto the orbit `lie` (its `th`: where the ship is on it): it settles onto that and then falls `lag`
 * seconds behind, to its place in the train. Returns its place in the list, -1 with all ten out.
 */
export function launch(sw: Swarm, lie: Lie, from: Point, r: number, lag = 0, vx = 0, vy = 0) {
  const i = sw.sats.findIndex((b) => !b.live);
  if (i < 0) return -1;
  const b = sw.sats[i];
  b.live = true; b.age = 0; b.life = Infinity; b.k = LET; b.lag = lag;
  b.far = b.wfar = lie.far; b.inc = b.winc = lie.inc; b.ax = b.wax = lie.ax; b.th = lie.th; b.pace = b.wpace = 1;
  orbitPoint(b, r, b.pace, P);
  b.ox = from.x - P.x; b.oy = from.y - P.y; b.oz = from.z - P.z; b.vx = vx; b.vy = vy; b.vz = 0;
  b.x = from.x; b.y = from.y; b.z = from.z;
  b.turn = sw.rnd() * TAU; b.rate = 0.7 + sw.rnd() * 0.8;
  sw.r = r;
  return i;
}

/** A free piece, or with all of them out the oldest. */
function spare(sw: Swarm) {
  let old = sw.pieces[0];
  for (const p of sw.pieces) { if (!p.live) return p; if (p.age > old.age) old = p; }
  return old;
}

function flash(sw: Swarm, at: Point, size: number) {
  const f = sw.bursts[sw.next++ % BURSTS];
  f.x = at.x; f.y = at.y; f.z = at.z; f.age = 0; f.size = size;
}

/** `n` pieces out of `at`, going on round as `s` did, with a flash of size `big`. */
function burst(sw: Swarm, at: Point, s: Body, n: number, kind: 0 | 1, size: number, big: number) {
  flash(sw, at, big);
  orbitPoint(s, sw.r, s.pace, P);
  const x = P.x, y = P.y, z = P.z;
  for (let j = 0; j < n; j++) {
    const p = spare(sw);
    if (sw.pieces[sw.hunter] === p) sw.hunter = -1;
    p.live = true; p.age = 0; p.life = LIFE + sw.rnd() * LIFE_MORE; p.k = BLOWN; p.lag = 0; p.kind = kind; p.size = size;
    p.far = s.far; p.inc = s.inc; p.ax = s.ax; p.th = s.th; p.pace = s.pace;
    // Half run ahead and half fall behind, or they would stay a clump and never reach another satellite.
    p.wpace = s.pace * (j % 2 ? 1.12 + sw.rnd() * 0.7 : 0.88 - sw.rnd() * 0.33);
    p.wfar = s.wfar + spread(sw, 0.35); p.winc = s.winc + spread(sw, 12); p.wax = s.wax + spread(sw, 15);
    p.ox = at.x - x; p.oy = at.y - y; p.oz = at.z - z;
    // and a shove out of the blast, every which way
    const a = ((j + sw.rnd()) / n) * TAU, up = spread(sw, 1), flat = Math.sqrt(1 - up * up), v = (25 + sw.rnd() * 45) * Math.sqrt(big);
    p.vx = Math.cos(a) * flat * v; p.vy = Math.sin(a) * flat * v; p.vz = up * v;
    p.x = at.x; p.y = at.y; p.z = at.z;
    p.turn = sw.rnd() * TAU; p.rate = 3 + sw.rnd() * 7;
  }
}

/** Blow satellite `i` apart. False if it is not there. */
export function blow(sw: Swarm, i: number) {
  const s = sw.sats[i];
  if (!s?.live) return false;
  s.live = false;
  burst(sw, s, s, PER, 0, 1, 1);
  return true;
}

/** The ship, at `at` on the orbit `lie`, comes apart. */
export function wreck(sw: Swarm, at: Point, lie: Lie) {
  SCRATCH.far = SCRATCH.wfar = lie.far; SCRATCH.inc = SCRATCH.winc = lie.inc; SCRATCH.ax = SCRATCH.wax = lie.ax; SCRATCH.th = lie.th; SCRATCH.pace = 1;
  sw.hunter = -1;
  burst(sw, at, SCRATCH, WRECK, 0, 1.7, 2.6);
}

/** A rock comes in at `from` and is on satellite `i` in `dur` seconds. False with no such satellite or no rock free. */
export function throwRock(sw: Swarm, from: Point, i: number, dur: number) {
  const k = sw.rocks.find((o) => !o.live), s = sw.sats[i];
  if (!k || !s?.live) return false;
  k.live = true; k.age = 0; k.t = 0; k.dur = dur; k.prey = i; k.sweep = 1.6; Object.assign(k.like, s);
  k.x = k.fx = from.x; k.y = k.fy = from.y; k.z = k.fz = from.z;
  k.turn = sw.rnd() * TAU; k.rate = 0.9 + sw.rnd() * 0.9;
  return true;
}

/** Where satellite `i` will be `secs` on, if nothing happens to it. */
export function ahead(sw: Swarm, i: number, secs: number, out: Point) {
  const b = Object.assign(SCRATCH, sw.sats[i]);
  for (let t = 0; t < secs; t += 1 / 30) move(b, 1 / 30, sw.r);
  out.x = b.x; out.y = b.y; out.z = b.z;
  return out;
}

/** Send the piece nearest `mark` after it. False with none that would last the way. */
export function hunt(sw: Swarm, mark: Point) {
  let near = Infinity;
  sw.hunter = -1; sw.hunt = 0;
  for (let i = 0; i < sw.pieces.length; i++) {
    const p = sw.pieces[i];
    if (!p.live || p.age < ARM || p.life - p.age < HUNT + 1) continue;
    const d = Math.hypot(p.x - mark.x, p.y - mark.y, p.z - mark.z);
    if (d < near) { near = d; sw.hunter = i; }
  }
  return sw.hunter >= 0;
}

function move(b: Body, h: number, r: number) {
  b.age += h; b.turn += b.rate * h;
  const e = 1 - Math.exp(-EASE * h);
  b.far += (b.wfar - b.far) * e; b.inc += (b.winc - b.inc) * e; b.ax += (b.wax - b.ax) * e; b.pace += (b.wpace - b.pace) * e;
  orbitPoint(b, r, b.pace, P);
  const back = b.lag > 0 ? h * Math.min(FALL, FALL_EASE * b.lag) : 0;
  b.lag -= back;
  b.th = (b.th + P.w * (h - back)) % TAU;
  const k = b.k * b.k, c = 2 * b.k;
  b.vx -= (k * b.ox + c * b.vx) * h; b.vy -= (k * b.oy + c * b.vy) * h; b.vz -= (k * b.oz + c * b.vz) * h;
  b.ox += b.vx * h; b.oy += b.vy * h; b.oz += b.vz * h;
  orbitPoint(b, r, b.pace, P);
  b.x = P.x + b.ox; b.y = P.y + b.oy; b.z = P.z + b.oz;
}

const within = (a: Point, b: Point, d: number) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return x * x + y * y + z * z < d * d; };

function moveRock(sw: Swarm, k: Rock, h: number) {
  k.age += h; k.t += h; k.turn += k.rate * h;
  if (!sw.sats[k.prey].live) {
    // its satellite is gone: it turns, from where it is, to another
    const j = sw.sats.findIndex((s) => s.live);
    if (j >= 0) { k.prey = j; k.fx = k.x; k.fy = k.y; k.fz = k.z; k.t = h; k.dur = 2.4; k.sweep = 0.4; }
  }
  const s = sw.sats[k.prey];
  if (s.live) Object.assign(k.like, s);
  const t = k.like;
  orbitPoint(t, sw.r, 1, P);
  // it comes round onto the orbit from behind: the curve's far handle lies back along the way its satellite is going
  const back = (k.sweep * sw.r) / (Math.hypot(P.vx, P.vy, P.vz) || 1), u = Math.min(1, k.t / k.dur), e = u * u * (1.6 - 0.6 * u);
  const a = (1 - e) * (1 - e), b = 2 * e * (1 - e), c = e * e;
  k.x = a * k.fx + b * (t.x - P.vx * back) + c * t.x;
  k.y = a * k.fy + b * (t.y - P.vy * back) + c * t.y;
  k.z = a * k.fz + b * (t.z - P.vz * back) + c * t.z;
  for (let i = 0; i < SATS; i++) {
    const hit = sw.sats[i];
    if (!hit.live || hit.age < ARM || !within(k, hit, ROCK_HIT)) continue;
    Object.assign(k.like, hit);
    blow(sw, i);
    k.live = false;
    break;
  }
  if (u >= 1) k.live = false;
  if (!k.live) burst(sw, k, k.like, PER, 1, 1.6, 1.3);
}

/**
 * `h` seconds on round a planet of radius `r`. Returns the moons that pieces have run into, a bit each, and SHIP if one has run into `ship`
 * (leave it out and they pass it by).
 */
export function stepSwarm(sw: Swarm, h: number, r: number, moons: readonly Obstacle[] = [], clouds: readonly Obstacle[] = [], ship: Obstacle | null = null) {
  sw.r = r;
  let struck = 0;
  for (const f of sw.bursts) f.age += h;
  for (let i = 0; i < SATS; i++) {
    const s = sw.sats[i];
    if (!s.live) continue;
    move(s, h, r);
    for (const c of clouds) if (c.r > 0 && within(s, c, c.r)) { blow(sw, i); break; }
  }
  for (const k of sw.rocks) if (k.live) moveRock(sw, k, h);
  if (sw.hunter >= 0) { if (!ship || !sw.pieces[sw.hunter].live) sw.hunter = -1; else sw.hunt += h; }
  for (let n = 0; n < PIECES; n++) {
    const p = sw.pieces[n];
    if (!p.live) continue;
    move(p, h, r);
    if (p.age >= p.life) { p.live = false; continue; }
    if (p.age < ARM) continue;
    const after = n === sw.hunter && !!ship;
    if (after) {
      const u = Math.min(1, sw.hunt / HUNT), k = u * u * (3 - 2 * u);
      p.x += (ship.x - p.x) * k; p.y += (ship.y - p.y) * k; p.z += (ship.z - p.z) * k;
    }
    if (ship && !(struck & SHIP) && within(p, ship, ship.r)) { p.live = false; struck |= SHIP; continue; }
    if (after) continue;
    for (let i = 0; i < SATS; i++) {
      const s = sw.sats[i];
      if (!s.live || s.age < ARM || !within(p, s, HIT)) continue;
      p.live = false; blow(sw, i);
      break;
    }
    if (!p.live) continue;
    for (let m = 0; m < moons.length; m++) if (moons[m].r > 0 && within(p, moons[m], moons[m].r + 1.5)) { p.live = false; struck |= 1 << m; break; }
  }
  return struck;
}
