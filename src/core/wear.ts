/**
 * A flight-proven booster: each catch leaves more soot and one tally mark, until the truck brings a clean one. The count lasts for the
 * visit, in memory. The marks are drawn once here, in the rocket art's units (BoosterBody), and both boosters paint them: the SVG one
 * (BoosterWear) on the pad, the truck, the arms and in flight, and the 3D one (soot3d) wrapped round its hull. All of it is ink at some
 * strength over the steel hull: ash, thickest at the engines, streaks up from them, and the tally.
 */
import type { PadState } from './pad';
import { DEFAULTS } from './tune';
import { extrasOn } from './extras';

/** The most catches a booster shows (the slider's top): the tally has room for this many. */
export const WEAR_MAX = 8;

/** A mark's outline as rows from the top down, [y, left, right]; it appears with catch number `k` + 1, at this strength. */
export type Mark = { k: number; alpha: number; rows: [number, number, number][] };

/** The hull's half width at a height: the barrel, then the flare over the engines. */
export const hullHalf = (y: number) => (y <= 20.5 ? 6 : y >= 25.4 ? 7.1 : 6 + (1.1 * (y - 20.5)) / 4.9);
/** Soot from the engines up to `top`, the hull's whole width. */
const band = (k: number, top: number): Mark => ({
  k, alpha: 0.085, rows: [top, 20.5, 25.4, 25.8].map((y) => [y, 12 - hullHalf(y), 12 + hullHalf(y)]),
});
/** A lick of ash up the hull from the engines. */
const streak = (k: number, x: number, top: number): Mark => ({ k, alpha: 0.4, rows: [[top, x - 0.12, x + 0.12], [25.6, x - 0.7, x + 0.7]] });
/** The `k`th tally mark: four strokes, then one across them; a second row under the first. */
function tally(k: number): Mark {
  const y = 4.6 + 5.2 * Math.floor(k / 5), i = k % 5;
  if (i === 4) return { k, alpha: 1, rows: [[y + 0.4, 15.2, 16.8], [y + 3.6, 7.6, 9.2]] };
  const x = 8.8 + 2.1 * i;
  return { k, alpha: 1, rows: [[y, x, x + 1.05], [y + 4, x, x + 1.05]] };
}

const BAND_TOP = [18, 15, 12, 20.5, 9.5, 16, 13, 19];
const STREAKS: [number, number][] = [[9, 14], [14.8, 11], [7.4, 16], [16.5, 9.5], [11.8, 12.5], [13.2, 8], [8.3, 10], [15.8, 13]];
export const MARKS: readonly Mark[] = Array.from({ length: WEAR_MAX }, (_, k) => [band(k, BAND_TOP[k]), streak(k, ...STREAKS[k]), tally(k)]).flat();

/**
 * The count after the pad moved from `was` to `s`, with a clean booster due every `limit` catches (0: never marked). A catch adds one; the
 * marked booster still leaves on the truck with them, and the clean one is what comes back (or what a reset puts on the pad).
 */
export function wearStep(n: number, limit: number, s: PadState, was: PadState) {
  if (limit <= 0) return 0;
  // It left on the barge: the one the truck brings next is new.
  if (s.boosterAt === 'none' && was.boosterAt === 'flight') return 0;
  if (s.boosterAt === 'arms' && was.boosterAt !== 'arms') return Math.min(limit, n + 1);
  const brought = s.snaps !== was.snaps || (s.work === 'restack' && was.work !== 'restack') || (s.boosterAt === 'none' && was.boosterAt !== 'none');
  return brought && n >= limit ? 0 : n;
}

/** The most a ship's tiles show of its flights home: this many leave it as marked as it gets. */
export const SCORCH_MAX = 3;
/** One flight home on the tiles: `plasma` (0 to 1) is the heat on them now, over `dt` seconds; the marks come in while it burns, up to `to`. */
export const scorchStep = (now: number, to: number, plasma: number, dt: number) => Math.min(to, now + 0.75 * plasma * dt);

let count = 0;
/** Catches the booster in use has on it. */
export const wear = () => count;

/** Follow the pad's sequencer and write the count where the SVG marks read it (--booster-wear on `root`). */
export function watchWear(host: { watch(w: (s: PadState, was: PadState) => void): () => void }, root: HTMLElement) {
  const set = (n: number) => { count = n; root.style.setProperty('--booster-wear', String(n)); };
  // Dev checks only: put a number of catches on the booster.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __boosterWear?: (n: number) => void }).__boosterWear = set;
  return host.watch((s, was) => {
    if (!extrasOn()) return;
    const v = Number.parseFloat(getComputedStyle(root).getPropertyValue('--rocket-reuse'));
    const n = wearStep(count, Math.min(WEAR_MAX, Math.max(0, Math.round(Number.isFinite(v) ? v : DEFAULTS.reuse))), s, was);
    if (n !== count) set(n);
  });
}
