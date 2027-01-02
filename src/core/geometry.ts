/** Where things are: the lane, the pad and its heights, the hull's own points. Pure: all of it read from the state objects. */
import { CENTRE_Y, HALF_LEN } from './boosterPath';
import { padShift } from './view';
import { clamp, smooth } from './math';
import { BOOSTER_HELD, CATCH_LIFT, REST, SEAT_LIFT, STACK } from './scene';
import type { Ship, Sky, World } from './state';

/** A gutter at least this wide lets the dodges jink sideways inside it; narrower (or none), they stay vertical so it never leaves the edge column. */
const BAND_MIN = 64;
/** Space is the band this far either side of the scrollbar thumb; the air thickens from its edge toward the pad. */
const SPACE_BAND = 60;

/**
 * Does this pointer move call the ship home? `pd`, `prev`: how far the pointer is from the button's own rect and how far it was (0: on it).
 * Coming onto the button always does, whatever is near. Short of that it must be heading for it, within `reach`, and not there for the
 * planet (`orbiting`: on it or among what goes round it) nor held off since a countdown launch (`held`).
 */
export const callsHome = (pd: number, prev: number, reach: number, orbiting: boolean, held: boolean) =>
  (pd <= 0 ? prev > 0 : !orbiting && !held && pd < reach && pd < prev - 0.5);

/** Where something was last drawn, window px; `on`: it was there to be seen and pressed. */
export type Seen = { x: number; y: number; on: boolean };
/** The nearest of the drawn things within `reach` of (x, y) that `may` be pressed (-1: none). */
export const drawnUnder = (seen: readonly Seen[], x: number, y: number, reach: number, may: (i: number) => boolean) => {
  let best = -1, near = reach;
  for (let i = 0; i < seen.length; i++) {
    const s = seen[i]!, d = Math.hypot(x - s.x, y - s.y);
    if (s.on && d <= near && may(i)) { best = i; near = d; }
  }
  return best;
};

export function createGeometry({ ship, world, sky, booster = () => false, stacked = () => false }: {
  ship: Ship; world: World; sky: Sky;
  /** The two are joined: what leaves the engines leaves the booster's. */
  stacked?: () => boolean;
  /** The rocket stands on a booster (the pad sequencer's `booster`): it is seated and caught higher up. */
  booster?: () => boolean;
}) {
  const scrollTarget = sky;
  // Its lane: just left of the scrollbar, or, where the target stands in for the scrollbar, just left of the target's column.
  const gx = () => (scrollTarget.on ? Math.min(world.dims.cw, scrollTarget.left) : world.dims.cw) - 4 - world.tune.size / 2;
  const bodyHalf = () => (13.6 * world.tune.size) / 24;
  // On the pad the rocket sits smaller than in flight (--rocket-pad-scale), scaled about its nozzle line, so the catch tower stands taller than it.
  const sPad = () => (world.dims.pad.g / 29.2 / (world.tune.size / 24)) * world.tune.padScale;
  const xBand = () => (world.dims.room >= BAND_MIN ? Math.min(gx(), Math.max(world.dims.cw - world.dims.room + world.tune.size / 2 + 4, 0)) : gx());
  const pillBlocks = () => world.dims.pill.ok && gx() + world.tune.size / 2 > world.dims.pill.l - 4 && gx() - world.tune.size / 2 < world.dims.pill.r + 4;
  /** Space (0) around the thumb to earth (1) at the pad: how far it is from the thumb's band, against how far from the pad. */
  const earthOf = (yy: number, thumbY: number) => {
    // With a booster the pad's end of the way is where it launches from, or where it is caught coming down.
    const dT = Math.max(0, Math.abs(yy - thumbY) - SPACE_BAND), dP = booster() ? offPad(yy) : Math.abs(world.dims.pad.y - yy);
    return smooth(clamp(dT / (dT + dP + 1e-3), 0, 1));
  };
  const headVec = () => { const a = ((ship.ang + ship.fxNow.spin) * Math.PI) / 180; return { rx: Math.cos(a), ry: Math.sin(a), nx: Math.sin(a), ny: -Math.cos(a) }; };
  /** The nozzle's place `extra` px (before scale) beyond its tip, at the rocket's present heading. */
  const nozzle = (extra: number) => {
    const h = headVec(), d = ((0.52 + (stacked() ? STACK / 24 : 0)) * world.tune.size + extra) * ship.sCur * ship.zK;
    return { x: ship.x + ship.fxNow.ox - h.nx * d, y: ship.y + ship.fxNow.oy - h.ny * d };
  };
  // The pad's surface is the line the resting rocket's nozzle sits on (the icon's bottom inside the pill), not the pill's top edge.
  // The resting icon is lifted so its mass sits on the word (the host's sheet translates the resting icon by the same numbers, glyph px).
  const padDy = () => (world.tune.padScale * 7.754 - 7.58) * (world.dims.pad.g / 20);

  // The pad's two heights. groundY is the line the ground (the pad) is on: the splash, the dust, the pooled vapor. shipSeatY is the line a seated ship's nozzle rests on,
  // where it launches from: the ground, or the top of the booster under it. With a booster it is caught higher still, in the tall tower's arms.
  const groundY = () => world.dims.pad.y + (28 - 14.6) * (world.dims.pad.g / 29.2) + padDy();
  /** px per unit of the rocket art at its pad size. */
  const padUnit = () => (world.dims.pad.g / 29.2) * world.tune.padScale;
  const lift = (units: number) => (booster() ? units * padUnit() : 0);
  const shipSeatY = () => groundY() - lift(SEAT_LIFT);
  /** Where the ship's reference point (14.6 of its 29.2 body box) sits when it is seated: the pad scale shrinks it about the nozzle line. */
  const parkY = () => shipSeatY() - (28 - 14.6) * padUnit();
  /** Where the reference point is when the ship is caught: seated on the pad, or up in the arms over where a booster goes. */
  const catchY = () => parkY() - lift(CATCH_LIFT - SEAT_LIFT);
  /** How far a height is from where the ship sits or is caught: 0 anywhere between the two (without a booster they are one). */
  const offPad = (y: number) => Math.max(catchY() - y, y - parkY(), 0);
  /** The middle of the ship where it sits (the pointer flinches it from here). */
  const padCentreY = () => world.dims.pad.y - lift(SEAT_LIFT);
  /** The height a landing aims its flip at. */
  const landY = () => (booster() ? catchY() : world.dims.pad.y);
  /** The window y of a height in the pad art's frame (core/scene.ts: the button's top is 29.56). */
  const artY = (y: number) => groundY() + (y - 28 - REST) * padUnit();
  /** The same height on the pad as it looks from up here: smaller, and farther down as it goes into the distance (world.far). */
  const farY = (y: number) => { const foot = artY(29.56); return foot + farGo().y + (artY(y) - foot) * world.far; };
  /** And the pad's axis: it goes off to the right as it goes away. */
  const farX = () => world.dims.pad.x + farGo().x;
  /** Where the pad has gone, px (core/view padShift): this pad's, which keeps the bells of a booster in its arms (so far over its foot at full size) clear of the button. */
  const farGo = () => padShift(world.far, (29.56 - CENTRE_Y - BOOSTER_HELD - HALF_LEN) * padUnit());
  /** Distance from a point to the pill's rect (0 inside it). */
  const pillDist = (mx: number, my: number) => {
    if (!world.dims.pill.ok) return Infinity;
    return Math.hypot(Math.max(world.dims.pill.l - mx, 0, mx - world.dims.pill.r), Math.max(world.dims.pill.t - my, 0, my - world.dims.pill.b));
  };
  return { gx, bodyHalf, sPad, xBand, pillBlocks, earthOf, headVec, nozzle, groundY, shipSeatY, parkY, catchY, offPad, padCentreY, landY, artY, farY, farX, farGo, padUnit, pillDist };
}
export type Geometry = ReturnType<typeof createGeometry>;
