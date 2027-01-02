// Progress, light azimuth (degrees), sphere's ring-shadow gain.
// Last two columns are derivatives per unit progress for smooth interpolation.
export const dayKeys = [
  [0,     -22, 0.48,   0,    0],
  [1 / 3,  14, 0.82, 174,  0.9],
  [1 / 2,  70, 1.00,   0,    0],
  [2 / 3,  28, 0.85, -184, -1.1],
  [1,     -30, 0.40,   0,    0],
] as const

// Column 1 feeds PlanetFrame.light. Column 2 feeds sphereMat.uShadow when enabled.
export function dayValue(progress: number, column: 1 | 2): number {
  if (progress <= 0) return dayKeys[0][column]
  for (let i = 1; i < dayKeys.length; i++) {
    const a = dayKeys[i - 1]!, b = dayKeys[i]!
    if (progress > b[0]) continue
    const w = b[0] - a[0], t = (progress - a[0]) / w
    return a[column] + (b[column] - a[column]) * t * t * (3 - 2 * t)
      + w * t * (1 - t) * ((1 - t) * a[column + 2]! - t * b[column + 2]!)
  }
  return dayKeys[dayKeys.length - 1]![column]
}

// The existing unit uL = normalize(-cos(az), 0.3, sin(az)).
// Reference area of the unlit disc in a head-on orthographic view.
export const nightFraction = (degrees: number) =>
  (1 - Math.sin(degrees * Math.PI / 180) / Math.sqrt(1.09)) * 0.5

// Fraction of the moon's radius, then peak input to toonLight's shadow channel.
export const moonShadow = { core: 0.62, edge: 1.08, strength: 0.78 } as const

// ---- Added for the live scene; everything above is the pack as delivered. ----

/** The light never goes further behind the planet than this (degrees): below it the lit limb in the window is too thin and the planet reads as a dark mass beside the text (the table ends at -30). */
export const DAY_FLOOR = -18
/** The light's angle at the very top of the page (degrees). The table starts at -22, a planet mostly in its own night: the first thing a reader sees should be broadly lit, so the top starts here and joins the table by the first third. */
export const DAY_DAWN = 8
/** How much of the night side's ink is taken back at the two ends of the page, where the night is widest (0 = none): it stays a grey, not a black. */
export const DAY_LIFT = 0.3
/** The top of the page is pale: this much of the bands' and streaks' ink is held back there, all of it in by the first third. */
export const DAY_PALE = 0.5
/** And its light is broad there: every tone of the light (the shaded step, the night, a cast shadow) is brought this far back toward the surface's own colour. */
export const DAY_SOFT = 0.45
/** The light settles on a new place in the page over about this long (s). */
export const DAY_EASE = 0.35

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** The table's light angle with the top of the page raised to `dawn`: all of the raise at the top, none of it from the first third on, and rising all the way between. */
export const dayAngle = (progress: number, dawn = DAY_DAWN) => { const t = Math.min(1, Math.max(0, progress * 3)); return dayValue(progress, 1) + (dawn - dayKeys[0][1]) * (1 - t * t) }
/** The planet's light angle at a reading progress: the table's (from `dawn` at the top), never under `floor`, mixed in by `strength` over the fixed angle (0 = the fixed light). */
export const dayLight = (progress: number, fixed: number, strength: number, floor = DAY_FLOOR, dawn = DAY_DAWN) =>
  lerp(fixed, Math.max(floor, dayAngle(progress, dawn)), Math.min(1, Math.max(0, strength)))
/** The gain on the ring's shadow on the disc (1 at strength 0, as before). */
export const dayShade = (progress: number, strength: number) => lerp(1, dayValue(progress, 2), Math.min(1, Math.max(0, strength)))
/** How pale the surface is, 0 to 1: full at the top of the page, gone by the first third. */
export const dayPale = (progress: number, strength: number) => (1 - ramp(0, 1 / 3, progress)) * Math.min(1, Math.max(0, strength))
/** How far the night side is lightened, 0 to 1: with the light behind the planet (a negative angle), most at the floor. */
export const dayLift = (degrees: number, strength: number, floor = DAY_FLOOR) =>
  ramp(0, 1, degrees / Math.min(-1, floor)) * Math.min(1, Math.max(0, strength))

/**
 * One frame of a value on its way to `target`. The light's values go straight to where the reader now is, not back through the table: a jump from the end of
 * the page to its top turns the light a few degrees, and never sweeps it through noon on the way.
 */
export const dayEase = (v: number, target: number, dt: number, tau = DAY_EASE) => v + (target - v) * (1 - Math.exp(-Math.max(0, dt) / tau))

/** The unit vector toward the light for an angle, into `out` (x right, y up, z toward the viewer). */
export function lightDir(degrees: number, out: { x: number; y: number; z: number }) {
  const az = degrees * Math.PI / 180, x = -Math.cos(az), y = 0.3, z = Math.sin(az), l = Math.hypot(x, y, z)
  out.x = x / l; out.y = y / l; out.z = z / l
  return out
}

/**
 * A moon's shadow at a point of the planet or its rings, 0 to moonShadow.strength, as the shaders work it out: the moon stands between the
 * point and the light, and the point is within the moon's radius of the line through the moon along the light (soft from `core` to `edge`).
 * All in planet radii from the planet's centre; `L` is the unit vector toward the light.
 */
export function moonCast(p: { x: number; y: number; z: number }, m: { x: number; y: number; z: number; r: number }, L: { x: number; y: number; z: number }) {
  if (m.r <= 0) return 0
  const vx = m.x - p.x, vy = m.y - p.y, vz = m.z - p.z, a = vx * L.x + vy * L.y + vz * L.z
  if (a <= 0) return 0
  const d = Math.hypot(vx - a * L.x, vy - a * L.y, vz - a * L.z)
  return moonShadow.strength * (1 - ramp(moonShadow.core * m.r, moonShadow.edge * m.r, d))
}
