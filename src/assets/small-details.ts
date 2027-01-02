/** Elapsed ms, then one or more scalar channels. Values hold at both ends. */
type Track = readonly (readonly number[])[];

export function detailAt(track: Track, ms: number, column = 1, linear = false): number {
  for (let i = 1; i < track.length; ++i) {
    const b = track[i]!;
    if (ms <= b[0]!) {
      const a = track[i - 1]!;
      const t = Math.max(0, (ms - a[0]!) / (b[0]! - a[0]!));
      return a[column]! + (b[column]! - a[column]!) * (linear ? t : t * t * (3 - 2 * t));
    }
  }
  return track[track.length - 1]![column]!;
}

/** Front side of the orbit, centre separation in projected planet radii.
 * A pale, bowed limb and its soft grey underside cross the exposed steel.
 * Track columns give model y and a common multiplier for both edges. */
export const planetEcho = {
  maxR: 1.85, minRollDeg: 40, perPass: 1, cooldownMs: 15000,
  bend: 3.8, rimWidth: 2.2, shadeWidth: 4.5, shadeOffset: 3.6,
  rimPaper: .30, shadeInk: .235,
  track: [[0, -14, 0], [150, -8, .86], [350, 0, 1], [550, 8, .82], [750, 16, 0]],
} as const;

/** One ordinary, unobstructed layer-1 dot on the projected flight path.
 * Columns are elapsed ms and how far to mix towards the target size and opacity. */
export const starPass = {
  layer: 1, diameterPx: 3.5, alpha: .82, missPx: 2,
  minSpeed: 31, maxSpeed: 56, aheadMs: 720, cooldownMs: 30000, perFlight: 1,
  track: [[0, 0], [280, 1], [1160, 1], [1440, 0]],
} as const;

/** A single far diagonal, CSS px/s right and down. Point zero is the head.
 * Columns are elapsed ms, peak opacity and trail length in CSS px.
 * One chance a flight; a flight that wins it may see `perFlight`, `againMs` apart,
 * each on a quiet lap with no act for `actClearMs` before it or due after it. */
export const farMeteor = {
  layer: 0, vx: -108, vy: 48, count: 18, headPx: 2.15, endPx: 1.14,
  quietMs: 45000, rollChance: .2, perFlight: 2, againMs: 180000, actClearMs: 10000, clearancePx: 36,
  track: [[0, 0, 0], [85, .33, 6], [195, .44, 12], [350, .38, 12], [470, .15, 8], [540, 0, 3]],
} as const;

/** Staggered samples of the same falling head. Returns age along the tail in seconds. */
export function meteorLag(ms: number, index: number): number {
  const tail = detailAt(farMeteor.track, ms, 2);
  return (index / (farMeteor.count - 1)) * tail / Math.hypot(farMeteor.vx, farMeteor.vy);
}

/** Five existing circles, left to right. Scale about each wheel's own centre.
 * The truck stays level. Time starts at WORK.clear.hand. */
export const tyreLoad = {
  cx: [2.8, 10, 18.8, 26, 34.8], cy: 26.93, radius: 2.63,
  weight: [.84, 1, .93, .62, .18],
  track: [[0, 0], [58, .31], [108, .115], [140, .15]],
} as const;

export function tyreScaleX(ms: number, wheel: number): number {
  return 1 + tyreLoad.weight[wheel]! * detailAt(tyreLoad.track, ms);
}

/** Ordinary attached jobs only. Same single hold as gearClock.openPauseMs.
 * Columns after ms are hatchK and depK, both linear before the existing easing. */
export const openPause = {
  holdMs: 320, maxRad: 104 * Math.PI / 180,
  track: [[0, 0, 0], [1300, 1, 0], [1620, 1, 0], [3820, 1, 1]],
} as const;

export function capAngle(ms: number, capSide: number): number {
  const k = detailAt(openPause.track, ms, 1, true);
  return -capSide * openPause.maxRad * k * k * k * (k * (k * 6 - 15) + 10);
}

/** A cloud climbing relative to the returning ship. Linear model y and
 * eased ink mix. Live time follows the projected cloud centre. */
export const cloudShade = {
  minThin: .5, maxLeanDeg: 26, maxOffset: .58, perReturn: 1,
  softStart: 2.3, softEnd: 10, windowGain: .22,
  track: [[0, -24, 0], [75, -14, .27], [180, 0, .41], [285, 14, .27], [360, 24, 0]],
} as const;

/** CSS y down. pxPerY is the projected vertical length of one upright model unit. */
export function cloudClock(shipY: number, cloudY: number, pxPerY: number): number {
  return 180 + 7.5 * (shipY - cloudY) / Math.max(.01, pxPerY);
}

/** In the shared fragment shader, declare uniform vec4 uSmall.
 * Insert this block just before the mix with uFade. */
export const smallSurface = `
  #if KIND == 1
  if (ff && uSmall.y > 0.0) {
    float dc = hy - uSmall.x - ${planetEcho.bend} * (1.0 - clamp(dot(n, V), 0.0, 1.0));
    float mask = uSmall.y * metal * (1.0 - winM);
    col = mix(col, uInk, ${planetEcho.shadeInk} * mask * (1.0 - smoothstep(0.0, ${planetEcho.shadeWidth}, abs(dc + ${planetEcho.shadeOffset}))));
    col = mix(col, uPaper, ${planetEcho.rimPaper} * mask * (1.0 - smoothstep(0.0, ${planetEcho.rimWidth}, abs(dc))));
  }
  #endif
  #if KIND == 1 || KIND == 2
  if (uSmall.w > 0.0) {
    float sky = 1.0 - smoothstep(${cloudShade.softStart}, ${cloudShade.softEnd.toFixed(2)}, abs(hy - uSmall.z));
    col = mix(col, uInk, sky * uSmall.w * mix(1.0, ${cloudShade.windowGain}, winM));
  }
  #endif
`;
