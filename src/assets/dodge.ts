// The step aside from a piece of wreckage: the dodge half of the dodge-salvage drawing, as delivered (the arm's salvage is not here).
// Window and swarm +Y down. All clocks in ms.
type Keys = readonly (readonly number[])[];

export function debrisEase(ms: number, from: number, to: number): number {
  const u = Math.max(0, Math.min(1, (ms - from) / (to - from)));
  return u * u * (3 - 2 * u);
}

export function debrisAt(keys: Keys, ms: number, column = 1, linear = false): number {
  for (let i = 1; i < keys.length; ++i) {
    const b = keys[i]!;
    if (ms <= b[0]!) {
      const a = keys[i - 1]!;
      const s = linear ? Math.max(0, (ms - a[0]!) / (b[0]! - a[0]!)) : debrisEase(ms, a[0]!, b[0]!);
      return a[column]! + (b[column]! - a[column]!) * s;
    }
  }
  return keys[keys.length - 1]![column]!;
}

// t=0 when the fragment commits. It crosses the undisturbed pivot at 1250.
// A short push can miss the clearance margin. Only a physical hit triggers loss.
export const dodge = {
  crossingMs: 1250, releaseMs: 1770, endMs: 3110,
  minimumWarningMs: 900, minRangePx: 38, minRangeRadii: 4.8,
  maxRangePx: 72, minLateralDot: 0.88, failChance: 0.2,
  // ms, uAp, lateral displacement fraction, clockwise heading delta in degrees.
  keys: [
    [   0, 0.86, 0,  0],
    [ 165, 1,    0,  0],
    [ 220, 1,    0,  0],
    [ 885, 1,    1,  4],
    [1460, 1,    1,  4],
    [3110, 0.86, 0,  0],
  ],
  // One paired firing. Feed both ports on each of these three ticks.
  jetMs: [220, 248, 276],
  puff: { lifeMs: 150, pxS: 140, s0: 0.52, s1: 1.02, alpha: 0.88 },
} as const;

// Relative separation in one axis. Start with the observed approach velocity,
// continue through the vacant slot at constant velocity after the crossing.
export function committedAxis(ms: number, dx: number, dvPxS: number): number {
  const u = Math.max(0, ms) / dodge.crossingMs;
  const a = Math.max(0, 1 - u);
  return dx * (1 - u) + u * a * a * (dx + dvPxS * dodge.crossingMs / 1000);
}

export function dodgeDistance(radiusPx: number, shortPush: boolean): number {
  return shortPush ? 0.48 * radiusPx : Math.max(19, 2.25 * radiusPx);
}

// Only commit if the existing motion is already close to crossing.
// A valid lateral direction is ±(-dy, dx)/range, chosen for clear space.
export function canCommit(dx: number, dy: number, dvx: number, dvy: number,
  radiusPx: number, rightX: number, rightY: number): boolean {
  const range = Math.hypot(dx, dy);
  const t = dodge.crossingMs / 1000;
  return range >= Math.max(dodge.minRangePx, dodge.minRangeRadii * radiusPx)
    && range <= dodge.maxRangePx
    && Math.abs(-dy * rightX + dx * rightY) >= range * dodge.minLateralDot
    && Math.hypot(dx + t * dvx, dy + t * dvy) <= range * 0.25;
}

// The porthole's start at the first sign of the piece: opening from 0.86 to 1 is one px on a ship this small, so the iris first pinches almost
// shut and then springs wide, which is a change of tone a reader can see. ms since the alarm began, share of `depth` the iris is shut by.
export const flinch = {
  depth: 0.66,
  keys: [[0, 0], [80, 1], [230, 1], [400, 0]],
} as const;

/** How far the iris is pinched `ms` after the alarm began, 0 (not at all) to 1 (by the whole of `flinch.depth`). */
export function flinchAt(ms: number): number {
  return ms < 0 || ms >= flinch.keys[flinch.keys.length - 1]![0] ? 0 : debrisAt(flinch.keys, ms);
}
