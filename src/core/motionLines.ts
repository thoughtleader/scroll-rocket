/**
 * How the piece that comes for the ship is singled out among pieces alike (sats3d draws it): a few fine strokes of ink trailing it along its way, as the
 * speed lines of an ink sketch are drawn, and the pieces that lie beside its way a step paler while it comes. No colour: ink and paper only.
 * A stroke lies along the way the piece moves on the page and behind it, as long as the piece goes in a set time, so a slow piece has short lines and a
 * still one none. The middle stroke is the longest and begins nearest the piece; the two beside it are shorter and begin farther back, each its own length,
 * as a hand would draw them. They come in over the first of its way, are there while it comes and go with it at the strike.
 * Pure: px on the page, y down, seconds.
 */
import { clamp, smooth } from './math';

/** How many strokes. */
export const LINES = 3;
/**
 * Each stroke: how far to the side of the piece's way it lies, in the piece's half width (above 0: to the right of the way it goes); how long it is, as a
 * share of the longest; and how far behind the piece it begins, in that longest length, on top of the gap every stroke keeps.
 */
export const strokes: readonly (readonly [side: number, long: number, back: number])[] = [[0, 1, 0], [0.95, 0.6, 0.3], [-0.85, 0.76, 0.14]];
/** The gap between the piece and the nearest stroke, px; no stroke lies nearer the way's middle line than this to the side, px (but the middle one). */
export const LINE_GAP = 2, LINE_ASIDE = 2.5;
/** A longest stroke is never longer than this, px, and one shorter than this is not drawn at all, px: a line that short is a dot beside a shard. */
export const LINE_MOST = 30, LINE_LEAST = 4;
/** The marks are all there this long after the piece sets off, s. */
export const LINES_IN = 0.6;

/** How far the marks have come in, 0 to 1, `t` s after the piece set off. */
export const linesShown = (t: number) => smooth(clamp(t / LINES_IN, 0, 1));
/** How long the longest stroke is, px, behind a piece that moves `speed` px/s on the page: what it goes in `secs` s, and nothing where that is too short to read. */
export const lineLength = (speed: number, secs: number) => { const l = Math.min(LINE_MOST, Math.max(0, speed) * Math.max(0, secs)); return l >= LINE_LEAST ? l : 0; };

/**
 * The strokes behind a piece that moves (vx, vy) px/s on the page and is `half` px from its middle to its edge, each as long as it goes in `secs` s by its
 * share: written into `out` four numbers a stroke, from the piece's middle, the end nearer the piece (x, y) and then the far end (x, y). Returns how many
 * were written: LINES, or 0 where there are none (the piece is still or all but, or the length is tuned to nothing).
 */
export function motionLines(out: Float32Array | number[], vx: number, vy: number, half: number, secs: number) {
  const speed = Math.hypot(vx, vy), len = lineLength(speed, secs);
  if (!(len > 0)) return 0;
  // (ux, uy): the way it goes; (-uy, ux): to the right of it, y down
  const ux = vx / speed, uy = vy / speed;
  for (let i = 0; i < LINES; i++) {
    const [side, long, back] = strokes[i]!, off = side === 0 ? 0 : Math.sign(side) * Math.max(LINE_ASIDE, Math.abs(side) * half), from = half + LINE_GAP + back * len, to = from + long * len;
    out[4 * i] = -ux * from - uy * off; out[4 * i + 1] = -uy * from + ux * off;
    out[4 * i + 2] = -ux * to - uy * off; out[4 * i + 3] = -uy * to + ux * off;
  }
  return LINES;
}

/**
 * How near (x, y) lies to the straight way from (ax, ay) to (bx, by): 1 on it, falling evenly to 0 at `reach` px to either side of it and round its ends.
 * The pieces a coming piece is told from are the ones here: between it and the ship. Not one that lies on the coming piece itself: within `clear` px of
 * (ax, ay), where that piece is, it is 0, and it comes in evenly over as far again, so that no paler piece is drawn over the one it is paler for.
 */
export function besideWay(x: number, y: number, ax: number, ay: number, bx: number, by: number, reach: number, clear = 0) {
  if (!(reach > 0)) return 0;
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy, u = len > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / len, 0, 1) : 0;
  const k = clamp(1 - Math.hypot(x - ax - dx * u, y - ay - dy * u) / reach, 0, 1);
  return clear > 0 ? k * clamp(Math.hypot(x - ax, y - ay) / clear - 1, 0, 1) : k;
}
