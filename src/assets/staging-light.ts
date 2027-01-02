// Milliseconds from first light. The existing part event is frame time 120.
export const partMs = 120
export const ring = {
  deckY: 17.5, holeY: 19.7, holeH: 2.8, pitchDeg: 36, openDeg: 22, r: 6,
  glintY: 15.1, glintHalfH: 2.4, glintHalfW: 0.92,
  flashRootX: 5, flashReach: 9, cavityR: 5.85, cavityL: 4.4
} as const

// ms, white mix, centre / next pair / outer pair visibility, glint x / white mix,
// flash uK / uOpacity, exhaust reveal, example axial clearance in model units.
export const hotStage = [
  [  0, 0,    0,   0,   0,   -4.0, 0,   .35, 0,   0,   0],
  [ 26, 1,   .94,  0,   0,   -4.0, 0,   .35, 0,   0,   0],
  [ 52, 1,   1,   .81,  0,   -3.5,.17,  .35, 0,   0,   0],
  [ 78, 1,   1,   1,   .91,  -2.2,.81,  .35, 0,   0,   0],
  [ 96, 1,   1,   1,   1,    -1.1,.94,  .54,.52,  0,   0],
  [120, 1,   1,   1,   1,      .5,.72, 1,   .98,  0,   0],
  [160, .94, .95, .82, .6,    2.6,.44,  .86,.76, .05,  .58],
  [200, .8,  .52, .35, .12,   3.9,.08,  .66,.32, .35, 2.33],
  [235, .48, .12, 0,   0,     4.1, 0,   .35, 0,  .78, 4.82],
  [260, 0,   0,   0,   0,     4.1, 0,   .35, 0,   1,  7.15],
  [300, 0,   0,   0,   0,     4.1, 0,   .35, 0,   1, 11.23]
] as const

// Linear position and clearance, smoothstep for the other lanes. Clamp both ends.
export function stageValue(ms: number, lane: 1|2|3|4|5|6|7|8|9|10): number {
  let k = 1
  while (k < hotStage.length - 1 && hotStage[k]![0] < ms) k++
  const a = hotStage[k - 1]!, b = hotStage[k]!
  const t = Math.max(0, Math.min(1, (ms - a[0]) / (b[0] - a[0])))
  return a[lane] + (b[lane] - a[lane]) * (lane === 5 || lane === 10 ? t : t*t*(3-2*t))
}

// On the rotating cylinder, local angle 0 is +z. Latch once on ignition.
export function frontOpening(rollDeg: number): number {
  return ((Math.round(-rollDeg / ring.pitchDeg) % 10) + 10) % 10
}
export function openingGain(ms: number, index: number, front: number): number {
  const d = Math.abs(index - front)
  return stageValue(ms, d === 0 ? 2 : d === 1 || d === 9 ? 3 : 4)
}
