/**
 * The gear's jobs once it is out of the hatch: the dish tracks a passing satellite and lets it go, the probe goes to a moon and comes back, the arm
 * looks over a wear mark on the hull, and the relay's four short white pulses. Tables and curves as the design pack gave them (rocketParts3d runs
 * them, flight/sats says when a relay may be tried, sats3d lights the satellite).
 */
// Stage 3 clocks, ms. Angles in radians. Each column eases independently.
// Preserve the existing park, cargo, reduced-motion and emergency gates.
export const gearClock = {
  openingMs: 1300, openPauseMs: 320, deployMs: 2200,
  retractMs: 2000, closeMs: 1100,
} as const;

type Keys = readonly (readonly number[])[];

export function gearEase(ms: number, start: number, end: number): number {
  const s = Math.max(0, Math.min(1, (ms - start) / (end - start)));
  return s * s * (3 - 2 * s);
}

export function gearAt(keys: Keys, ms: number, col = 1): number {
  for (let i = 1; i < keys.length; ++i) {
    const b = keys[i]!;
    if (ms <= b[0]!) {
      const a = keys[i - 1]!;
      return a[col]! + (b[col]! - a[col]!) * gearEase(ms, a[0]!, b[0]!);
    }
  }
  return keys[keys.length - 1]![col]!;
}

// ms, blend from local +Y to the filtered, live satellite bearing.
// Shorten the hold when a track breaks early. Freeze the last valid bearing.
export const dish = {
  keys: [[0, 0], [1600, 1], [7700, 1], [9000, 0]],
  filterMs: 140, minRangePx: 18, minLocalY: -0.1, releaseMs: 7400,
  coastMs: 300, homeMs: 1300, matureMs: 1500,
} as const;

export function dishWeight(ms: number, lostAtMs: number = dish.releaseMs): number {
  const end = Math.min(dish.releaseMs, lostAtMs);
  const coast = end + dish.coastMs;
  return gearAt(dish.keys, Math.min(ms, end)) * (1 - gearEase(ms, coast, coast + dish.homeMs));
}

// At full extension the cradle is at FLOOR_Y + 8.5 + 1.1.
export const probe = {
  // ms, wingK, pylonK
  keys: [[0, 0, 1], [1300, 1, 0], [5220, 1, 0], [7040, 1, 1], [8420, 0, 1]],
  atMoonMs: 3800, leaveMoonMs: 5220, dockMs: 8420,
  minLegPx: 24, maxLegPx: 64, clearPx: 19, maxSpeedPxS: 44,
  cradleY: 6.6, freeScale: 4, attachedScale: 1.5,
} as const;

// Along the line between the live raised cradle and the moon-side station.
// Use a single arc per leg to avoid stopping at wing and pylon cues.
export function probeFraction(ms: number): number {
  return gearEase(ms, 0, probe.atMoonMs) * (1 - gearEase(ms, probe.leaveMoonMs, probe.dockMs));
}

export function probeBowPx(ms: number): number {
  return (ms < probe.leaveMoonMs ? 10 : -8) * Math.sin(Math.PI * probeFraction(ms));
}

// ms, free radial X, free Y, weight of a *real* scar point, fraction of
// the scar length, claw angle per prong. Coordinates in the arm root.
export const inspection = [
  [0,    14,  7, 0, 0.43, 0.27],
  [1040, 13,  1, 0, 0.43, 0.23],
  [1820,  9, -3, 0, 0.43, 0.14],
  [2740,  9, -3, 1, 0.43, 0.06],
  [3160,  9, -3, 1, 0.43, 0.06],
  [4340,  9, -3, 1, 0.76, 0.06],
  [4780,  9, -3, 1, 0.76, 0.06],
  [5780, 10, -3, 0, 0.76, 0.18],
  [6840, 14,  6, 0, 0.76, 0.23],
] as const;

// For a scar on the +Z tiled face. R is the lathe radius at the sampled Y.
export function inspectionAz(x: number, R: number, spinRoll: number): number {
  return spinRoll + Math.atan2(-Math.sqrt(Math.max(0, R * R - x * x)), x);
}

// The relay starts once, at workT = 1.6 seconds if both locks are good.
// ms on, full, release, dark, peak white mix, spot radius in local units.
// Index order is horn, first satellite bus, second bus, glass.
export const relay = [
  [   0,   70,  155,  350, 1,    0.61],
  [ 860,  940, 1020, 1190, 0.98, 1.48],
  [1930, 2000, 2080, 2250, 0.98, 1.48],
  [2950, 3050, 3160, 3380, 1,    1.93],
] as const;

// Each light stays at its full `hold` times as long as the table has it (a tenth of a second at full is a flicker on a body a few px across).
// Its start is kept, so the four still come in the table's uneven beat; `relayHoldMost` is the longest hold at which no two are on at once.
export const relayHoldMost = Math.min(...[0, 1, 2].map((s) => 1 + (relay[s + 1]![0] - relay[s]![3]) / (relay[s]![2] - relay[s]![1]))) - 0.5;
const relayMore = (stop: 0 | 1 | 2 | 3, hold: number) => (relay[stop][2] - relay[stop][1]) * (Math.max(1, Math.min(relayHoldMost, hold)) - 1);

/** When light `stop` is dark again, ms. */
export function relayDark(stop: 0 | 1 | 2 | 3, hold = 1): number {
  return relay[stop][3] + relayMore(stop, hold);
}

export function relayWhite(ms: number, stop: 0 | 1 | 2 | 3, hold = 1): number {
  const k = relay[stop], more = relayMore(stop, hold);
  return k[4] * gearEase(ms, k[0], k[1]) * (1 - gearEase(ms, k[2] + more, k[3] + more));
}

// The dark backing stays confined to each receiver. White is vec3(1).
export const relayOptics = {
  hornScale: 2.1, hornRadius: 0.42, edge: 0.20,
  caseShade: 0.58, glassShade: 0.32,
} as const;

// One coordinate of the screen arc. For X pass (dx,dy), for Y (dy,-dx).
// (dx,dy) runs from the current raised cradle to the live moon centre.
export function probeOffset(ms: number, axis: number, cross: number, radiusPx: number): number {
  const d = Math.max(1e-6, Math.hypot(axis, cross));
  const leg = Math.max(0, d - radiusPx - probe.clearPx);
  return (axis * leg * probeFraction(ms) + cross * probeBowPx(ms)) / d;
}
