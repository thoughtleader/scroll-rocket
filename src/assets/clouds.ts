/** Cloud-local CSS px, right and down, before c.k. Opacity weights both stamp passes. */
export type CloudPuff = readonly [x: number, y: number, radius: number, opacity: number];
export type CloudFamily = {
  readonly w: number;
  readonly variants: readonly (readonly CloudPuff[])[];
};

/** Alpha before weighting with the puff opacity, thin and edge. */
export const cloudPasses = { shade: .28, shadowAlpha: .61, lightAlpha: .39 } as const;

/** A high broken thread, a shelf with a level base, or a heavier low bank. */
export const cloudFamilies = {
  high: {
    w: 30,
    variants: [
      [
        [-30, 1, 2.5, .62], [-25, .5, 3.7, .84], [-20, 0, 3.4, .67],
        [-7, -1, 3.5, .76], [-1, -2, 5, 1], [6, -2.4, 4.6, .93],
        [12, -3, 3.6, .79], [17, -4, 2.8, .58], [29, -5, 3, .54],
      ],
      [
        [-30, -4, 3.1, .71], [-25, -3, 4, .94], [-19, -2, 5, 1],
        [-12, -.5, 3.8, .84], [-6, 0, 2.6, .71], [-2, 0, 2, .45],
        [10, -2, 2.6, .57], [15, -3, 3.7, .91], [22, -4, 3.9, .86], [29, -4, 3, .62],
      ],
      [
        [-30, -1, 2.2, .6], [-26, -2, 3.2, .92], [-20, -3, 3.6, .8],
        [-8, -5, 3.6, .93], [-2, -6, 4, .95], [4, -6, 3, .67],
        [1, .5, 2.8, .58], [6, 0, 3.4, .85], [12, -1, 4.2, 1],
        [19, -2.5, 3, .69], [30, -5, 2.5, .62],
      ],
      [
        [-29, -4, 3, .67], [-18, -1, 3.2, .79], [-12, -.5, 4.5, .98],
        [-5, -1, 4.8, 1], [2, -2, 3.6, .85], [8, -2.5, 2.8, .58],
        [20, 1, 2.7, .73], [25, 1, 3.3, .91], [30, 0, 2.6, .65],
      ],
    ],
  },
  middle: {
    w: 32,
    variants: [
      [
        [-32, 0, 4, .69], [-26, -1, 6, .88], [-21, -3, 9, 1],
        [-13, -2, 8, 1], [-7, -6, 13, 1], [1, -3, 9, 1],
        [9, -1, 7, 1], [15, -3, 9, .98], [23, -2, 7.5, .91], [31, 0, 4.5, .76],
      ],
      [
        [-32, 1, 3.5, .62], [-25, 0, 5, .81], [-19, -1, 7, .96], [-10, 0, 6, 1],
        [-4, -3, 9, .96], [3, -4, 11, 1], [10, -8, 12, .97],
        [14, -3, 10, 1], [21, -3, 10, .96], [28, -.5, 6.5, .88], [32, 0, 4, .64],
      ],
      [
        [-32, 0, 5, .82], [-26, -3, 9.5, 1], [-20, -6, 12.5, 1],
        [-13, -4, 10, .96], [-7, -1, 7, 1], [1, 0, 6, .98],
        [9, -3, 9.5, .98], [15, -2, 8, 1], [23, 0, 5.6, .84], [32, 1, 3.3, .64],
      ],
      [
        [-32, 1, 3.6, .71], [-25, -.5, 6.3, .97], [-18, -4, 10, 1],
        [-11, -4, 11, 1], [-3, -1.5, 7.4, 1], [4, -1, 7, .95],
        [11, -4, 11, 1], [17, -5, 10.8, 1], [23, -2, 8, 1], [31, 0, 5, .78],
      ],
    ],
  },
  low: {
    w: 38,
    variants: [
      [
        [-38, -1, 6, .61], [-30, -4, 10, .86], [-23, -8, 15, .89],
        [-18, -2, 14, 1], [-12, -13, 17, 1], [-3, -7, 13, 1],
        [2, 1, 12, .93], [12, -4, 11, .96], [21, -2, 10, .95],
        [30, 1, 8, .74], [38, 2, 5, .56],
      ],
      [
        [-37, -3, 5, .51], [-29, -2, 8, .67], [-20, 0, 9, .86],
        [-11, -4, 12, .94], [-3, -2, 12, 1], [6, -8, 16, .95],
        [13, 1, 14, 1], [18, -14, 18, .9], [24, -9, 14, 1],
        [30, -3, 12, .89], [37, -4, 7, .72],
      ],
      [
        [-38, 1, 6.5, .7], [-32, -2, 11, .94], [-27, -10, 17, .96],
        [-22, -4, 15, 1], [-16, 1, 12, .93], [-7, -4, 13, .96],
        [3, -6, 14, .91], [9, -3, 11, .83], [18, -1, 9, .72],
        [28, -3, 7, .65], [37, -5, 5.5, .55],
      ],
      [
        [-37, 1, 5, .62], [-30, 0, 7, .76], [-23, -4, 11, .94],
        [-15, -4, 12, 1], [-7, -1, 11, .92], [1, -11, 16, 1],
        [7, -1, 14, 1], [12, -9, 16, .98], [17, 3, 14, .95],
        [26, 0, 13, .92], [32, -4, 10, .71], [38, -2, 6, .54],
      ],
    ],
  },
} as const satisfies Record<string, CloudFamily>;

export const cloudBand = (share: number): CloudFamily =>
  share >= .8 ? cloudFamilies.high : share >= .65 ? cloudFamilies.middle : cloudFamilies.low;

/** Local split. Each edge moves out, then rolls back on itself. Scale the lip by w / 38.
 * The lip's x axis points into the opening. Mirror it for the right piece. */
export const cloudSplit = {
  openMs: 340,
  curlFromMs: 50,
  curlMs: 370,
  fadeFromMs: 690,
  fadeMs: 820,
  lip: [
    [0, -2, 8, .95], [6, -6, 6.5, 1], [10, -11, 5.4, 1],
    [11, -16, 4.9, 1], [8, -20, 4.3, 1], [3, -21, 3.6, .97], [.5, -18.5, 2.6, .8],
  ] as const satisfies readonly CloudPuff[],
} as const;

export function cloudRamp(ms: number, start: number, duration: number) {
  const t = Math.min(1, Math.max(0, (ms - start) / duration));
  return t * t * (3 - 2 * t);
}

/** Sample once at contact using the ship's local x. Give the smaller piece more travel. */
export function cloudCut(x: number, w: number) {
  return (x < 0 ? -1 : 1) * Math.min(.4 * w, Math.max(.18 * w, Math.abs(x)));
}
export const cloudTravel = (side: -1 | 1, w: number, cut: number) => side * .59 * w + .42 * cut;
