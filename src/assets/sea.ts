/** Each row is [ms, outward offset in CSS px, width scale, height scale, opacity].
 *  Zero is touchdown, except for the repeating mast light. See NOTES for anchors.
 */
export type SeaKey = readonly [ms: number, dx: number, sx: number, sy: number, alpha: number]

/** Clamped piecewise linear sample of one channel. Keep the SVG paths fixed. */
export function seaValue(keys: readonly SeaKey[], ms: number, channel: 1 | 2 | 3 | 4): number {
  if (ms <= keys[0]![0]) return keys[0]![channel]
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!
    if (ms === b[0]) return b[channel]
    if (ms < b[0]) {
      const a = keys[i - 1]!
      return a[channel] + (b[channel] - a[channel]) * ((ms - a[0]) / (b[0] - a[0]))
    }
  }
  return keys[keys.length - 1]![channel]
}

export const seaInk = {
  // Use non-scaling water strokes, round caps and joins. Only foam and light get fills.
  wash: {
    edge: 35, tone: 'ink', width: 1,
    left: 'M0 -1.4 Q3 -6.8 10 -5.8 M4 -1.1 Q8 -3.6 14 -2.5 M14 -6.2 L16.5 -5.6',
    right: 'M0 -1.5 Q4 -6.6 11 -5.8 M4 -0.9 Q7 -3.6 10 -2.5 M13 -5 L17 -3.7',
    keys: [
      [-500, 0, 0.45, 0.3, 0],
      [-375, 0.5, 0.72, 0.72, 0.64],
      [-285, 1.4, 0.9, 0.95, 0.87],
      [-210, 1.9, 0.96, 0.78, 0.75],
      [-145, 2.3, 1, 1, 0.9],
      [ -60, 3.4, 1.1, 0.68, 0.52],
      [   0, 4, 1.15, 0.35, 0],
    ],
  },
  crest: {
    edge: 29, tone: 'ink', width: 1.15,
    back: 10, front: 7,
    d: 'M-10 0 C-6 0 -3 -2.4 0 -5.6 Q1.2 -1.3 7 0',
    foam: 'M-10 0 C-6 0 -3 -2.4 0 -5.6 Q1.2 -1.3 7 0 L4 2.2 L-7 2.2Z',
    keys: [
      [  0,  0, 0.5, 0.16, 0],
      [ 60,  3.9, 0.63, 0.7, 0.88],
      [140,  8.5, 0.8, 1, 1],
      [240, 13.2, 0.95, 0.92, 1],
      [395, 18.5, 1.08, 0.78, 0.96],
      [550, 22.4, 1.18, 0.6, 0.77],
      [710, 25.4, 1.32, 0.43, 0.45],
      [830, 27.1, 1.4, 0.24, 0.13],
      [900, 28, 1.43, 0.12, 0],
    ],
  },
  // A broken foreground line below the hull, spreading from the landing mark.
  ripples: {
    dy: 4.6, tone: 'muted', width: 0.95,
    d: 'M-56 0 Q-51 1 -46 -0.6 M-40 0 Q-32 1.8 -24 -1.3 Q-19 0.8 -12 0 M-3 -0.2 Q5 1.8 12 -1.5 Q19 1 26 0 M33 0 Q39 1.4 45 -1 Q49 0.7 56 0',
    keys: [
      [-220, 0, 0.5, 0.35, 0],
      [   0, 0, 0.63, 0.75, 0.7],
      [ 180, 0, 0.75, 1, 0.96],
      [ 450, 0, 0.94, 0.84, 0.75],
      [ 740, 0, 1.1, 0.65, 0.49],
      [1020, 0, 1.22, 0.38, 0],
    ],
  },
  // The barge departs to the left. This wake opens to the right.
  wake: {
    edge: 29, tone: 'ink', width: 1,
    d: 'M0 0 Q5 -3.6 11 -2.9 M15 -3.4 Q20 -4.4 26 -4 M4 1.6 Q10 4.2 17 4 M22 4.8 L32 5.3',
    keys: [
      [ 700, 0, 0.24, 0.28, 0],
      [ 940, 0, 0.44, 0.7, 0.52],
      [1320, 0, 0.75, 0.91, 0.82],
      [1780, 0, 1, 1, 0.89],
      [2060, 0, 1.02, 0.97, 0.86],
      [2380, 0, 0.92, 0.86, 0.68],
      [2810, 0, 0.64, 0.58, 0],
    ],
  },
  light: {
    x: 25.45, y: -20.4, tone: 'accent', periodMs: 1600,
    d: 'M-1.4 0 A1.4 1.4 0 1 0 1.4 0 A1.4 1.4 0 1 0 -1.4 0Z',
    keys: [
      [   0, 0, 1, 1, 1],
      [1240, 0, 1, 1, 1],
      [1320, 0, 0.85, 0.85, 0.35],
      [1550, 0, 0.85, 0.85, 0.35],
      [1600, 0, 1, 1, 1],
    ],
  },
} as const
