/**
 * The light on the ship's hull: the heat of a flight home travelling along its belly and cooling into that flight's mark, and the hull coming out of the
 * planet's shadow a surface at a time. Tables and the shader's pieces as the design pack gave them (core/wear steps them, rocketParts3d draws them).
 * Drawing y increases from the nose to the engine. Times are ms on two independent clocks.
 */
export const heatStart = 0.08 // upward crossing of plasmaCur while flopping
// [ms from heatStart, forward y, aft y, belly gain, fin gain]
export const spread = [
  [0,     5,    5,   0,    0],
  [190,   4,    9,   0.87, 0],
  [490,   2.4, 16,   0.94, 0],
  [780,   1.5, 23,   1,    0.20],
  [1180,  1,   29,   1,    1],
] as const

// [ms from the actual flip, cool through y, belly multiplier, fin multiplier, rim gain, reveal earned wear]
export const cooling = [
  [0,     0, 1,    1,    0,    0],
  [155,   9, 0.96, 1,    0,    0],
  [310,  18, 0.77, 0.96, 0,    0.07],
  [500,  24, 0.32, 0.73, 0.36, 0.16],
  [730,  29, 0,    0,    0.85, 0.34],
  [980,  29, 0,    0,    0.42, 0.74],
  [1410, 29, 0,    0,    0,    1],
] as const

export const exitFraction = 0.9 // falling fraction of the high water mark of orbitShade
export const minShadow = 0.32
// [ms after exit trigger, leading fin, steel, porthole, tile field], 1 = fully out
export const sun = [
  [0,    0, 0,    0,    0],
  [60,   1, 0,    0,    0],
  [120,  1, 0.75, 0,    0],
  [160,  1, 1,    0.24, 0],
  [215,  1, 1,    1,    0],
  [270,  1, 1,    1,    0.47],
  [340,  1, 1,    1,    1],
] as const

/** Numeric columns count from 1 after time. Pass a table by reference. */
export function channel(keys: readonly (readonly number[])[], ms: number, col: number): number {
  if (ms <= 0) return keys[0]![col]!
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!, b = keys[i]!
    if (ms <= b[0]!) {
      const p = (ms - a[0]!) / (b[0]! - a[0]!)
      return a[col]! + (b[col]! - a[col]!) * p * p * (3 - 2 * p)
    }
  }
  return keys[keys.length - 1]![col]!
}

/** Start of the first set with room to darken. A saturated ship has no fresh edge. */
export const primary = (startWear: number) => startWear >= 3 ? -1 : 4 * Math.floor(startWear)
export const shownWear = (startWear: number, earned: number, flipMs: number) =>
  startWear + (earned - startWear) * channel(cooling, flipMs, 5)

/**
 * A light passing along the steel side (the planet's reflection on a close pass) and a shadow passing up the hull (a cloud on the way down), from the
 * pack of small details: widths in model units along the hull, strengths as a share of paper or ink. Model y runs from the tail (-) to the nose (+).
 */
export const planetEcho = {
  bend: 3.8, rimWidth: 2.2, shadeWidth: 4.5, shadeOffset: 3.6,
  rimPaper: .30, shadeInk: .235,
  from: -14, to: 16,
} as const
export const cloudShade = {
  softStart: 2.3, softEnd: 10, windowGain: .22, ink: .41,
  from: -24, to: 24,
} as const
/** The gear waits this long with the hatch fully open before the first of it comes out, ms. */
export const openPause = { holdMs: 320 } as const

/** The heat's glow on the tiles: how light its grey is where it is faint (the share of paper in the muted grey) and how much of the tile it covers at its core. */
export const glow = { grey: 0.6, most: 0.8 } as const

// The shader's pieces for fsFor. The uniforms are the ship's; a hull that is steel all round (uSkin 1: the booster, which borrows these shaders) draws none of it.
export const declarations = `
  uniform vec4 uHot, uSun, uSmall;
  uniform float uScarIndex, uRimGain, uCatch;
  float seenScar = 0.0, lastEdge = 0.0;
`

// Insert in the existing scars() loop immediately after its signed distance d. The last hot edge runs round every mark of the set the flight leaves
// (`each` marks from uScarIndex on), so whichever of them faces us shows it.
export const scarMask = (each: number) => `
  if (uRimGain > 0.0 || uHot.z > 0.0) {
    seenScar = max(seenScar, 1.0 - smoothstep(0.0, aa, d));
    float nth = float(i) - uScarIndex;
    if (uScarIndex > -0.5 && nth > -0.5 && nth < ${each.toFixed(1)} - 0.5) {
      lastEdge = max(lastEdge, (1.0 - smoothstep(0.35, 1.55, d)) * smoothstep(0.0, 0.18, t)
               * (1.0 - smoothstep(0.83, 1.0, t)));
    }
  }
`

// Replace the uDim mix, after the lit surfaces and before uFade. Nothing on the hull itself takes a warm colour (the plasma beside it has those): the heat
// is the page's paper brightening the dark tiles, a light grey where it is faint and near the paper's own white at its core, short of it so the hull keeps its shape.
export const surface = `
  float daylight = uSun.w, fire = 0.0, catchLight = 0.0;
  #if KIND == 1
    float steelEdge = 1.0 - smoothstep(0.22, 0.84, abs(dot(n, V)));
    daylight = mix(mix(uSun.w, mix(uSun.z, uSun.y, steelEdge), metal), uSun.z, winM);
    catchLight = 0.56 * winM * uSun.z * (1.0 - uSun.w)
               + 0.25 * metal * steelEdge * uSun.y * (1.0 - uSun.z);
    if (uSkin < 0.5 && ff && (uHot.z > 0.0 || uRimGain > 0.0)) {
      float bow = 4.5 * (1.0 - rd.y);
      float band = smoothstep(uHot.x - 2.3, uHot.x + 2.3, ys - bow)
                 * (1.0 - smoothstep(uHot.y - 2.3, uHot.y + 2.3, ys + bow));
      float belly = smoothstep(0.36, 0.99, rd.y);
      fire = max(uHot.z * band * belly, uRimGain * lastEdge)
           * (1.0 - seenScar) * (1.0 - winM) * (1.0 - metal);
    }
  #elif KIND == 2
    float edgeDist = abs((ys - 18.0) * 0.4872 - (vP.x - 5.7) * 0.8733);
    float edge = 1.0 - smoothstep(0.25, 1.6, edgeDist), lead = edge * uCatch;
    daylight = mix(mix(uSun.w, uSun.y, metal), uSun.x, lead);
    catchLight = 0.74 * lead * uSun.x * (1.0 - uSun.z);
    if (uSkin < 0.5 && uFace < 2.5) {
      fire = uHot.w * edge * smoothstep(uHot.x - 1.6, uHot.x + 1.6, ys)
           * (1.0 - smoothstep(uHot.y - 1.6, uHot.y + 1.6, ys));
    }
  #endif
  if (fire > 0.0) {
    vec3 pale = mix(mix(uMuted, uPaper, ${glow.grey.toFixed(2)}), uPaper, smoothstep(0.0, 0.63, fire));
    col = mix(col, pale, fire * ${glow.most.toFixed(2)});
  }
  col = mix(col, mix(uInk, col, 0.3), uDim * (1.0 - daylight) * (1.0 - 0.9 * winM));
  col = mix(col, uPaper, catchLight * uDim);
`

// After the hull's light and before the mix with uFade. uSmall is the reflection's (model y, strength) and the cloud shadow's (model y, share of ink).
export const smallSurface = `
  #if KIND == 1
  if (uSkin < 0.5 && ff && uSmall.y > 0.0) {
    float dc = hy - uSmall.x - ${planetEcho.bend} * (1.0 - clamp(dot(n, V), 0.0, 1.0));
    float mask = uSmall.y * metal * (1.0 - winM);
    col = mix(col, uInk, ${planetEcho.shadeInk} * mask * (1.0 - smoothstep(0.0, ${planetEcho.shadeWidth}, abs(dc + ${planetEcho.shadeOffset}))));
    col = mix(col, uPaper, ${planetEcho.rimPaper} * mask * (1.0 - smoothstep(0.0, ${planetEcho.rimWidth}, abs(dc))));
  }
  #endif
  #if KIND == 1 || KIND == 2
  if (uSkin < 0.5 && uSmall.w > 0.0) {
    float sky = 1.0 - smoothstep(${cloudShade.softStart}, ${cloudShade.softEnd.toFixed(2)}, abs(hy - uSmall.z));
    col = mix(col, uInk, sky * uSmall.w * mix(1.0, ${cloudShade.windowGain}, winM));
  }
  #endif
`
