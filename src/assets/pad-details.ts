/** Upper service hose. Local +x right, +y down. The mast pin is (0, 0). */
export const umbilical = {
  pin: [26.43, -27.65],
  hose: 'M0 0 C-1.6 4.3 -4.4 5.2 -6.9 2',
  width: 1.6,
  ferrule: 'M-9.3 -.2 H-7.4 V.65 H-6.1 V2.8 H-7.4 V3.55 H-9.3 Z',
  band: 'M-9.1 .35 H-7.6 V3 H-9.1 Z',
  // [ms from ignition, clockwise degrees, reach, depth]. Scale first, then rotate.
  release: [
    [-180, 0, 1, 1], [-156, 2, .95, 1], [-132, 9, .8, 1], [-103, 30, .75, .95],
    [-68, 68, .74, .72], [-33, 96, .74, .45], [-16, 102, .74, .36], [0, 99, .74, .38],
  ],
} as const

/** Frost in local art units about each flake's centre. */
export const frost = {
  fill: '#fff',
  edge: '#5e5d59',
  width: .9,
  chips: [
    'M-1.55 -.55 L.65 -1.25 L1.55 .35 L-.55 1.25 Z',
    'M-1.75 .35 L.95 -1 L1.55 .55 Z',
    'M-1.25 -1.15 L.68 -.95 L1.4 .25 L.25 1.35 L-1.05 .85 Z',
  ],
  // [ms from liftT, chip, x, y in ship art, vx, vy in px/s, life ms, degrees, deg/s, scale]
  drops: [
    [  0, 0,  6,   40,   -32, -10, 505,  13, -250, 1],
    [ 33, 1,  6.2, 15,   -20,  -5, 565, -48,  340, .90],
    [ 65, 2, 18,   50,    12,  -2, 400,  17,  215, .83],
    [137, 2,  6,   47,   -25,  -5, 475,  57,  290, .82],
    [176, 1,  6,   39,   -14, -12, 460, -14, -390, .78],
    [222, 0, 17.8, 15.5,  14,  -6, 510,  25, -230, .88],
    [319, 2,  6.3, 14,   -38, -12, 550,  34, -325, .94],
    [365, 1,  6,   51,   -30,  -8, 420,  -4,  295, 1],
    [458, 0,  6,   41,   -19,  -2, 500, -31,  320, .76],
  ],
} as const

/** Offsets in CSS px from the frozen release point. Pass age in ms. */
export const driftX = (ms: number, vx: number) => vx * .38 * (1 - Math.exp(-ms / 380))
export const fallY = (ms: number, vy: number) => ms * .001 * (vy + .09 * ms)
export const frostAlpha = (ms: number, life: number) =>
  Math.max(0, Math.min(1, ms / 36, (life - ms) / 150))
