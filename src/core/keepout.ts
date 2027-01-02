/**
 * The corner button and what goes round the planet. The planet rests above the button at the end of a page, and what orbits it reaches lower than it does: a
 * moon's orbit, a rock on its way in, the wreckage of a satellite. None of that is drawn on the button, nor within a small margin of it. Each kind keeps out
 * in the way that suits it: a moon's orbit is drawn in as far as it must be (pathFit), the visitor stops beside it (stepOut), and whatever is thrown or comes
 * apart, which goes where it goes, passes behind it, smaller and smaller as it nears and gone before it is there (shy). Pure: window px.
 */
import { clamp, smooth } from './math';

export type Box = { l: number; t: number; r: number; b: number };
/**
 * The button as the planet's side last measured it: its box, the margin kept round it, the stretch things shrink over before that, and how far short of its
 * rest the planet begins to draw its moons' orbits in, px. `on`: there is one.
 */
export type Keepout = Box & { on: boolean; clear: number; fade: number; lead: number };

/**
 * How far from its middle each thing that passes behind the button reaches, in the px it is modelled in (sats3d draws them at these): a satellite with its
 * panels out, a plain shard of wreckage, and the ring of a flash as it starts. A rock and a piece that shows what broke are measured from their own solids.
 */
export const SAT_REACH = 8.8, SHARD_REACH = 2, FLASH_REACH = 5;
/** The farthest any place of a solid (loose triangles: x, y, z after each other) is from its middle. */
export const reachOf = (positions: ArrayLike<number>) => { let m = 0; for (let i = 0; i < positions.length; i += 3) m = Math.max(m, Math.hypot(positions[i]!, positions[i + 1]!, positions[i + 2]!)); return m; };

/** How far (x, y) is from the box, px: 0 inside it. */
export const boxGap = (x: number, y: number, b: Box) => Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b));

/**
 * How much of its size something round, `r` px in radius at (x, y), is drawn at near the box: 1 away from it, 0 once its middle is within `clear` px of it.
 * It is never drawn bigger than the room it has (so its edge stays out of the margin wherever its middle is), and it comes down to nothing evenly over the
 * last `fade` px: no step, whatever it does.
 */
export function shy(x: number, y: number, r: number, b: Box, clear: number, fade: number) {
  const room = boxGap(x, y, b) - clear;
  if (room <= 0) return 0;
  return Math.min(1, room / Math.max(r, 1e-6)) * (fade > 0 ? smooth(clamp(room / fade, 0, 1)) : 1);
}

/**
 * The nearest place to (x, y) that is `pad` px or more from the box, left in `out`: (x, y) itself where that already is. For something that is at a place
 * and then at another (the visitor): a place on the button becomes the place beside it.
 */
export function stepOut(x: number, y: number, b: Box, pad: number, out: { x: number; y: number }) {
  out.x = x; out.y = y;
  const l = b.l - pad, t = b.t - pad, r = b.r + pad, bt = b.b + pad;
  if (x <= l || x >= r || y <= t || y >= bt) return out;
  const dl = x - l, dr = r - x, dt = y - t, db = bt - y, least = Math.min(dl, dr, dt, db);
  if (least === dt) out.y = t; else if (least === dl) out.x = l; else if (least === dr) out.x = r; else out.y = bt;
  return out;
}

/**
 * Whether the straight way from (x0, y0) to (x1, y1) stays more than `pad` px off the box all along (the box grown by `pad` on every side, its corners left
 * square, so never less than that). For something let off that goes where it is sent and cannot shrink on its way (a thruster's puff): it is let off, or it is not.
 */
export function wayClear(x0: number, y0: number, x1: number, y1: number, b: Box, pad: number) {
  const l = b.l - pad, t = b.t - pad, r = b.r + pad, bt = b.b + pad, dx = x1 - x0, dy = y1 - y0;
  // the stretch of the way (0 at its start to 1 at its end) that lies between the grown box's sides, across and then down: none of it is left where it is clear
  let a = 0, z = 1;
  if (dx !== 0) { const u = (l - x0) / dx, v = (r - x0) / dx; a = Math.max(a, Math.min(u, v)); z = Math.min(z, Math.max(u, v)); } else if (x0 < l || x0 > r) return true;
  if (dy !== 0) { const u = (t - y0) / dy, v = (bt - y0) / dy; a = Math.max(a, Math.min(u, v)); z = Math.min(z, Math.max(u, v)); } else if (y0 < t || y0 > bt) return true;
  return a > z;
}

/**
 * How much of its size a closed path round a middle may keep and stay `pad` px clear of the box: 1 where it is clear as it is, less where it must be drawn
 * in toward its middle, 0 where the middle itself is not clear. The path is `n` places in order, each (xs[i], ys[i]) from the middle, and what is asked is
 * the most it can be scaled by about that middle (the whole of it alike, so its shape is kept) without touching the box. The middle and the box are in the
 * same px: the box is given from the middle (`b` less the middle's place).
 *
 * Worked out as the first touch of the path, growing from nothing, with the box grown by `pad`: either a place of the path comes to the box's edge, or a
 * corner of the box comes to a stretch of the path between two places. So the answer moves evenly as the middle, the path or the box does: no step.
 */
export function pathFit(xs: ArrayLike<number>, ys: ArrayLike<number>, n: number, b: Box, pad: number) {
  const l = b.l - pad, t = b.t - pad, r = b.r + pad, bt = b.b + pad;
  if (l < 0 && r > 0 && t < 0 && bt > 0) return 0;
  let fit = 1;
  for (let i = 0; i < n; i++) {
    const x = xs[i]!, y = ys[i]!;
    // where the way out from the middle to this place enters the grown box, as a share of that way
    let a = 0, z = fit;
    if (x !== 0) { const u = l / x, v = r / x; a = Math.max(a, Math.min(u, v)); z = Math.min(z, Math.max(u, v)); } else if (l > 0 || r < 0) continue;
    if (y !== 0) { const u = t / y, v = bt / y; a = Math.max(a, Math.min(u, v)); z = Math.min(z, Math.max(u, v)); } else if (t > 0 || bt < 0) continue;
    if (a <= z) fit = a;
  }
  for (let c = 0; c < 4; c++) {
    const px = c & 1 ? r : l, py = c & 2 ? bt : t;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      // the corner as so much of place j and so much of place i: between the two (neither share below 0), the stretch reaches it at the sum of the shares
      const x0 = xs[j]!, y0 = ys[j]!, x1 = xs[i]!, y1 = ys[i]!, d = x0 * y1 - y0 * x1;
      if (Math.abs(d) < 1e-9) continue;
      const u = (px * y1 - py * x1) / d, v = (x0 * py - y0 * px) / d;
      if (u >= 0 && v >= 0 && u + v < fit) fit = u + v;
    }
  }
  return fit;
}
