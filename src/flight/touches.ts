/**
 * Two small things the flight does for the ship's look. As the probe pushes off (rocketParts3d moves the hull that fraction of a pixel), one pair of
 * thrusters at its tail fires to check it. And each ship's marks of wear are its own (core/wear): they are picked for a new ship and written into every
 * ship drawn on the page. Both happen at an event, not each frame.
 */
import { paintScars } from '../RocketArt';
import { scrollTarget } from '../ScrollTarget';
import { extrasOn } from '../core/extras';
import { clamp } from '../core/math';
import { newScarSeed, scarSeed, scorchLand } from '../core/wear';
import type { Rig } from './rig';

export function stepTouches({ ship, fx, draw, geo }: Rig, t: number) {
  // A new ship (the first, or one brought after a hit) gets new marks. They are written again at each change of phase: the host may have drawn its icon anew.
  if (!ship.scarsIn || (ship.worn && ship.scorch === 0)) { newScarSeed(); ship.worn = false; ship.scarsIn = ''; }
  if (ship.scorch > 0) ship.worn = true;
  // A flight home that was short of heat still leaves its whole mark: what the heat did not burn in comes in through the flip and the catch, and is all there once it is home.
  if (ship.phase !== 'chase' && ship.scorch < ship.scorchTo && extrasOn()) {
    const done = ship.phase === 'pad' || ship.stage === 'bounce' ? 1 : ship.stage === 'flop' ? 0 : clamp((ship.y - ship.yFlip) / Math.max(1, geo.landY() - ship.yFlip), 0, 1);
    ship.scorch = scorchLand(ship.scorch, ship.scorchTo, done);
  }
  // (the wear is written with the marks, to the flier and to the parked ship: a new ship's none, or it would stand on the pad with the last one's until it flew)
  if (ship.scarsIn !== ship.phase) { ship.scarsIn = ship.phase; paintScars(scarSeed()); draw.wear(true); }
  const k = scrollTarget.stow.kick;
  if (!k || k.n === ship.kickSeen) return;
  // (a count that has not gone up is a first reading, or a scene built anew)
  if (ship.kickSeen >= 0 && k.n > ship.kickSeen && ship.phase === 'chase' && ship.r3d) for (const side of [-1, 1]) fx.rcsPuff(t, -1, side, k.x, k.y, 0);
  ship.kickSeen = k.n;
}
