/**
 * The turn up over the poles (core/orbit): the roll that shows the steel side, the two pairs of side jets and the closer first pass in front of the ring.
 * Pure data from the design study, kept as delivered. Times are ms from the burn's start at the orbit's slow pace; angles are degrees.
 */
/** phaseOf in radians. The mark is the first accepted HALFWAY to POLAR change. */
export const leadPhase = -1.32
export const markPhase = -0.95
export const maxRollRate = 40 // deg/s, including a cancelled lead
export const bankKeys = [
  [-1000,  0],
  [ 1900, 68],
  [ 4600,  0],
] as const // [ms from mark at normal pace, axial roll offset in degrees]

const ease = (p: number) => {
  const k = Math.max(0, Math.min(1, p))
  return k * k * (3 - 2 * k)
}

/** Use the lead clock until the actual burn starts. Save its elapsed ms there. */
export function polarRoll(ms: number, leadMs = 1000): number {
  const a = bankKeys[0], b = bankKeys[1], c = bankKeys[2]
  if (ms >= b[0]) return b[1] * (1 - ease((ms - b[0]) / (c[0] - b[0])))
  const lead = Math.max(0, Math.min(-a[0], leadMs))
  const t = ms < 0 ? ms - a[0] : lead + (ms / b[0]) * (b[0] - a[0] - lead)
  return b[1] * ease(t / (b[0] - a[0]))
}

/** Apply after sampling, including when a predicted mark was missed. */
export function slewRoll(previous: number, wanted: number, dtMs: number): number {
  const step = maxRollRate * Math.max(0, dtMs) / 1000
  return previous + Math.max(-step, Math.min(step, wanted - previous))
}

// Target for the far end in radii, indexed by ms after accepted change.
export const crossing = { start: 0, far: 1.52, release: 1900, end: 3200 } as const
export function polarFar(ms: number, chosen: number): number {
  if (ms < crossing.start || ms >= crossing.end) return chosen
  return crossing.far + (chosen - crossing.far) * ease((ms - crossing.release) / (crossing.end - crossing.release))
}

// [ms, sp] for the two torque couples. Nose exhaust on -sp, tail on +sp.
export const jets = [[240, 1], [1540, -1]] as const
export const emitMs = [0, 17, 33, 50] as const
// rcsPuff fore/aft and side fractions. Space uses e = 0, 130 ms life per puff.
export const nose = [0.48, 0.40] as const
export const tail = [-0.56, 0.55] as const
export const jetSpeed = 0.82 // multiply ex and ey before rcsPuff, keeping its speed scatter

// Measurement only, not interpolation. Reference orbit with a 46 px planet and 1/240 s integration.
// [ms, phase rad, axial roll deg, far radii, orbit ax deg, orbit inc deg, heading deg, tilt deg]
export const polarReference = [
  [-1000, -1.319,  0,    2.800, 54.00, 40.00, -71.51,  34.69],
  [    0, -0.949, 18.68, 2.800, 54.00, 40.00, -53.52,  19.74],
  [  300, -0.791, 28.74, 2.700, 56.90, 41.18, -45.47,  13.77],
  [  900, -0.348, 49.32, 2.295, 68.61, 45.92, -20.19,  -1.16],
  [ 1600,  0.112, 65.97, 1.912, 79.68, 50.41,   6.27, -13.29],
  [ 1775,  0.210, 67.63, 1.845, 81.62, 51.20,  11.66, -15.41],
  [ 1900,  0.276, 68,    1.803, 82.82, 51.68,  15.28, -16.80],
  [ 2800,  0.698, 50.37, 1.711, 88.12, 53.83,  39.58, -25.83],
  [ 3200,  0.861, 35.89, 1.837, 89.23, 54.28,  51.89, -29.75],
  [ 4600,  1.427,  0,    2.318, 90.70, 54.88,  98.86, -34.85],
] as const
