/**
 * The satellites the ship lets out round the planet, the rocks that come for them, and what is left of them all. The train shares one ellipse
 * (core/orbit orbitPoint), each a fixed time behind the next. A rock is pulled in along a curve that ends on a satellite, coming onto its orbit,
 * and both come apart. A blown one comes apart into pieces that stay in orbit, each at its own pace; a piece that meets a satellite takes that
 * one apart too (a chain reaction), one that meets a moon is gone and says which moon, one that meets the ship (when it is given) says so, and
 * in a while they have all burnt away. Fixed pools, nothing allocated in a step. Pure: px and seconds from the planet's middle, y down, z toward
 * the viewer.
 * A piece sent after the ship comes one of two ways. Straight onto it, wherever it goes: that one always strikes. Or round to the line of its hull and then
 * down it, held from there to a way through the place the ship was to be (assets/dodge): a ship that steps far enough to the side is passed, one that does
 * not is struck, and nothing but the two meeting decides which.
 * The piece sent straight onto it can be given a time to be seen coming in (`eta`): it is then taken from far enough off, flies in from its own place to the
 * hull in just that time, and until it is there no other piece can strike the ship. With no such time it comes as it always did: the nearest piece, and
 * whichever piece is first within the ship's reach strikes.
 * That piece can be asked to be one a reader sees (`Fair`): big enough as it is drawn, and on a way of its own, to the place the ship will be when its time is
 * up, at a pace no piece would not have. Then it is the piece itself that is seen to close most of the way between the two, not the ship flying onto it.
 * Where no piece is fit for that none is sent, and `held` says a piece would have gone as it always did.
 */
import { committedAxis, debrisAt, dodge } from '../assets/dodge';
import { SHARD_REACH, reachOf } from './keepout';
import { orbitPoint } from './orbit';
import { fragments, satellitePieces, shipPieces } from '../assets/wreckage';

export const SATS = 10, PIECES = 96, ROCKS = 2;
/** In what stepSwarm returns: a piece has met the ship (the bits under it are the moons). */
export const SHIP = 4;
/** And there: the piece held to a way past the ship has gone by, and is let go. */
export const PAST = 8;
/** How many pieces a satellite comes apart into, and how long one lasts, s: this and up to as much again as the second. */
const PER = 8, LIFE = 40, LIFE_MORE = 20;
/** A piece this near (px) takes a satellite apart, once both are this old, s: the burst opens before the next one goes. */
const HIT = 4, ARM = 0.45;
/** A rock this near (px) a satellite's middle has struck it. */
const ROCK_HIT = 9;
/** How many pieces the ship comes apart into, and how long a piece sent after it takes to reach it, s. */
const WRECK = 22;
export const HUNT = 2.6;
/** A satellite let out falls back to its place at no more than this share of the pace, and this share of what is left of the way a second. */
const FALL = 0.7, FALL_EASE = 0.45;
/** How quickly a lie eases into the one it is making for, 1/s, and how stiffly the offset from it springs back, 1/s: let out, and blown apart. */
const EASE = 0.6, LET = 1.2, BLOWN = 2.2;
const TAU = 2 * Math.PI, BURSTS = 8;
/** A piece that is to come down the ship's hull must last the way there, the pass and a while after, s more than the way; let go, it springs back to its own orbit this softly, 1/s. */
const PASS_LIFE = 3.5, LET_GO = 0.7;
/**
 * A piece that is to be seen coming straight for the ship is taken from no nearer than this, px, or this many times the ship's reach (the further of the two),
 * and from no further than it can come at this speed at the last, px/s, which is a rock's (or twice the least, the further again); and it ends its way this share of the ship's
 * reach from its middle, on the hull and on the side it came in on.
 */
const ETA_NEAR = 40, ETA_RADII = 4, ETA_FAST = 170, MEET = 0.6;
/** A piece counts as coming down the hull when it is no further out of the picture's plane than this share of its distance; the speed it is taken to have is no more than this many times that distance in the time of the pass. */
const DEPTH = 0.6, SPEED = 3;
/** How finely a pass is looked along before it is made, ms. */
const LOOK = 10;
/** The pieces that show what broke (assets/wreckage): a satellite's, then the ship's. A piece's `shape` is one more than its place here, 0 a plain shard. */
export const PARTS = [...satellitePieces, ...shipPieces];
/** A piece that shows what broke turns over this much slower than a shard, so that it can be read. */
const PART_SPIN = 0.3;
/** Over how long a piece burns away at its end, s: it is drawn smaller all through it (sats3d). */
export const BURN = 8;
/** How far each of PARTS reaches from its middle at size 1, px. */
const PART_REACH = PARTS.map((name) => reachOf(fragments[name].positions));
/**
 * The piece that is seen coming on a way of its own. Its way is looked along in this many steps before it is sent; its own moving must close this share of
 * the way between it and the ship, as the window shows the two; it is taken from no nearer than this many times the least distance of a piece seen coming,
 * again as the window shows them, and must itself close that much; it comes off its orbit over this share of its time and keeps a steady pace from there;
 * and one that the limit on its pace has made late is let go of this long after its time, s.
 */
const FORE = 10, OWN = 0.55, OFF = 1.5, PEEL = 0.3, LATE = 1;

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
  /** A piece's: a plain shard (0) or which of PARTS, 1 the first. A satellite's: one of its panels will catch the light as it opens. */
  shape: number; glint: boolean;
};
export type Rock = Point & {
  live: boolean;
  /** Where it came in (or turned to another), how long it has been on its way and how long that takes, s. */
  fx: number; fy: number; fz: number; t: number; dur: number;
  /** The satellite it is making for, its orbit as last seen, and how wide it comes round, planet radii. */
  prey: number; like: Body; sweep: number;
  age: number; turn: number; rate: number;
  /** Which of the two stones it is (assets/rocks). */
  shape: number;
};
export type Point = { x: number; y: number; z: number };
/**
 * What a piece that is to end the ship must be for a reader to see it (core/tune --rocket-hit-size, -way, -pace), and the orbit the ship is on (`th`: where
 * it is on it). `size`: it is drawn no smaller than this across, px, when it strikes. `way`, 0 to 1: how far the piece that is seen coming flies a way of its
 * own, to where the ship will be, and not onto the ship wherever that goes. `pace`: on that way it moves no faster than this many times the ship. All 0, or
 * left out: any piece, drawn onto the ship, as it always was. `late`: the strike has been held back for a piece like that for as long as it may be (`heldLong`): where
 * there is still none, a piece that is not goes, on the same way and at the same pace.
 */
export type Fair = { size: number; way: number; pace: number; lie: Lie; late?: boolean };
/** Something round that takes what runs into it: a moon, or the cloud of one that has been blown up. Radius 0: not there. */
export type Obstacle = Point & { r: number };
/** `hard`: how much stronger than the rest this flash is drawn (0: as the rest), for the first strike of the rocks. */
export type Burst = Point & { age: number; size: number; hard: number };
/** Where the ship would be with no push of its own, and the way its hull lies there: a unit vector toward its nose. */
export type Pivot = Point & { ax: number; ay: number };
export type Swarm = {
  sats: Body[]; pieces: Body[]; rocks: Rock[]; bursts: Burst[]; next: number;
  /** The piece sent after the ship (-1: none), and how long it has been on its way, s. */
  hunter: number; hunt: number;
  /** How long the piece sent straight onto the ship takes to reach it where it is to be seen coming, s: it strikes then, and nothing else does before (0: as it always came). */
  eta: number;
  /**
   * How that piece comes: onto the ship's middle (`lead` 0), or to a place `lead` px along its hull from its middle (ahead of the nose; below 0, behind the tail).
   * `n`: steps it has been watched for. Then where it is from the place the ship would be with no push of its own and how fast it moves there, px/s; where it
   * is from the planet and how fast; and the hull as last given.
   */
  way: { lead: number; n: number; rx: number; ry: number; rz: number; rvx: number; rvy: number; rvz: number; wx: number; wy: number; wz: number; wvx: number; wvy: number; wvz: number; ax: number; ay: number };
  /**
   * The pass: that piece held to a way through the place the ship was to be. Its clock, ms; where it was from that place and how fast when it was held to it;
   * and where it was from the ship itself at the last step (`fresh`: there has been none yet).
   */
  pass: { on: boolean; ms: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; lx: number; ly: number; lz: number; fresh: boolean };
  /** The planet's radius at the last step, px. */
  r: number; rnd: () => number;
  /** How many satellites the rocks now out have struck, and how hard the flash of the first is (0: as any other). */
  hits: number; hard: number;
  /** Where the piece that struck the ship was, from the ship's middle, and px to one unit of the ship's drawing (the size of its named pieces). */
  hx: number; hy: number; shipPx: number;
  /**
   * The way of its own that the piece seen coming is on (`on`, 0 to 1: how far it is one; 0: it is drawn onto the ship as it always was): the place the ship
   * was to be at the end of its time, from the planet; the ship as it went on round from where it was when the piece set off (`ship`), which says how far it
   * still had to go to that place; and the most the piece moves, px/s (0: no limit).
   */
  aim: { on: number; x: number; y: number; z: number; fast: number; ship: Body };
  /** The last piece asked for was not sent though one would have gone as it always did: none of those was big enough, or none had a fair way of its own. */
  held: boolean;
};

const body = (): Body => ({ live: false, far: 2, inc: 30, ax: 30, th: 0, pace: 1, wfar: 2, winc: 30, wax: 30, wpace: 1, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, k: LET, x: 0, y: 0, z: 0, age: 0, life: Infinity, turn: 0, rate: 0, lag: 0, kind: 0, size: 1, shape: 0, glint: false });
const rock = (): Rock => ({ live: false, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, t: 0, dur: 1, prey: 0, like: body(), sweep: 1.6, age: 0, turn: 0, rate: 0, shape: 0 });

export const createSwarm = (rnd: () => number = Math.random): Swarm => ({
  sats: Array.from({ length: SATS }, body), pieces: Array.from({ length: PIECES }, body),
  rocks: Array.from({ length: ROCKS }, rock),
  bursts: Array.from({ length: BURSTS }, () => ({ x: 0, y: 0, z: 0, age: Infinity, size: 1, hard: 0 })), next: 0, hunter: -1, hunt: 0, eta: 0, r: 1, rnd,
  way: { lead: 0, n: 0, rx: 0, ry: 0, rz: 0, rvx: 0, rvy: 0, rvz: 0, wx: 0, wy: 0, wz: 0, wvx: 0, wvy: 0, wvz: 0, ax: 0, ay: -1 },
  pass: { on: false, ms: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lx: 0, ly: 0, lz: 0, fresh: true },
  hits: 0, hard: 1, hx: 0, hy: 0, shipPx: 1,
  aim: { on: 0, x: 0, y: 0, z: 0, fast: 0, ship: body() }, held: false,
});

/** No piece is after the ship any more. */
const forget = (sw: Swarm) => { sw.hunter = -1; sw.eta = 0; sw.way.lead = 0; sw.pass.on = false; sw.aim.on = 0; };

export function clearSwarm(sw: Swarm) {
  for (const b of sw.sats) b.live = false;
  for (const b of sw.pieces) b.live = false;
  for (const b of sw.rocks) b.live = false;
  for (const b of sw.bursts) b.age = Infinity;
  forget(sw);
}
/** What a flight leaves round the planet goes with the planet when that leaves; it is kept no longer than this after the ship is home, ms. */
export const LEAVE_MS = 3200;
/** Whether what a flight left round the planet is still kept, `ms` after the ship came home: while the planet holds it (it is being gathered in), and not for ever. */
export const swarmStays = (holds: boolean, ms: number) => holds && ms < LEAVE_MS;
export const swarmBusy = (sw: Swarm) => sw.sats.some((b) => b.live) || sw.pieces.some((b) => b.live) || sw.rocks.some((b) => b.live);

/** Scratch for orbitPoint and for a body to work on, so that a step makes nothing. */
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
const SCRATCH = body();
/** The ship's way from where it is, looked ahead along for a piece that is to meet it: its places at each step (from the planet), on a body of its own. */
const AHEAD = body(), GX = new Float64Array(FORE + 1), GY = new Float64Array(FORE + 1), GZ = new Float64Array(FORE + 1), N: Point = { x: 0, y: 0, z: 0 };
const spread = (sw: Swarm, by: number) => (sw.rnd() * 2 - 1) * by;

/**
 * Let one out at `from`, thrown at (vx, vy), onto the orbit `lie` (its `th`: where the ship is on it): it settles onto that and then falls `lag`
 * seconds behind, to its place in the train. Returns its place in the list, -1 with all ten out.
 */
export function launch(sw: Swarm, lie: Lie, from: Point, r: number, lag = 0, vx = 0, vy = 0) {
  const i = sw.sats.findIndex((b) => !b.live);
  if (i < 0) return -1;
  const b = sw.sats[i]!;
  b.live = true; b.age = 0; b.life = Infinity; b.k = LET; b.lag = lag; b.glint = false;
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
  for (const p of sw.pieces) { if (!p.live) return p; if (p.age > old!.age) old = p; }
  return old;
}

function flash(sw: Swarm, at: Point, size: number) {
  const f = sw.bursts[sw.next++ % BURSTS]!;
  f.x = at.x; f.y = at.y; f.z = at.z; f.age = 0; f.size = size; f.hard = 0;
  return f;
}

/**
 * `n` pieces out of `at`, going on round as `s` did, with a flash of size `big` (returned). `named` of them, spread evenly among the rest, are the
 * pieces that show what broke, PARTS from `first` on, each `partSize` big; the rest are plain shards. The count is `n` either way.
 */
function burst(sw: Swarm, at: Point, s: Body, n: number, kind: 0 | 1, size: number, big: number, first = 0, named = 0, partSize = 1) {
  const f = flash(sw, at, big);
  orbitPoint(s, sw.r, s.pace, P);
  const x = P.x, y = P.y, z = P.z;
  let part = 0;
  for (let j = 0; j < n; j++) {
    const p = spare(sw);
    if (sw.pieces[sw.hunter] === p) forget(sw);
    p!.live = true; p!.age = 0; p!.life = LIFE + sw.rnd() * LIFE_MORE; p!.k = BLOWN; p!.lag = 0; p!.kind = kind; p!.size = size;
    p!.far = s.far; p!.inc = s.inc; p!.ax = s.ax; p!.th = s.th; p!.pace = s.pace;
    // Half run ahead and half fall behind, or they would stay a clump and never reach another satellite.
    p!.wpace = s.pace * (j % 2 ? 1.12 + sw.rnd() * 0.7 : 0.88 - sw.rnd() * 0.33);
    p!.wfar = s.wfar + spread(sw, 0.35); p!.winc = s.winc + spread(sw, 12); p!.wax = s.wax + spread(sw, 15);
    p!.ox = at.x - x; p!.oy = at.y - y; p!.oz = at.z - z;
    // and a shove out of the blast, every which way
    const a = ((j + sw.rnd()) / n) * TAU, up = spread(sw, 1), flat = Math.sqrt(1 - up * up), v = (25 + sw.rnd() * 45) * Math.sqrt(big);
    p!.vx = Math.cos(a) * flat * v; p!.vy = Math.sin(a) * flat * v; p!.vz = up * v;
    p!.x = at.x; p!.y = at.y; p!.z = at.z;
    p!.turn = sw.rnd() * TAU; p!.rate = 3 + sw.rnd() * 7;
    p!.shape = 0;
    if (part < named && j === Math.round((part * n) / named)) { p!.shape = first + ++part; p!.size = partSize; p!.rate *= PART_SPIN; }
  }
  return f;
}

/** Blow satellite `i` apart. False if it is not there. */
export function blow(sw: Swarm, i: number) {
  const s = sw.sats[i];
  if (!s?.live) return false;
  s.live = false;
  burst(sw, s, s, PER, 0, 1, 1, 0, satellitePieces.length);
  return true;
}

/** The ship, at `at` on the orbit `lie`, comes apart. */
export function wreck(sw: Swarm, at: Point, lie: Lie) {
  SCRATCH.far = SCRATCH.wfar = lie.far; SCRATCH.inc = SCRATCH.winc = lie.inc; SCRATCH.ax = SCRATCH.wax = lie.ax; SCRATCH.th = lie.th; SCRATCH.pace = 1;
  forget(sw);
  burst(sw, at, SCRATCH, WRECK, 0, 1.7, 2.6, satellitePieces.length, shipPieces.length, sw.shipPx);
}

/** A rock comes in at `from` and is on satellite `i` in `dur` seconds: the stone `shape` (the long one, 0, or the two-lobed one, 1). False with no such satellite or no rock free. */
export function throwRock(sw: Swarm, from: Point, i: number, dur: number, shape = sw.rocks.findIndex((o) => !o.live)) {
  const k = sw.rocks.find((o) => !o.live), s = sw.sats[i];
  if (!k || !s?.live) return false;
  // the first of a pair on its way: the first of them to strike is the one that is seen
  if (!sw.rocks.some((o) => o.live)) sw.hits = 0;
  k.shape = shape;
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

/** How big plain shard `i` is drawn for its size: no two the same. */
export const shardScale = (i: number) => 0.65 + 0.2 * (i % 4);
/** How wide piece `i` is drawn `ahead` seconds from now, px at 1x: across the ball it turns in, and as small as it will have burnt away to by then. */
export const drawnSize = (b: Body, i: number, ahead = 0) =>
  2 * (b.shape > 0 ? PART_REACH[b.shape - 1]! : SHARD_REACH * shardScale(i)) * b.size * Math.max(0, Math.min(1, (b.life - b.age - ahead) / BURN));

/**
 * How far along its way in the piece that is seen coming is, `u` of its time gone. Drawn onto the ship (`way` 0): slowly at first and quickest at the last, as
 * a rock comes in. On a way of its own (1): off its orbit over the first of its time and steady from there, so it is nowhere much faster than on the whole.
 */
const comeIn = (u: number, way: number) => {
  const e = u * u * (1.6 - 0.6 * u);
  return way > 0 ? e + ((u < PEEL ? (u * u) / (2 * PEEL) : u - PEEL / 2) / (1 - PEEL / 2) - e) * way : e;
};
/** `b` going round on `lie` at the slow pace, on its ellipse. */
const onLie = (b: Body, lie: Lie) => { b.far = b.wfar = lie.far; b.inc = b.winc = lie.inc; b.ax = b.wax = lie.ax; b.th = lie.th; b.pace = b.wpace = 1; b.ox = b.oy = b.oz = b.vx = b.vy = b.vz = 0; b.lag = 0; return b; };
/** Where a ship on `lie` will be over the next `eta` seconds if it goes on round as it is: left in GX, GY and GZ, a place a step. Returns the fastest it goes, px/s. */
function foresee(lie: Lie, eta: number, r: number) {
  const g = onLie(AHEAD, lie), dt = eta / FORE, n = Math.max(1, Math.ceil(dt * 30));
  let fast = 0;
  orbitPoint(g, r, 1, P);
  GX[0] = P.x; GY[0] = P.y; GZ[0] = P.z;
  for (let j = 1; j <= FORE; j++) {
    for (let s = 0; s < n; s++) move(g, dt / n, r);
    GX[j] = g.x; GY[j] = g.y; GZ[j] = g.z;
    fast = Math.max(fast, Math.hypot(GX[j]! - GX[j - 1]!, GY[j]! - GY[j - 1]!, GZ[j]! - GZ[j - 1]!) / dt);
  }
  return fast;
}
/**
 * How much of the way between the two piece `p` would close by its own moving, px as the window shows it, sent now on a way of its own to where the ship
 * (at `mark`, struck within `reach` px) will be in `eta` seconds (`foresee` has looked). 0 where that is no fair way: it is nearer the ship than OFF times
 * `least` px as the window shows them or would close less than that itself, would have to move faster than `fast` px/s, would go through the planet or out
 * of what `seen` allows, or the ship would be the one that closes most of the way.
 */
function fairWay(p: Body, mark: Point, eta: number, r: number, reach: number, least: number, way: number, fast: number, seen?: (at: Point) => boolean) {
  let px = p.x, py = p.y, pz = p.z, sx = mark.x, sy = mark.y, own = 0;
  const from = Math.hypot(px - sx, py - sy);
  if (from < OFF * least) return 0;
  const b = Object.assign(SCRATCH, p), dt = eta / FORE, n = Math.max(1, Math.ceil(dt * 15));
  for (let j = 1; j <= FORE; j++) {
    for (let s = 0; s < n; s++) move(b, dt / n, r);
    // the ship then, the place the piece is making for, and the piece: as stepSwarm will have them
    const e = comeIn(j / FORE, way), tx = mark.x + GX[j]! - GX[0]!, ty = mark.y + GY[j]! - GY[0]!, tz = mark.z + GZ[j]! - GZ[0]!;
    const ax = tx + way * (GX[FORE]! - GX[j]!), ay = ty + way * (GY[FORE]! - GY[j]!), az = tz + way * (GZ[FORE]! - GZ[j]!);
    const dx = b.x - ax, dy = b.y - ay, dz = b.z - az, k = Math.min(1, (MEET * reach) / (Math.hypot(dx, dy, dz) || 1));
    N.x = b.x + (ax + dx * k - b.x) * e; N.y = b.y + (ay + dy * k - b.y) * e; N.z = b.z + (az + dz * k - b.z) * e;
    if (Math.hypot(N.x - px, N.y - py, N.z - pz) > fast * dt || Math.hypot(N.x, N.y, N.z) < r || (seen && !seen(N))) return 0;
    // (its own share of the closing: how far it has moved along the line between the two)
    const gx = (px + N.x - sx - tx) / 2, gy = (py + N.y - sy - ty) / 2;
    own -= ((N.x - px) * gx + (N.y - py) * gy) / (Math.hypot(gx, gy) || 1);
    px = N.x; py = N.y; pz = N.z; sx = tx; sy = ty;
  }
  const closed = from - Math.hypot(px - sx, py - sy);
  return closed > 0 && own >= OWN * closed && own >= OFF * least ? own : 0;
}

/**
 * Send the piece nearest `mark` after it. False with none that would last the way.
 * `eta` above 0: it is to be seen coming for that many seconds. Then the piece is the nearest of those far enough off for its way to be watched (`r`: the ship's
 * reach, px) and near enough to come at a natural speed, that `seen` allows (left out: any) and that will last the way; it flies in to the hull in `eta` seconds
 * and strikes then, and no other piece strikes the ship meanwhile (stepSwarm). False with no such piece: none is sent.
 * `fair`: what the piece must be besides (left out: nothing). Never one drawn smaller than `fair.size` when it strikes. With `fair.way` above 0 the piece seen
 * coming is the one that closes the most of the way to the ship by its own moving, of those far enough off that have a fair way of their own (`fairWay`): it
 * is sent on that way. `held` is left saying whether a piece would have gone as it always did and none was sent. With `fair.late` there is a piece to send
 * wherever one is in reach: with none as big as `fair.size` on a fair way of its own, the one drawn largest when it strikes of those that have a fair way,
 * whatever their size, and with none of those the one drawn largest of all in reach; it flies a way of its own and at that pace as the others do.
 */
export function hunt(sw: Swarm, mark: Point, eta = 0, r = 0, seen?: (at: Point) => boolean, fair?: Fair) {
  const least = eta > 0 ? Math.max(ETA_NEAR, ETA_RADII * r) : 0, most = eta > 0 ? Math.max(2 * least, (ETA_FAST * eta) / 1.4) : Infinity, last = Math.max(HUNT, eta) + 1;
  const size = fair ? fair.size : 0, way = fair && eta > 0 ? Math.max(0, Math.min(1, fair.way)) : 0, late = fair?.late === true;
  // (`spare`: the piece that goes with none fit, once the wait for one is over and not before: how wide it is drawn, and whether it has a fair way of its own)
  let near = Infinity, best = 0, any = false, fast = 0, spare = -1, wide = 0, fairly = false;
  forget(sw); sw.hunt = 0;
  // (the ship's way is looked along once for all of them; with no limit asked for, a piece still comes no faster than a rock)
  if (fair && way > 0) { fast = fair.pace * foresee(fair.lie, eta, sw.r); if (!(fair.pace > 0)) fast = ETA_FAST; }
  for (let i = 0; i < sw.pieces.length; i++) {
    const p = sw.pieces[i]!;
    if (!p.live || p.age < ARM || p.life - p.age < last) continue;
    const d = Math.hypot(p.x - mark.x, p.y - mark.y, p.z - mark.z), old = d >= least && d <= most && (eta <= 0 || !seen || seen(p));
    any ||= old;
    const across = size > 0 || late ? drawnSize(p, i, eta > 0 ? eta : HUNT) : 0, small = across < size;
    // (a piece under the size, or with no fair way, is looked at only as the spare, and only while no fit piece has been found)
    if (small && (!late || sw.hunter >= 0)) continue;
    if (way > 0) {
      const own = fairWay(p, mark, eta, sw.r, r, least, way, fast, seen);
      if (!small && own > best) { best = own; sw.hunter = i; }
      // (the spare: one with a fair way before one that is only in reach, and of either kind the one drawn widest)
      else if (late && sw.hunter < 0 && across > 0 && (own > 0 ? !fairly || across > wide : old && !fairly && across > wide)) { fairly = own > 0; wide = across; spare = i; }
    } else if (old) {
      if (!small) { if (d < near) { near = d; sw.hunter = i; } }
      else if (across > wide) { wide = across; spare = i; }
    }
  }
  if (sw.hunter < 0) sw.hunter = spare;
  if (sw.hunter >= 0 && eta > 0) {
    sw.eta = eta; sw.way.n = 0;
    if (fair && way > 0) {
      const m = sw.aim;
      m.on = way; m.x = GX[FORE]!; m.y = GY[FORE]!; m.z = GZ[FORE]!; m.fast = fair.pace > 0 ? fast : 0;
      orbitPoint(onLie(m.ship, fair.lie), sw.r, 1, P);
      m.ship.x = P.x; m.ship.y = P.y; m.ship.z = P.z;
    }
  }
  sw.held = sw.hunter < 0 && any;
  return sw.hunter >= 0;
}

/**
 * Send a piece to come at the ship down the line of its hull, where a step to the side can take the ship off its way: the piece nearest the place `lead` px ahead
 * of the nose or behind the tail (whichever end it is nearer), no further from that place than `reach` px and no nearer the ship's middle than `clear`. False
 * with none.
 */
export function stalk(sw: Swarm, at: Pivot, lead: number, reach = Infinity, clear = 0) {
  let near = reach;
  forget(sw); sw.hunt = 0; sw.way.n = 0;
  for (let i = 0; i < sw.pieces.length; i++) {
    const p = sw.pieces[i]!;
    if (!p.live || p.age < ARM || p.life - p.age < HUNT + PASS_LIFE) continue;
    const dx = p.x - at.x, dy = p.y - at.y, dz = p.z - at.z, end = dx * at.ax + dy * at.ay < 0 ? -lead : lead;
    if (Math.hypot(dx, dy, dz) < clear) continue;
    const d = Math.hypot(dx - end * at.ax, dy - end * at.ay, dz);
    if (d < near) { near = d; sw.hunter = i; sw.way.lead = end; }
  }
  return sw.hunter >= 0;
}

/**
 * Whether the piece sent down the hull is on a fair line now, for a ship that is hit within `r` px: far enough off to be seen coming, near enough to be on it
 * within the time of a pass, coming along the hull and not out of the depth of the picture.
 */
export function onLine(sw: Swarm, r: number) {
  const w = sw.way, range = Math.hypot(w.rx, w.ry);
  return sw.hunter >= 0 && w.lead !== 0 && !sw.pass.on && w.n >= 2 && range >= Math.max(dodge.minRangePx, dodge.minRangeRadii * r) && range <= dodge.maxRangePx
    && Math.abs(w.rx * w.ax + w.ry * w.ay) >= range * dodge.minLateralDot && Math.abs(w.rz) <= DEPTH * range;
}

/** The way that piece would be held to from here: where it is from the ship's place, and its speed there (no more than it could be seen to keep). */
function sight(sw: Swarm) {
  const w = sw.way, c = sw.pass, v = Math.hypot(w.rvx, w.rvy, w.rvz), most = (SPEED * Math.hypot(w.rx, w.ry, w.rz) * 1000) / dodge.crossingMs, k = v > most ? most / v : 1;
  c.x = w.rx; c.y = w.ry; c.z = w.rz; c.vx = w.rvx * k; c.vy = w.rvy * k; c.vz = w.rvz * k;
}

/**
 * How near the middle of the ship that piece comes if it is held to its way from here (or, held already, on the way it has) and the ship makes the drawn step
 * `far` px to the side (nx, ny): the least distance between the two over the whole pass, px. Under the ship's radius, it is struck. `still`: the ship makes
 * no step and stands `far` px to that side of the place the pass goes through all along (a near pass: the piece is held to a way beside it).
 */
export function passGap(sw: Swarm, nx: number, ny: number, far: number, still = false) {
  const c = sw.pass;
  if (!c.on) sight(sw);
  let least = Infinity;
  for (let ms = 0; ms <= dodge.releaseMs; ms += LOOK) {
    const f = still ? far : far * debrisAt(dodge.keys, ms, 2);
    least = Math.min(least, Math.hypot(committedAxis(ms, c.x, c.vx) - nx * f, committedAxis(ms, c.y, c.vy) - ny * f, committedAxis(ms, c.z, c.vz)));
  }
  return least;
}

/** Hold that piece, from where it is and as it moves, to the way through the place the ship was to be. False where there is no such piece. */
export function commit(sw: Swarm) {
  if (sw.hunter < 0 || !sw.way.lead || sw.pass.on || sw.way.n < 2) return false;
  sight(sw);
  sw.pass.on = true; sw.pass.ms = 0; sw.pass.fresh = true;
  return true;
}

/**
 * Let go of the piece that came down the hull, wherever it has got to: it keeps the place and the speed it has, and from there falls back to its own orbit
 * (no jump to it), and so does one that was being seen coming straight for the ship. One sent straight onto it with no such time is dropped as it always was.
 */
export function letGo(sw: Swarm) {
  const p = sw.pieces[sw.hunter], w = sw.way;
  if (p?.live && (w.lead !== 0 || sw.pass.on || sw.eta > 0) && w.n > 0) {
    orbitPoint(p, sw.r, p.pace, P);
    p.ox = p.x - P.x; p.oy = p.y - P.y; p.oz = p.z - P.z; p.vx = w.wvx - P.vx; p.vy = w.wvy - P.vy; p.vz = w.wvz - P.vz; p.k = LET_GO;
  }
  forget(sw);
}

/** How near the straight way from a to b comes to the middle (0, 0, 0), squared; the nearest place is left in Q. */
const Q = { x: 0, y: 0, z: 0 };
function sweep(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = dx * dx + dy * dy + dz * dz, u = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy + az * dz) / len)) : 0;
  Q.x = ax + dx * u; Q.y = ay + dy * u; Q.z = az + dz * u;
  return Q.x * Q.x + Q.y * Q.y + Q.z * Q.z;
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
  if (!sw.sats[k.prey]!.live) {
    // its satellite is gone: it turns, from where it is, to another
    const j = sw.sats.findIndex((s) => s.live);
    if (j >= 0) { k.prey = j; k.fx = k.x; k.fy = k.y; k.fz = k.z; k.t = h; k.dur = 2.4; k.sweep = 0.4; }
  }
  const s = sw.sats[k.prey]!;
  if (s.live) Object.assign(k.like, s);
  const t = k.like;
  orbitPoint(t, sw.r, 1, P);
  // it comes round onto the orbit from behind: the curve's far handle lies back along the way its satellite is going
  const back = (k.sweep * sw.r) / (Math.hypot(P.vx, P.vy, P.vz) || 1), u = Math.min(1, k.t / k.dur), e = u * u * (1.6 - 0.6 * u);
  const a = (1 - e) * (1 - e), b = 2 * e * (1 - e), c = e * e;
  k.x = a * k.fx + b * (t.x - P.vx * back) + c * t.x;
  k.y = a * k.fy + b * (t.y - P.vy * back) + c * t.y;
  k.z = a * k.fz + b * (t.z - P.vz * back) + c * t.z;
  let first = false;
  for (let i = 0; i < SATS; i++) {
    const hit = sw.sats[i]!;
    if (!hit.live || hit.age < ARM || !within(k, hit, ROCK_HIT)) continue;
    Object.assign(k.like, hit);
    blow(sw, i);
    k.live = false;
    first = sw.hits++ === 0;
    break;
  }
  if (u >= 1) k.live = false;
  if (!k.live) {
    const f = burst(sw, k, k.like, PER, 1, 1.6, 1.3);
    // The first strike flashes harder than the rest, between the two that met, so that the eye sees what hit what.
    if (first) { f!.hard = sw.hard; f!.x = (k.x + k.like.x) / 2; f!.y = (k.y + k.like.y) / 2; f!.z = (k.z + k.like.z) / 2; }
  }
}

/**
 * `h` seconds on round a planet of radius `r`. Returns the moons that pieces have run into, a bit each, and SHIP if one has run into `ship`
 * (leave it out and they pass it by). `pivot`: where the ship would be with no push of its own, and how its hull lies (left out: where `ship` is, nose up);
 * a piece sent down the hull, or held to its pass, goes by that and not by where a push has taken the ship. PAST: the piece held to its pass has gone by.
 */
export function stepSwarm(sw: Swarm, h: number, r: number, moons: readonly Obstacle[] = [], clouds: readonly Obstacle[] = [], ship: Obstacle | null = null, pivot: Pivot | null = null) {
  sw.r = r;
  let struck = 0;
  for (const f of sw.bursts) f.age += h;
  for (let i = 0; i < SATS; i++) {
    const s = sw.sats[i]!;
    if (!s.live) continue;
    move(s, h, r);
    for (const c of clouds) if (c.r > 0 && within(s, c, c.r)) { blow(sw, i); break; }
  }
  for (const k of sw.rocks) if (k.live) moveRock(sw, k, h);
  // (a step that begins with a piece held to its pass is given the real ship, and only that piece may strike it in it: also in the very step the pass ends)
  const held = sw.pass.on;
  // (the step in which a piece that is to be seen coming was sent does not count toward its time: it is seen coming for the whole of it)
  // (nor is one on a way of its own waited for long past its time; while that time runs, the ship it was sent to meet goes on round beside the real one)
  if (sw.hunter >= 0) {
    if (!ship || !sw.pieces[sw.hunter]!.live || (sw.aim.on > 0 && sw.hunt > sw.eta + LATE)) letGo(sw);
    else if (sw.eta <= 0 || sw.way.n > 0) { if (sw.aim.on > 0 && sw.hunt < sw.eta) move(sw.aim.ship, Math.min(h, sw.eta - sw.hunt), r); sw.hunt += h; }
  }
  for (let n = 0; n < PIECES; n++) {
    const p = sw.pieces[n]!;
    if (!p.live) continue;
    move(p, h, r);
    if (p.age >= p.life) { p.live = false; continue; }
    if (p.age < ARM) continue;
    const after = n === sw.hunter && !!ship;
    if (after) {
      const w = sw.way, c = sw.pass, at = pivot ?? ship;
      if (c.on) {
        // Held to its pass: through the place the ship was to be at the crossing and straight on, whatever the ship does meanwhile.
        c.ms += h * 1000;
        p.x = at.x + committedAxis(c.ms, c.x, c.vx); p.y = at.y + committedAxis(c.ms, c.y, c.vy); p.z = at.z + committedAxis(c.ms, c.z, c.vz);
      } else if (sw.eta > 0 && sw.aim.on > 0) {
        // Seen coming on a way of its own: from its place on its orbit to the hull where the ship will be when its time is up. That place is the ship as it
        // is now, moved on by what it still had to go round when the piece set off; so it lies still while the ship flies to it, and is the ship itself at
        // the end, whatever the ship has done. Never faster than it may be: a piece that would have to hurry comes a little late.
        const m = sw.aim, g = m.ship, on = sw.hunt < sw.eta ? m.on : 0, e = comeIn(Math.min(1, sw.hunt / sw.eta), m.on);
        const ax = ship.x + on * (m.x - g.x), ay = ship.y + on * (m.y - g.y), az = ship.z + on * (m.z - g.z);
        const dx = p.x - ax, dy = p.y - ay, dz = p.z - az, k = Math.min(1, (MEET * ship.r) / (Math.hypot(dx, dy, dz) || 1));
        let nx = p.x + (ax + dx * k - p.x) * e, ny = p.y + (ay + dy * k - p.y) * e, nz = p.z + (az + dz * k - p.z) * e;
        if (m.fast > 0 && w.n > 0 && h > 1e-4) {
          const far = Math.hypot(nx - w.wx, ny - w.wy, nz - w.wz), most = m.fast * h;
          if (far > most) { nx = w.wx + ((nx - w.wx) * most) / far; ny = w.wy + ((ny - w.wy) * most) / far; nz = w.wz + ((nz - w.wz) * most) / far; }
        }
        p.x = nx; p.y = ny; p.z = nz;
      } else if (sw.eta > 0) {
        // Seen coming: from its own place on its orbit in to the hull in `eta` seconds, slowly at first and quickest at the last, as a rock comes in.
        const u = Math.min(1, sw.hunt / sw.eta), e = u * u * (1.6 - 0.6 * u), dx = p.x - ship.x, dy = p.y - ship.y, dz = p.z - ship.z;
        const k = 1 - e * (1 - Math.min(1, (MEET * ship.r) / (Math.hypot(dx, dy, dz) || 1)));
        p.x = ship.x + dx * k; p.y = ship.y + dy * k; p.z = ship.z + dz * k;
      } else {
        const u = Math.min(1, sw.hunt / HUNT), k = u * u * (3 - 2 * u);
        if (w.lead !== 0 && pivot) { w.ax = pivot.ax; w.ay = pivot.ay; p.x += (at.x + w.ax * w.lead - p.x) * k; p.y += (at.y + w.ay * w.lead - p.y) * k; p.z += (at.z - p.z) * k; }
        else { p.x += (ship.x - p.x) * k; p.y += (ship.y - p.y) * k; p.z += (ship.z - p.z) * k; }
      }
      // (where it is and how it moves, from the ship's place and from the planet: what it is held to, and what it keeps when it is let go)
      const rx = p.x - at.x, ry = p.y - at.y, rz = p.z - at.z;
      if (w.n > 0 && h > 1e-4) { w.rvx = (rx - w.rx) / h; w.rvy = (ry - w.ry) / h; w.rvz = (rz - w.rz) / h; w.wvx = (p.x - w.wx) / h; w.wvy = (p.y - w.wy) / h; w.wvz = (p.z - w.wz) / h; w.n++; }
      else if (w.n === 0) { w.rvx = w.rvy = w.rvz = w.wvx = w.wvy = w.wvz = 0; w.n = 1; }
      w.rx = rx; w.ry = ry; w.rz = rz; w.wx = p.x; w.wy = p.y; w.wz = p.z;
      if (c.on) {
        // Only this piece can strike a ship that is stepping aside, and only by meeting it: the way it has come since the last step is looked along, so a slow frame cannot carry it through.
        const lx = p.x - ship.x, ly = p.y - ship.y, lz = p.z - ship.z;
        if (sweep(c.fresh ? lx : c.lx, c.fresh ? ly : c.ly, c.fresh ? lz : c.lz, lx, ly, lz) < ship.r * ship.r) { p.live = false; struck |= SHIP; sw.hx = Q.x; sw.hy = Q.y; forget(sw); continue; }
        c.lx = lx; c.ly = ly; c.lz = lz; c.fresh = false;
        if (c.ms >= dodge.releaseMs) { letGo(sw); struck |= PAST; }
        continue;
      }
    }
    // A piece that is being seen coming strikes when its time is up and it is on the hull (one on a way of its own: when it has got there), and until then
    // nothing else can: a stray that drifts through the ship meanwhile goes on by. With no such piece out, whichever is first within the ship's reach strikes, as it always did.
    if (ship && !held && !(struck & SHIP) && (sw.eta > 0 ? after && ship.r > 0 && sw.hunt >= sw.eta && (sw.aim.on <= 0 || within(p, ship, ship.r)) : within(p, ship, ship.r))) { p.live = false; struck |= SHIP; sw.hx = p.x - ship.x; sw.hy = p.y - ship.y; if (after) forget(sw); continue; }
    if (after) continue;
    for (let i = 0; i < SATS; i++) {
      const s = sw.sats[i]!;
      if (!s.live || s.age < ARM || !within(p, s, HIT)) continue;
      p.live = false; blow(sw, i);
      break;
    }
    if (!p.live) continue;
    for (let m = 0; m < moons.length; m++) if (moons[m]!.r > 0 && within(p, moons[m]!, moons[m]!.r + 1.5)) { p.live = false; struck |= 1 << m; break; }
  }
  return struck;
}

/** Which satellites catch the light as they open: the third let out in a visit and every `every`th after it (`n` counts them from 1; 0: none). */
export const glintDue = (n: number, every: number) => every >= 1 && n % Math.round(every) === 3 % Math.round(every);

/**
 * The ship's last turn, between the piece that ends it and its coming apart: how long ago it was struck, ms (-1: it has not been), and which way
 * round it goes. Written by flight/sats, read where the ship is drawn (rocketParts3d).
 */
export const lastTurn = { ms: -1, side: 1 };
/** Which way a struck ship turns: its nose swings away from the side the piece came in on (1 clockwise). `hx`, `hy`: the piece from the ship's middle, y down; `heading`: degrees clockwise of up. */
export const turnAway = (hx: number, hy: number, heading: number): 1 | -1 => {
  const a = (heading * Math.PI) / 180;
  return hx * Math.cos(a) + hy * Math.sin(a) > 0 ? -1 : 1;
};

/** What a ship does about a piece sent at it: nothing (it is struck, as it always was), a push to the side that is too small (struck all the same), or a full step aside. */
export const STAYS = 0, SHORT = 1, STEPS = 2;
/**
 * Drawn once for each cloud of wreckage that sends a piece at the ship. `chance`: how often it tries to step aside at all, 0 to 1; of its tries
 * `dodge.failChance` push too little. `saved`, `lost`: how often this visit it has stepped clear, and how often it has come apart: a ship that has stepped clear
 * and never yet been lost is not let off a second time, so a visit with wreckage about still ends one. With `chance` 0 nothing is drawn from `rnd`, and
 * every other chance falls as it did before the ship could step aside.
 */
export function dodgeDraw(rnd: () => number, chance: number, saved: number, lost: number): 0 | 1 | 2 {
  if (chance <= 0) return STAYS;
  const u = rnd();
  if (saved > 0 && lost === 0) return STAYS;
  return u >= chance ? STAYS : u < chance * dodge.failChance ? SHORT : STEPS;
}

/**
 * What a cloud of wreckage brings the ship, one card to a cloud: nothing (QUIET: the cloud goes by), a near pass (a piece goes by close and the ship watches
 * it), a salvage (the ship reaches for a drifting panel), a step aside that clears the piece, or the piece that ends the ship.
 */
export const QUIET = 0, NEAR = 1, SALVAGE = 2, ASIDE = 3, STRUCK = 4;
export type Fate = 0 | 1 | 2 | 3 | 4;
/**
 * The deck the cards are dealt from: the cards of the deck now out, how many they are, how many of them are dealt, how many decks have been made, and the deck (by
 * that count) that has had an unseen card put back (putBack).
 */
export type Fates = { cards: Fate[]; n: number; at: number; decks: number; back: number };
export const createFates = (): Fates => ({ cards: [QUIET, QUIET, QUIET, QUIET], n: 0, at: 0, decks: 0, back: 0 });
const KINDS: readonly Fate[] = [NEAR, SALVAGE, ASIDE, STRUCK], WEIGHT = [0, 0, 0, 0];
/**
 * The next cloud's card. A deck holds each card whose weight is above 0 once, so none comes twice before all of them have; when it is used up a new one is
 * shuffled, a heavier card likelier to come early (`near`, `salvage`, `aside`, `loss`: the weights of the four, any scale). So STRUCK is in every deck (with
 * `loss` above 0), and how soon in it is what `loss` sets against the rest. In the first deck of all it is never the first card and never later than the third:
 * the second or the third (where it is the only card there is, a quiet cloud goes before it). A deck does not open with the card the one before closed with.
 * With no weight above 0 nothing is drawn and the cloud is quiet. One number is drawn from `rnd` for each card of a new deck but its last, none for a deal.
 */
export function dealFate(d: Fates, rnd: () => number, near: number, salvage: number, aside: number, loss: number): Fate {
  if (d.at >= d.n) {
    const last = d.n > 0 ? d.cards[d.n - 1] : QUIET;
    WEIGHT[0] = Math.max(0, near) || 0; WEIGHT[1] = Math.max(0, salvage) || 0; WEIGHT[2] = Math.max(0, aside) || 0; WEIGHT[3] = Math.max(0, loss) || 0;
    let n = 0, left = 0;
    for (const w of WEIGHT) if (w > 0) left++;
    if (!left) return QUIET;
    for (; left > 0; left--) {
      let k = -1, u = left > 1 ? rnd() * (WEIGHT[0] + WEIGHT[1] + WEIGHT[2] + WEIGHT[3]) : 0;
      for (let i = 0; i < 4; i++) if (WEIGHT[i]! > 0) { k = i; if ((u -= WEIGHT[i]!) < 0) break; }
      d.cards[n++] = KINDS[k]!; WEIGHT[k] = 0;
    }
    const at = d.cards.indexOf(STRUCK), swap = (a: number, b: number) => { const c = d.cards[a]!; d.cards[a] = d.cards[b]!; d.cards[b] = c; };
    if (d.decks === 0 && at >= 0 && at < n) {
      if (n === 1) { d.cards[0] = QUIET; d.cards[n++] = STRUCK; }
      else if (at === 0) swap(0, 1);
      else if (at > 2) swap(at, 2);
    } else if (n > 1 && d.cards[0] === last) swap(0, 1);
    d.n = n; d.at = 0; d.decks++;
  }
  return d.cards[d.at++]!;
}
/** The card last dealt was not played (the cloud burnt away, or the ship went home, before the piece that was to end it had): it is the next cloud's again. */
export const returnFate = (d: Fates) => { if (d.at > 0) d.at--; };
/**
 * Whether the card of a cloud that is over is one to go back on the deck (putBack), to be the next cloud's. The ship's end does where no ship was lost to it
 * (`landed`), as it always did. With `keep` (--rocket-card-keep) so does a near pass, a salvage or a step aside that nobody saw (`played`): no piece was held
 * to its pass beside or past the ship, the arm went for no panel, and the ship was not struck. A quiet cloud has nothing to be seen; `card` below 0: none.
 */
export const cardBack = (card: number, played: boolean, landed: boolean, keep: boolean) => (card === STRUCK ? !landed : keep && card > QUIET && !played);
/**
 * Whether a cloud of pieces is to have a salvage, asked each frame until it answers: null, not yet. `card`: the cloud's (below 0: no deck, and `weight`,
 * --rocket-salvage, is its chance in 100); `doomed`: a piece of it is still for the ship; `had`: the flight has had its salvage, or the gear takes none.
 * The salvage card has one when no piece is for the ship. With `late` (--rocket-salvage-late) above 0 the clouds whose piece goes by the ship, near or stepped
 * clear of, may have one too: that is drawn once the piece has gone by. Never with a piece that is to end the ship, and never with `weight` at 0.
 */
export const salvageDraw = (card: number, doomed: boolean, had: boolean, weight: number, late: number, rnd: () => number = Math.random): boolean | null => {
  const after = (card === NEAR || card === ASIDE) && weight > 0 && late > 0;
  if (after && doomed) return null;
  return !had && !doomed && (card < 0 ? rnd() * 100 < weight : card === SALVAGE || (after && rnd() * 100 < late));
};
/**
 * Puts such a card back. The ship's own goes back as often as no ship is lost to it. Another goes back once a deck at most, and not while the ship's end is still
 * ahead as the deck's third card or a later one: put back then, the end would come a cloud after the third. So the end of a first deck is on its second cloud or
 * its third whatever is seen. (Many clouds that are to be salvaged are over with the arm never out: such a card is then spent unseen.)
 */
export const putBack = (d: Fates, card: number) => {
  if (card !== STRUCK) {
    const end = d.cards.indexOf(STRUCK);
    if (d.back === d.decks || (end > 1 && end >= d.at && end < d.n)) return;
    d.back = d.decks;
  }
  returnFate(d);
};

/**
 * Whether the strike has been held back for a fit piece for as long as it may be (`--rocket-hit-hold`): wreckage must be able to end a ship, so a strike
 * that is due does not wait without end for a piece of the least size on a fair way of its own (`Fair`). `held`: how long this cloud's strike has been held
 * back with pieces about and none fit, s; `most`: the longest it is held so, s (0: for as long as it takes, as it was). From then a piece that is not fit goes
 * (`Fair.late`, `hunt`).
 */
export const heldLong = (held: number, most: number) => most > 0 && held >= most;
/** A piece sent straight onto the ship waits for the ship to be seen for the whole of its end; after this long of waiting with the ship in sight, s, it goes all the same. */
export const HIT_WAIT = 6;
/**
 * Whether the piece that ends the ship with no step aside may set off now. `view`: the seconds of clear view the ship has ahead; `need`: how many it must have
 * (0: no wait at all, as it was); `room`: it is far enough inside the window for its end to be seen whole; `waited`: how long it has been held back with the
 * ship in sight, s. A planet so small or so near the window's edge that no pass is ever long enough still ends a ship: after HIT_WAIT it goes anyway.
 */
export const strikeSeen = (view: number, need: number, room: boolean, waited: number) => need <= 0 || waited >= HIT_WAIT || (room && view >= need);
/**
 * For how long that piece is to be seen coming, s (0: it comes as it always did, the nearest piece and at once). `lead`: the seconds asked for; `waited`: as
 * for strikeSeen, and it also counts the time pieces spent coming that were then let go of (the ship went out of sight). After HIT_WAIT of that the ship is
 * ended the old way, which needs no view and no piece far off: so a ship that can never be shown its end coming is still ended.
 */
export const strikeLead = (lead: number, waited: number) => (waited >= HIT_WAIT || !(lead > 0) ? 0 : lead);
