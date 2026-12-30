/**
 * One view of a launch. Everything drawn on the way up asks here how big it looks and where it is, so that it all belongs to one scene: the
 * pad with its tower, smoke and trucks falls away together; clouds and rings are ahead of the rocket, come up to it, are biggest as it goes by
 * and are left behind. Heights are px above the foot of the pad, `across` px from its axis, both as they would be seen from the ground.
 */
import { clamp, lerp, smooth } from './math';

/** The climb (px) at which the pad looks its smallest. */
const TOP = 470;
/** How big the pad and all that stands on it look from `up` px above it: distance, so it goes at once and then ever slower. */
export const farAt = (up: number, padFar: number) => 1 / (1 + clamp(up / TOP, 0, 1) * (1 / padFar - 1));

/** Where the pad goes as it falls away, px: into the screen along a line to the right and down, its foot sinking behind the button's edge. */
export const padShift = (far: number) => ({ x: 22 * (1 - far), y: 17 * (1 - far) });

/** The view this frame: how big the pad looks, how big the rocket looks (1 = as on the pad), and the rocket's height on the screen. */
export type View = { far: number; size: number; up: number };

/**
 * The clouds: across from the pad (px), height as a share of the climb to the parting, half width (px), and how near to you each hangs. The stack goes up
 * through them fast and they sweep down past it: at the parting all are well under the booster, or gone, and it stages in the clear.
 */
export const CLOUDS = [[-92, 0.52, 34, 1.5], [12, 0.62, 26, 0.8], [-46, 0.72, 38, 1.7], [-128, 0.78, 30, 0.8], [4, 0.86, 30, 1.2], [-72, 0.94, 26, 0.9]] as const;
/** How much faster than the pad the clouds go down (the `sweep` of `seen`, over how near each hangs). */
export const CLOUD_SWEEP = 3.2;
/** How much of the clouds is left to see at `rise` (1 at the parting): thinning once it is through them, gone before it parts. */
export const cloudsLeft = (rise: number) => 1 - smooth(clamp((rise - 0.52) / 0.38, 0, 1));

/** A thing in the air: where it is on the screen and how big. `near` is how close to you it hangs (1 as far as the pad; more moves more), `sweep` how fast it goes down past the rocket. */
export function seen(v: View, across: number, height: number, near = 1, sweep = near) {
  const h = height * v.far ** sweep, off = h - v.up;
  // as big as the rocket where the rocket is; toward the pad's size below it, and smaller the farther ahead
  const by = 1 / (1 + (off / 110) ** 2), k = lerp(v.far, v.size, by) / (1 + Math.max(0, off) / 240);
  // what the rocket has left behind goes the pad's way
  const past = clamp(-off / 200, 0, 1), go = padShift(v.far);
  return { across: across * lerp(1, k, 0.55 * near) + go.x * past, height: h - go.y * past, k };
}
