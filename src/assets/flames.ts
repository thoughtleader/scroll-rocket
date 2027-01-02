// Visual targets at the active nozzle. Positions in Flame3 scales, times in ms.
// ms, len, wid, core length fraction, th, core uHeat, edge paper mix, opacity, dying
type Key = readonly [number,number,number,number,number,number,number,number,number]
export const envelopes = {
  ignition: [
    [  0,  0, .42,.28, 0,  0, .30, 0, 0],
    [ 58,.34, .64,.44,.32,.6, .12,.88,0],
    [115,.16, .55,.30,.16,.2, .20,.42,.5],
    [180,.58,1.23,.53,.64,.92,.03, 1, 0],
    [275,.43,1.06,.41,.49,.68,.05,.86,.2],
    [430,.82,1.55,.56,.72,.80,.01,.97,0],
    [650,1.04,1.67,.57,.85,.87,0,1,0],
    [900,1.43,1.75,.62,.96,.94,0,1,0]
  ],
  air: [
    [  0,1.43,1.75,.62,.96,.94,0,1,0],
    [100,1.98,1.58,.65,1,.93,0,1,0],
    [215,2.46,1.37,.69,1,.96,0,1,0],
    [350,2.82,1.13,.70,1,.99,0,1,0],
    [500,3.18,1.02,.72,1,.99,0,1,0],
    [700,3.37,1.00,.74,1,1,0,1,0],
    [900,3.31,1.04,.73,.98,.98,0,.99,0],
    [1100,3.39,1.02,.73,1,1,0,1,0]
  ],
  high: [
    [  0,3.39,1.02,.73,1,1,0,1,0],
    [100,3.02,1.20,.64,.86,.87,.04,.94,0],
    [240,2.66,1.46,.58,.76,.75,.14,.86,0],
    [390,2.31,1.76,.49,.65,.65,.21,.77,0],
    [535,2.08,1.99,.41,.56,.56,.26,.73,0],
    [690,1.93,2.10,.35,.48,.49,.29,.70,0],
    [840,1.90,2.11,.34,.47,.47,.30,.68,0],
    [980,1.94,2.12,.34,.47,.46,.30,.68,0]
  ],
  brake: [
    [  0,  0, .6,.33,0,0,.28,0,0],
    [ 60,1.18,1.4,.56,.48,.66,.10,.84,0],
    [145,3.46,1.75,.76,1.11,.97,0,1,0],
    [240,4.92,1.87,.87,1.25,1,0,1,0],
    [405,4.71,1.83,.86,1.22,1,0,1,0],
    [555,3.15,1.61,.68,.85,.80,.06,.9,.24],
    [685,1.21,1.06,.48,.41,.48,.14,.66,.76],
    [800,0,.4,.30,0,0,.19,0,0]
  ],
  landing: [
    [  0,0,.42,.30,0,0,.25,0,0],
    [160,1.76,1.12,.55,.92,.84,0,1,0],
    [360,1.36,.91,.51,.68,.70,.02,1,0],
    [610,1.04,.82,.47,.56,.61,.03,.98,0],
    [810,.83,.77,.43,.49,.59,.02,.97,0],
    [860,.36,.52,.35,.27,.36,.08,.71,.72],
    [910,.68,.72,.50,.47,.66,.02,.96,.25],
    [960,.28,.46,.31,.22,.31,.12,.68,.85],
    [1000,0,.32,.25,0,0,.18,0,0]
  ]
} as const satisfies Record<string, readonly Key[]>
export type Burn = keyof typeof envelopes

// ms since actual cutoff, neutral white mix at engine lip, band width in model units
export const cooling = [
  [0,.92,1.35],[60,.83,1.25],[140,.67,1.1],[225,.49,.98],
  [320,.32,.88],[430,.16,.72],[550,.06,.56],[680,0,.4]
] as const
export const coolingGain = { ignition: .54, air: .86, high: .58, brake: 1, landing: .88 } as const

function sample(keys: readonly (readonly number[])[], t: number, col: number): number {
  let k = 1
  while (k < keys.length - 1 && keys[k]![0]! < t) k++
  const a = keys[k-1]!, b = keys[k]!
  const u = Math.max(0, Math.min(1, (t-a[0]!) / (b[0]!-a[0]!)))
  return a[col]!+(b[col]!-a[col]!)*u*u*(3-2*u)
}
export function flameValue(burn: Burn, ms: number, col: 1|2|3|4|5|6|7|8): number {
  return sample(envelopes[burn],ms,col)
}
export function coolValue(burn: Burn, msAfterCut: number, col: 1|2): number {
  if (msAfterCut < 0) return 0
  return sample(cooling,msAfterCut,col)*(col===1 ? coolingGain[burn] : 1)
}
// The narrow column benefits from a quieter tip. Zero all movement in reduced motion.
export const flameMove = { ignition: .74, air: .38, high: .55, brake: .58, landing: .46 } as const

// The engine end's strengths, as core/tune last read them from the page (the flame and the hull are handed their frames by code that does not
// know the tune, so they read them here). heart: how much of the pale accent the flame's hot middle keeps where it used to burn out to the
// paper's white, with a deeper line down its axis and, in vacuum, a firmer edge (0: as it was). stern: how much of the three engine mouths
// and the darker rim the ship's stern shows from behind (0: a plain disc).
export const engineEnd = { heart: .7, stern: 1 }
// The heart's deeper line: how far toward the accent the first third of the axis goes at full heart. The vacuum edge: its opacity at full heart
// over the plume's own (a plume in vacuum is drawn at under half strength, which is why its pale bell is lost on paper).
export const heartLine = .6, heartEdge = .85

// The two flames drawn whole, as core/tune last read them. close: how far the booster's pale core goes over into the flame's own colour down its
// length, in air and at the landing burn, so that its two sides read as one tongue (0: as it was). bell: how much the ship's plume above the clouds
// leaves the nozzle at the nozzle's own width and swells out from there (0: as it was).
export const flameWhole = { close: .7, bell: 1 }
// The booster's core is gone by this share of the flame's length, starting to go at `closeFrom`; a flame narrower than about 12 px (none of the rule
// from `closeThin[1]` px up, all of it from `closeThin[0]` down) has this share of it taken out all the way up to the nozzle as well. The skin, which
// is then seen where the pale core was, gives up `closeTrim` of its strength, so that the fill does not add to the accent the flame lays on the paper.
export const closeFrom = .08, closeAt = .4, closeThin = [9, 14] as const, closeThinShare = .7, closeTrim = .34
// The ship's plume is out to its full width this far down it, and its rim line is all in this far down.
export const bellTo = .34, bellLine = .2
