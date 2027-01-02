// Hinge coordinates are in the satellite group. Offsets below are hinge-local.
export const hinges = [
  { pivot: [-2.8, 0, 0], axis: [0, 0, 1], offset: [-2.8, 0, 0], folded: -Math.PI / 2, open: 0 },
  { pivot: [ 2.8, 0, 0], axis: [0, 0, 1], offset: [ 2.8, 0, 0], folded:  Math.PI / 2, open: 0 },
] as const

// Rows are [age in ms, value, derivative per second]. Cubic Hermite interpolation.
type Keys = readonly (readonly [number, number, number])[]
export const foldKeys = [
  [0, 1, 0], [250, 1, 0], [650, 1, 0],
  [1100, 0, -1.35], [1190, -0.054, 0], [1350, 0.014, 0], [1500, 0, 0], [1900, 0, 0],
] as const
export const driftKeys = [
  [0, 0, 0], [250, 0.10, 0.66], [650, 0.43, 0.84], [1100, 0.76, 0.58],
  [1500, 0.93, 0.31], [1900, 1, 0],
] as const
// Parent XYZ radians. Drift first, then ease into the ordinary moving orientation.
export const releasePose = [0.29, -0.16, -0.09] as const
export const clearPose = [0.81, 0.13, 0.33] as const
export const orientKeys = [
  [0, 0, 0], [1500, 0, 0], [1900, 0.21, 0.95], [2700, 1, 0],
] as const
// A telescoping crossbar. Extend only as the leaves near the stops.
export const armKeys = [
  [0, 5.6 / 14.4, 0], [1050, 5.6 / 14.4, 0], [1100, 1, 0],
  [1190, 1, 0], [1500, 1, 0],
] as const

export function sample(keys: Keys, ms: number): number {
  if (ms <= keys[0]![0]) return keys[0]![1]
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!, b = keys[i]!
    if (ms > b[0]) continue
    const span = b[0] - a[0], t = (ms - a[0]) / span
    return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t)
      + (span * 0.001) * t * (1 - t) * ((1 - t) * a[2] - t * b[2])
  }
  return keys[keys.length - 1]![1]
}

// Apply to one panel on selected releases only. Mix toward paper in the lit result.
export const glint = {
  every: 5,
  armMs: 897,
  peakMs: 940,
  endMs: 1022,
  keys: [[897, 0, 0], [940, 0.76, 0], [1022, 0, 0]],
} as const
export const glintAngle = (Math.PI / 2) * sample(foldKeys, glint.peakMs)
