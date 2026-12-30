/**
 * The pad falls away as the ship climbs: the truck, the tower and a booster in its arms shrink toward the tower's foot on the button, and come
 * near again as the ship comes home. The button itself is part of the page and keeps its size.
 */
import { clamp, lerp, smooth } from '../core/math';
import type { Rig } from './rig';

/** The climb above the catch over which it goes, px: near until FROM, as far as it gets at TO. */
const FROM = 15, TO = 470;

export function createPadDepth(r: Rig) {
  const { ship, world, seq, geo } = r;
  let parts: HTMLElement[] = [];
  let drawn = 1;
  const draw = () => {
    if (Math.abs(world.far - drawn) < 0.0015 && (world.far !== 1 || drawn === 1)) return;
    if (!parts.length || !parts[0].isConnected) parts = Array.from(document.querySelectorAll<HTMLElement>(`${r.at.current.pill} .pad`));
    drawn = world.far;
    for (const p of parts) p.style.scale = drawn === 1 ? '' : drawn.toFixed(4);
  };
  /** Each frame, before the booster's: its path ends at the arms where they look to be. */
  const frame = (dt: number) => {
    const up = seq.s.booster && (ship.phase === 'chase' || ship.phase === 'land') ? geo.catchY() - ship.y : 0;
    const want = lerp(1, world.tune.padFar, smooth(clamp((up - FROM) / (TO - FROM), 0, 1)));
    world.far = ship.phase === 'pad' ? 1 : world.far + (want - world.far) * (1 - Math.exp(-dt / 0.12));
    if (Math.abs(world.far - 1) < 0.002) world.far = 1;
    draw();
  };
  /** Home: near, whatever it was. */
  const near = () => { world.far = 1; draw(); };
  return { frame, near };
}
