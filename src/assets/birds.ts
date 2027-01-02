/** One closed silhouette. Twelve (x,y) pairs in CSS px, right and down.
 * Left tip, two cubic arcs to the right tip, two back along the underside.
 * Close the fourth cubic with the first pair. */
export type WingPoints = readonly [
  number, number, number, number, number, number, number, number,
  number, number, number, number, number, number, number, number,
  number, number, number, number, number, number, number, number,
];
export type SkyBird = {
  readonly dx: number;
  readonly height: number;
  readonly opacity: number;
  readonly phaseMs: number;
  readonly beatMs: readonly [number, number, number, number, number, number, number];
  readonly delayMs: number;
  readonly poses: readonly [WingPoints, WingPoints, WingPoints, WingPoints, WingPoints, WingPoints];
};

/** Pose order: glide, lift, press, low, recovery, bank. The smaller bird trails. */
export const skyBirds = [
  {
    dx: 0, height: 79, opacity: .9, phaseMs: 0,
    beatMs: [0, 125, 220, 310, 420, 535, 2580], delayMs: 45,
    poses: [
      [
        -5.9,-1.5, -3.8,-3.2, -1.7,-2.7, 0,-.6, 1.5,-2.9, 3.9,-3.7, 5.9,-2.4,
        3.4,-2.5, 1.8,-1.5, 0,1.3, -1.9,-1.1, -3.6,-2.1,
      ],
      [
        -4.4,-4.8, -2,-4.7, -.8,-2.6, 0,-.5, .9,-3, 2,-4.9, 4.4,-5.2,
        2.7,-4, 1.8,-1.3, 0,1.6, -1.8,-1.6, -2.7,-3.8,
      ],
      [
        -5.9,-.6, -4,-2.7, -2.2,-2.2, 0,-.8, 2.1,-2.5, 4.2,-3, 5.9,-1.1,
        3.7,-1.8, 2,-.8, 0,1.1, -2.2,-.5, -4,-1.6,
      ],
      [
        -5.1,2.9, -4.7,-.4, -2.2,-1.9, 0,-.65, 2.5,-2.2, 4.4,-.5, 5.2,2.4,
        3.7,.4, 2.1,-.5, 0,1.1, -2.4,-.3, -3.9,.7,
      ],
      [
        -4.6,.8, -4,-2.2, -2.4,-3.2, 0,-.5, 1.6,-3.6, 3.3,-3.1, 4.8,-.1,
        3.7,-.8, 2.1,-1.9, 0,1.25, -2.4,-1.5, -3.2,-1.1,
      ],
      [
        -4.3,2.1, -4,-.4, -2.6,-1.2, -.5,-.6, -.4,-3.8, 1.1,-5.4, 3.5,-5.7,
        1.6,-4.3, 1.2,-2.2, .8,1.1, -1.9,-.1, -3.3,.6,
      ],
    ],
  },
  {
    dx: 21, height: 91, opacity: .8, phaseMs: 1310,
    beatMs: [0, 105, 195, 275, 375, 475, 2210], delayMs: 145,
    poses: [
      [
        -4.8,-2.5, -2.9,-3, -1.6,-2.5, 0,-.5, 1.2,-1.9, 3.4,-2.3, 4.7,-1.1,
        2.8,-1.5, 1.4,-.5, 0,1.25, -1.8,-1.2, -2.9,-2.1,
      ],
      [
        -4,-4.5, -2.4,-4.3, -.7,-2.6, 0,-.55, .9,-2.4, 2.1,-3.7, 4.1,-3.8,
        2.4,-2.8, 1.7,-.9, 0,1.45, -1.7,-1.5, -2.8,-3.4,
      ],
      [
        -4.9,-1.8, -3,-2.4, -1.8,-1.7, 0,-.7, 1.4,-1.5, 3.2,-1.7, 4.9,-.3,
        3.2,-.5, 2,-.3, 0,1.1, -2.2,-.7, -3.5,-1.1,
      ],
      [
        -4.3,1.4, -3.3,-.8, -2.2,-1.9, 0,-.65, 2.1,-1.55, 3.8,.3, 4.2,2.6,
        2.5,.8, 1.9,.2, 0,1.05, -1.8,-.5, -3,.4,
      ],
      [
        -4,-.6, -3.2,-2.9, -1.7,-3.5, 0,-.5, 1.8,-2.6, 3.6,-1.9, 4.1,.6,
        2.8,-.8, 1.6,-.6, 0,1.25, -1.9,-1.9, -2.8,-1.4,
      ],
      [
        -3.6,1.5, -3.3,-.3, -2.1,-1.3, -.4,-.6, -.2,-3.4, 1.7,-4.4, 3.7,-4.5,
        1.9,-3.5, 1.4,-2.1, .7,1.05, -1.6,-.1, -2.8,.5,
      ],
    ],
  },
] as const satisfies readonly SkyBird[];

export const birdSpeed = 24; // px/s to the left

/** Milliseconds after each bird reacts, x and y displacement, bank mix, scale, opacity. */
export const birdEscape = [
  [0,     0,   0,   0,    1,    1],
  [100,  -2.7, -.6, .35,  .99,  1],
  [255,  -8,  -4,   1,    .96,  1],
  [450, -17, -12,   1,    .88,  1],
  [730, -33, -27,   1,    .75,  .8],
  [980, -49, -42,   1,    .62,  0],
] as const;

/** Fractional pose index for one beat and a long glide. Use glide for the endpoint of recovery. */
export function birdBeat(bird: SkyBird, elapsedMs: number) {
  const keys = bird.beatMs;
  const t = (Math.max(0, elapsedMs) + bird.phaseMs) % keys[6];
  if (t >= keys[5]) return 0;
  let i = 0;
  while (t >= keys[i + 1]!) i++;
  return i + (t - keys[i]!) / (keys[i + 1]! - keys[i]!);
}

/** One coordinate at a time. Hold beat at reaction time as bank rises to one. */
export function birdPoint(bird: SkyBird, beat: number, index: number, bank = 0) {
  const i = Math.floor(beat);
  const a = bird.poses[i]![index]!;
  const b = bird.poses[(i + 1) % 5]![index]!;
  const p = a + (b - a) * (beat - i);
  return p + (bird.poses[5][index]! - p) * bank;
}
