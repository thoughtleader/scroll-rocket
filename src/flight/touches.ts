/**
 * Two small things the flight does for the ship's look. As the probe pushes off (rocketParts3d moves the hull that fraction of a pixel), one pair of
 * thrusters at its tail fires to check it. And each ship's marks of wear are its own (core/wear): they are picked for a new ship and written into every
 * ship drawn on the page. Both happen at an event, not each frame. A third runs each frame and is a few sums: the light on the hull (core/wear heatStep),
 * the heat of a flight home that the glow, the plasma's artwork and the new mark all follow.
 */
import { paintScars } from '../RocketArt';
import { scrollTarget } from '../ScrollTarget';
import { extrasOn } from '../core/extras';
import { clamp } from '../core/math';
import { heatStep, newScarSeed, scarSeed, scorchLand } from '../core/wear';
import type { Rig } from './rig';

/** Dev checks only (`__hull`): the two passing things held at a strength by hand (-1: as published). The hook is this flight's: bound at its first frame, gone with it. */
const forced = { glint: -1, cloud: -1 };
let hooked = false;
/** The flight is over (the rocket is taken off the page): the dev hook goes with it, and the next one binds its own ship. */
export function endTouches() {
  hooked = false; forced.glint = forced.cloud = -1;
  if (typeof window !== 'undefined') delete (window as unknown as { __hull?: unknown }).__hull;
}

export function stepTouches({ ship, world, fx, draw, geo }: Rig, t: number) {
  if (!hooked) {
    hooked = true;
    // `__hull({ glint: 1 })` holds the planet's reflection at full, `{ cloud: 1 }` the cloud's shadow, -1 lets either go; with nothing, what the hull has now.
    if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') (window as unknown as { __hull?: unknown }).__hull = (o?: { glint?: number; cloud?: number }) => {
      if (o) { forced.glint = o.glint ?? forced.glint; forced.cloud = o.cloud ?? forced.cloud; }
      return { ...ship.hull, forced: { ...forced } };
    };
  }
  // A new ship (the first, or one brought after a hit) gets new marks. They are written again at each change of phase: the host may have drawn its icon anew.
  if (!ship.scarsIn || (ship.worn && ship.scorch === 0)) { newScarSeed(); ship.worn = false; ship.scarsIn = ''; }
  if (ship.scorch > 0) ship.worn = true;
  // A flight home that was short of heat still leaves its whole mark: what the heat did not burn in comes in through the flip and the catch, and is all there once it is home.
  if (ship.phase !== 'chase' && ship.scorch < ship.scorchTo && extrasOn()) {
    const done = ship.phase === 'pad' || ship.stage === 'bounce' ? 1 : ship.stage === 'flop' ? 0 : clamp((ship.y - ship.yFlip) / Math.max(1, geo.landY() - ship.yFlip), 0, 1);
    ship.scorch = scorchLand(ship.scorch, ship.scorchTo, done);
  }
  // The hull's light, on the flight's clock: the heat while it falls belly first, cooling from the flip on (and quickly, if it is home before it has cooled).
  const h = ship.hull, dt = h.t < 0 ? 0 : clamp(t - h.t, 0, 100);
  h.t = t; h.gain = world.tune.hullLight;
  // (standing on the pad it has no heat left to show, however it got there: a landing cut short while hot stands there with its whole mark at once)
  heatStep(h, ship.phase === 'land' && ship.stage === 'flop', ship.plasmaCur, ship.scorch, ship.phase === 'pad' || (ship.phase === 'land' && ship.stage === 'bounce'), dt, ship.phase === 'pad');
  // (the planet's reflection reaches the hull by the planet's own uniform, planet3d stepEcho; here it is only ever held by hand)
  h.glint = forced.glint >= 0 ? forced.glint : 0;
  // The cloud's shade as the sky has it (flight/atmos: how deep, and where along the hull the cloud's middle is). Held by hand, the hull places it.
  const sky = forced.cloud < 0 && ship.shade.k > 0;
  h.cloud = forced.cloud >= 0 ? forced.cloud : ship.shade.k; h.cloudAt = sky ? ship.shade.y : NaN;
  // (the wear is written with the marks, to the flier and to the parked ship: a new ship's none, or it would stand on the pad with the last one's until it flew)
  if (ship.scarsIn !== ship.phase) { ship.scarsIn = ship.phase; paintScars(scarSeed()); draw.wear(true); }
  const k = scrollTarget.stow.kick;
  if (!k || k.n === ship.kickSeen) return;
  // (a count that has not gone up is a first reading, or a scene built anew)
  if (ship.kickSeen >= 0 && k.n > ship.kickSeen && ship.phase === 'chase' && ship.r3d) for (const side of [-1, 1]) fx.rcsPuff(t, -1, side, k.x, k.y, 0);
  ship.kickSeen = k.n;
}
