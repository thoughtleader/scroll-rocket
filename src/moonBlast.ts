/**
 * A moon that has been clicked: how it breaks, what is left, how it re-forms. Pure maths, no three.js, so it is testable and
 * ScrollTarget (which owns every motion state) can drive it and hand the result to planet3d as a MoonFx each frame.
 *
 * Everything is a closed-form function of the blast's age (seconds), so nothing integrates, nothing allocates per frame and the debris can be asked where it
 * WILL be (the rocket plans round it): a shard's place is p0 + v0 (1 - e^(-k a)) / k (it slows as it goes), its tumble angle w0 (1 - e^(-kr a)) / kr.
 * Coordinates are planet-relative world px: x right, y UP, z toward the viewer (the renderer adds the planet's own depth).
 *
 *   age 0           flash (accent, ~120 ms); the moon is gone; 12-20 shards leave on its orbital velocity plus an outward impulse
 *   0 .. 2.5 s      the shards tumble, slow and fade (depth scales them: they also move in z)
 *   from 0.15 s     dust grains (phase offsets on the moon's orbit) spread along the orbit and hang there, faint
 *   reformS         the dust gathers back to the moon's live phase; the moon grows out of it (scale 0.35 -> 1, opacity 0 -> 1, eased). Never a pop.
 *
 * Reduced motion: no flash, shards, dust or tumble: the moon fades out in 0.25 s and, reformS later, fades back in over 0.4 s.
 */

export const BLAST = {
  flashT: 0.12, debrisT: 2.5, gatherT: 3, spreadT: 4,
  /** Velocity drag and spin drag (1/s), the dust's peak opacity, how long the cloud counts as an obstacle for the rocket. */
  drag: 1.7, spinDrag: 1.4, dustA: 0.42, cloudT: 1.8,
  maxShards: 20, maxDust: 30,
  reducedOut: 0.25, reducedIn: 0.4,
};

export type Shard = {
  k: number;
  x0: number; y0: number; z0: number; vx: number; vy: number; vz: number;
  /** Starting orientation (the moon's own at the click) and the tumble: axis, initial spin (rad/s). */
  qx: number; qy: number; qz: number; qw: number; ax: number; ay: number; az: number; w0: number;
  s: number;
};
export type Grain = { off: number; jx: number; jy: number; jz: number };
export type Blast = {
  moon: number; t0: number; n: number; reformS: number; reduced: boolean; r: number;
  /** Where the moon was at the click (world, y up): the flash is drawn here. */
  ox: number; oy: number; oz: number;
  shards: Shard[]; dust: Grain[];
};

/** What the renderer is handed each frame (planet3d.PlanetFrame.fx). Preallocated: ScrollTarget rewrites it in place. */
export type MoonFx = {
  /** Per moon: scale and opacity factors (1, 1 = the moon untouched; 0 = gone) and the shard cluster count its blast was built with. */
  moonS: number[]; moonA: number[]; counts: number[];
  /** Per moon: flash x, y, z, radius, opacity (opacity 0 = none). */
  flash: Float32Array;
  /** Stride 11: moon, cluster, x, y, z, qx, qy, qz, qw, scale, opacity. */
  shards: Float32Array; shardN: number;
  /** Stride 4: x, y, z, opacity. */
  dust: Float32Array; dustN: number;
};
export const SHARD_STRIDE = 11, DUST_STRIDE = 4;
export function createFx(moons: number): MoonFx {
  return {
    moonS: Array.from({ length: moons }, () => 1), moonA: Array.from({ length: moons }, () => 1), counts: Array.from({ length: moons }, () => 16),
    flash: new Float32Array(moons * 5),
    shards: new Float32Array(moons * BLAST.maxShards * SHARD_STRIDE), shardN: 0,
    dust: new Float32Array(moons * BLAST.maxDust * DUST_STRIDE), dustN: 0,
  };
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smooth = (k: number) => { const t = clamp(k); return t * t * (3 - 2 * t); };
const easeOut = (k: number) => 1 - (1 - clamp(k)) ** 3;
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Quaternions as [x, y, z, w]. `eulerXYZ` is three.js's Euler order XYZ (what the moon mesh uses). */
export type Q = [number, number, number, number];
export function eulerXYZ(x: number, y: number, z: number): Q {
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}
const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qaxis = (ax: number, ay: number, az: number, ang: number): Q => { const s = Math.sin(ang / 2); return [ax * s, ay * s, az * s, Math.cos(ang / 2)]; };
function qrot(q: Q, x: number, y: number, z: number): [number, number, number] {
  // v' = v + 2 w (u x v) + 2 u x (u x v)
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + (qy * tz - qz * ty), y + qw * ty + (qz * tx - qx * tz), z + qw * tz + (qx * ty - qy * tx)];
}

export type BlastInit = {
  moon: number; /** Blast time on the caller's clock (s). */ t0: number; /** Shard count, the tuned blast strength (1 = shipped), the re-form wait (s). */ n: number; force: number; reformS: number;
  reduced: boolean; seed: number;
  /** Moon centre and orbital velocity (world, y up), its world radius and orientation. */
  x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; q: Q;
  /** Where each shard's cluster sat on the unit moon, xyz per shard (planet3d.shardPlan). */
  cents: ArrayLike<number>;
};
export function createBlast(o: BlastInit): Blast {
  const b: Blast = { moon: o.moon, t0: o.t0, n: o.n, reformS: o.reformS, reduced: o.reduced, r: o.r, ox: o.x, oy: o.y, oz: o.z, shards: [], dust: [] };
  if (o.reduced) return b;
  const rnd = mulberry(o.seed);
  for (let k = 0; k < Math.min(o.n, BLAST.maxShards); k++) {
    const off = qrot(o.q, o.cents[k * 3]! * o.r, o.cents[k * 3 + 1]! * o.r, o.cents[k * 3 + 2]! * o.r);
    // outward from the moon's middle, with enough scatter that the pieces read as irregular rather than a perfect burst
    let dx = off[0] + (rnd() - 0.5) * o.r * 1.1, dy = off[1] + (rnd() - 0.5) * o.r * 1.1, dz = off[2] + (rnd() - 0.5) * o.r * 1.1;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    const sp = (34 + rnd() * 34) * o.force;
    let ax = rnd() - 0.5, ay = rnd() - 0.5, az = rnd() - 0.5;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al; ay /= al; az /= al;
    b.shards.push({
      k, x0: o.x + off[0], y0: o.y + off[1], z0: o.z + off[2],
      vx: o.vx + dx * sp, vy: o.vy + dy * sp, vz: o.vz + dz * sp * 0.8,
      qx: o.q[0], qy: o.q[1], qz: o.q[2], qw: o.q[3], ax, ay, az, w0: (2.2 + rnd() * 4.3) * (rnd() < 0.5 ? -1 : 1),
      s: o.r * (0.85 + rnd() * 0.3),
    });
  }
  for (let j = 0; j < BLAST.maxDust; j++) {
    const u = rnd() * 2 - 1;
    b.dust.push({ off: Math.sign(u) * Math.pow(Math.abs(u), 0.85) * Math.PI, jx: (rnd() - 0.5) * 4, jy: (rnd() - 0.5) * 4, jz: (rnd() - 0.5) * 4 });
  }
  return b;
}

/** The moon's own scale and opacity at `age`; true once the blast is over (the moon is whole again and the caller drops it). */
export function moonLife(b: Blast, age: number, out: { s: number; a: number }): boolean {
  if (b.reduced) {
    if (age < BLAST.reducedOut) { out.s = 1; out.a = 1 - age / BLAST.reducedOut; return false; }
    const k = (age - b.reformS) / BLAST.reducedIn;
    out.s = 1; out.a = k <= 0 ? 0 : clamp(k);
    return k >= 1;
  }
  const g = gather(b, age);
  if (g <= 0.5) { out.s = 0; out.a = 0; return false; } // gone from the click until the dust is half way home
  const m = smooth((g - 0.5) / 0.5);
  out.s = 0.35 + 0.65 * easeOut(m); out.a = m;
  return g >= 1;
}
/** How far the gather has got, 0 to 1 (linear in time; `smooth` of it eases the dust back in). */
export function gather(b: Blast, age: number): number { return clamp((age - b.reformS) / BLAST.gatherT); }
/** Is the moon (or its first wisps) far enough along to count as there for the rocket's avoidance? */
export function moonGone(b: Blast, age: number): boolean {
  return b.reduced ? age < b.reformS + BLAST.reducedIn * 0.5 : age < b.reformS + BLAST.gatherT * 0.75;
}

/**
 * The flash: its size (multiples of the moon's radius) and opacity at `age`; null once it is over. `keep`, here and for the pieces and the dust: how much of what
 * goes round the planet is still out (1: all of it; down to 0 as the planet gathers its moons in to leave). What is left of a broken moon goes in with them,
 * smaller and fainter all the way to nothing: it is never cut off at full strength.
 */
export function flashAt(b: Blast, age: number, out: { k: number; a: number }, keep = 1): boolean {
  if (b.reduced || age < 0 || age >= BLAST.flashT) return false;
  const p = age / BLAST.flashT;
  out.k = 1.2 + 2.2 * easeOut(p);
  out.a = 0.85 * (1 - p) * (1 - p) * keep;
  return true;
}

const drag = (k: number, a: number) => (1 - Math.exp(-k * a)) / k;
export type ShardNow = { x: number; y: number; z: number; q: Q; s: number; a: number };
/** Where shard `sh` is at `age`, its orientation, scale and opacity; false once it has faded out. `keep`: see `flashAt` (its place is drawn in toward the planet's middle as the moons' are). */
export function shardAt(sh: Shard, age: number, out: ShardNow, keep = 1): boolean {
  if (age >= BLAST.debrisT) return false;
  const a = Math.max(0, age), d = drag(BLAST.drag, a);
  out.x = (sh.x0 + sh.vx * d) * keep; out.y = (sh.y0 + sh.vy * d) * keep; out.z = (sh.z0 + sh.vz * d) * keep;
  const ang = sh.w0 * drag(BLAST.spinDrag, a);
  out.q = qmul(qaxis(sh.ax, sh.ay, sh.az, ang), [sh.qx, sh.qy, sh.qz, sh.qw]);
  out.s = sh.s * (1 - 0.3 * smooth(a / BLAST.debrisT)) * keep;
  out.a = (1 - smooth((a - 0.55) / (BLAST.debrisT - 0.55))) * keep;
  return out.a > 0.003;
}

/** A grain's phase offset from the moon's own phase at `age`: spread out along the orbit while it hangs there, drawn back in during the gather. */
export function dustOff(b: Blast, g: Grain, age: number): number {
  return g.off * easeOut(age / BLAST.spreadT) * (1 - smooth(gather(b, age)));
}
/** The dust's opacity at `age`: in from 0.15 s, faint, out as the gather completes. `keep`: see `flashAt`. */
export function dustAlpha(b: Blast, age: number, keep = 1): number {
  if (b.reduced) return 0;
  return BLAST.dustA * smooth((age - 0.15) / 1.0) * (1 - smooth((gather(b, age) - 0.6) / 0.4)) * keep;
}
/** How far a grain's jitter has closed (1 = still scattered). */
export const dustLoose = (b: Blast, age: number) => 1 - smooth(gather(b, age));

/** The debris as one obstacle for the rocket: its middle, radius and depth at `age`; false once it has thinned out. */
export function cloudAt(b: Blast, age: number, out: { x: number; y: number; z: number; r: number }): boolean {
  if (b.reduced || age < 0.1 || age > BLAST.cloudT || !b.shards.length) return false;
  const tmp: ShardNow = { x: 0, y: 0, z: 0, q: [0, 0, 0, 1], s: 0, a: 0 };
  let mx = 0, my = 0, mz = 0, n = 0;
  for (const sh of b.shards) { if (!shardAt(sh, age, tmp)) continue; mx += tmp.x; my += tmp.y; mz += tmp.z; n++; }
  if (n < 3) return false;
  mx /= n; my /= n; mz /= n;
  let far = 0;
  for (const sh of b.shards) { if (!shardAt(sh, age, tmp)) continue; far = Math.max(far, Math.hypot(tmp.x - mx, tmp.y - my)); }
  out.x = mx; out.y = my; out.z = mz; out.r = far * 0.7 + 3;
  return true;
}
