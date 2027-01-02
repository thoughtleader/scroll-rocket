/**
 * The planet's two moons: where each is on its orbit, as drawn (ScrollTarget owns their phases and feeds the renderer; the rocket plans round the same
 * places). A tilted circle seen at an angle, never drawn farther from the planet than a cap, and drawn in toward the planet where its orbit would
 * otherwise cross the corner button (moonFit and moonEase, core/keepout). Pure: window px and the planet's own world px.
 */
import { type Box, boxGap, pathFit } from './keepout';
import { clamp, smooth } from './math';

/** The planet's size (its --target-size) the moons' numbers are drawn for; they grow with it. */
export const DRAWN = 64;
/** The moons. `axis` turns the orbit on the screen, `incl` scales the tuned tilt (the near moon runs nearly in the ring's plane, the far one is tipped more),
 * `size` scales the tuned moon size, `ph` is where on the orbit it starts, `seed` shapes the rock, `reach` is how far that rock's furthest lump is from its
 * middle, in the radius a moon is reckoned at (a test builds the rocks and checks). Orbit radii are tuned (inner, outer). */
export const MOONS = [
  { seed: 3, axis: 14, incl: 0.6, size: 1, ph: 0.7, reach: 1.37 },
  { seed: 11, axis: -28, incl: 1.4, size: 0.78, ph: 3.9, reach: 1.28 },
];
/** A moon never shows farther than this from the planet's centre on the screen (px, after perspective and tilt): past CAP0 the distance is eased in toward CAP1. */
export const CAP0 = 92, CAP1 = 110;
/** The orbit radii a host may set (px): the inner moon sits 1.6-2.2 planet radii out, the outer 2.5-3.2. */
export const IN_MIN = 50, IN_MAX = 72, OUT_MIN = 80, OUT_MAX = 100;
/** Nearer moons are bigger by up to this share (the flat drawing; in 3D the camera does it). */
export const NEAR_SCALE = 0.33;

/**
 * What a moon's place is worked out from: the tuned sizes (the planet's --target-size, the two orbit radii, the tilt, the moon size), how far the moons are
 * folded out of the planet (`k`, 0 in to 1 out), whether the 3D camera draws them (`gl`: its distance, and the planet's own depth), how near the planet has
 * come (`appr`, 1 its resting size), the planet's middle as drawn (window px), and how much of its orbit each moon keeps beside the corner button (`fit`).
 */
export type MoonView = { size: number; orbitIn: number; orbitOut: number; tilt: number; moonSize: number; k: number; gl: boolean; camD: number; zp: number; appr: number; cx: number; cy: number; fit: number[] };
/** A moon as drawn: window px and radius, its depth -1 (far) to 1 (near), and the planet-relative world values the renderer gets (y down). */
export type MoonSpot = { x: number; y: number; r: number; z: number; wx: number; wy: number; wz: number; wr: number };

/**
 * Moon `i` on its orbit at phase `p`: a tilted circle (radius R, inclination incl, turned on the screen by axis), window px. z runs -1 (far) to 1 (near).
 * In 3D the depth is R sin(p) cos(incl) and the screen position is the camera's perspective of it (with the planet's own depth), so the rocket's avoidance
 * sees the moons where the renderer draws them. However the orbit tips, a moon is never drawn farther than CAP1 from the planet's centre on the screen
 * (eased in from CAP0), and a wider orbit gets a slightly bigger moon. Last, its place is drawn in toward the planet by `fit`: on the screen only, so its
 * depth, and with that its size and what hides it, stay as they were.
 */
export function moonSpot(i: number, p: number, v: MoonView, out: MoonSpot) {
  const m = MOONS[i]!, big = v.size / DRAWN, R0 = i === 0 ? v.orbitIn : v.orbitOut, R = R0 * big, incl = (clamp(v.tilt * m.incl, 0, 80) * Math.PI) / 180, ax = (m.axis * Math.PI) / 180;
  const u = R * Math.cos(p), w = R * Math.sin(p) * Math.sin(incl), ca = Math.cos(ax), sa = Math.sin(ax);
  const grow = (0.9 + 0.3 * clamp((R0 - IN_MIN) / (OUT_MAX - IN_MIN), 0, 1)) * big ** 0.6;
  out.z = Math.sin(p);
  out.wx = (u * ca - w * sa) * v.k;
  out.wy = (u * sa + w * ca) * v.k;
  out.wz = R * Math.sin(p) * Math.cos(incl) * v.k;
  const f = v.gl ? v.camD / (v.camD - v.zp - out.wz) : 1;
  const d = Math.hypot(out.wx, out.wy) * f;
  const c0 = CAP0 * big * v.appr, c1 = CAP1 * big * v.appr; // the cap grows with the planet's nearness: its orbit is in proportion to its size
  let k = v.fit[i];
  if (d > c0) k! *= (c0 + (c1 - c0) * Math.tanh((d - c0) / (c1 - c0))) / d;
  out.wx *= k!; out.wy *= k!;
  out.x = v.cx + out.wx * f; out.y = v.cy + out.wy * f;
  if (v.gl) {
    out.wr = m.size * v.moonSize * 0.5 * grow;
    out.r = out.wr * f;
  } else {
    out.r = (m.size * v.moonSize * 0.5 * grow) * (1 + NEAR_SCALE * out.z);
    out.wr = out.r;
  }
  return out;
}

/** How many places of an orbit are looked at for its fit, and the px allowed for the bow of the orbit between two of them. */
const FIT_N = 48, BOW = 1;
const fitX = new Float64Array(FIT_N), fitY = new Float64Array(FIT_N), fitAt: MoonSpot = { x: 0, y: 0, r: 0, z: 0, wx: 0, wy: 0, wz: 0, wr: 0 }, fitBox: Box = { l: 0, t: 0, r: 0, b: 0 };
/**
 * How much of its orbit moon `i` keeps for the whole of it to stay `clear` px off the box `b` (the corner button), the moon's own size and lumps counted: 1 wherever
 * the orbit is clear as it stands (most of a page: the planet is then far above the button, and nothing but one distance is worked out), less as the planet
 * comes down beside the button, where the orbit is drawn in just as far as it must be. The orbit is looked at as it is this frame (the planet's place and
 * nearness, how far the moons are folded out), so the answer follows the planet evenly: the moon is never moved at a step, and never goes faster for it (a
 * smaller orbit at the same turn is a slower moon).
 */
export function moonFit(i: number, v: MoonView, b: Box, clear: number) {
  const lump = MOONS[i]!.reach, big = v.size / DRAWN, R = (i === 0 ? v.orbitIn : v.orbitOut) * big * v.k, den = v.camD - v.zp - R;
  // nothing of the orbit can be this far out: the cap, and the moon at its biggest (on the near side), lumps and all
  const reach = CAP1 * big * v.appr + 0.6 * lump * v.moonSize * big ** 0.6 * (v.gl ? (den > 1 ? v.camD / den : 1e9) : 1 + NEAR_SCALE);
  if (boxGap(v.cx, v.cy, b) - clear - BOW > reach) return 1;
  const was = v.fit[i]!;
  let most = 0;
  v.fit[i] = 1;
  for (let j = 0; j < FIT_N; j++) {
    moonSpot(i, (j * 2 * Math.PI) / FIT_N, v, fitAt);
    fitX[j] = fitAt.x - v.cx; fitY[j] = fitAt.y - v.cy; most = Math.max(most, fitAt.r);
  }
  v.fit[i] = was;
  fitBox.l = b.l - v.cx; fitBox.r = b.r - v.cx; fitBox.t = b.t - v.cy; fitBox.b = b.b - v.cy;
  return pathFit(fitX, fitY, FIT_N, fitBox, clear + most * lump + BOW);
}

/**
 * The fit a frame draws moon `i` with. moonFit alone is exact and late: the orbit would be left whole until the planet is a few tens of px short of its rest, and
 * then be drawn in all at once as the planet settles, quicker than the planet itself moves. So it is led up to: over the last `lead` px of the planet's way
 * to its rest (`rest`: the same view with the planet settled at the end of its track) the orbit eases from whole to the fit it will have there, and the
 * exact fit is still the limit all the way. Both follow the planet's place evenly, and so does the lesser of the two.
 */
export function moonEase(i: number, v: MoonView, rest: MoonView, b: Box, clear: number, lead: number) {
  const now = moonFit(i, v, b, clear), u = lead > 0 ? clamp(1 - Math.hypot(rest.cx - v.cx, rest.cy - v.cy) / lead, 0, 1) : 0;
  return u > 0 ? Math.min(now, 1 - (1 - moonFit(i, rest, b, clear)) * smooth(u)) : now;
}
