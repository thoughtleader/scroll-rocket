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
/**
 * A flight home leaves its whole mark however short it was: `done` of the way through its flip and catch (0 to 1, 1 once it is home) the mark is at least that
 * far in. Never past `to`, which is one flight's worth more than it had, and never back.
 */
export const scorchLand = (now: number, to: number, done: number) => Math.min(to, Math.max(now, to - 1 + done));

/**
 * One pale mark on the ship's tiled side, in the rocket art's units: it runs from `top` to `bottom`, its middle at `x` leaning `lean` sideways over that
 * length, `half` wide where it is widest, `waist` of the way down. It comes in over flight `k` + 1. White or grey only. The flat ship (RocketArt ShipWear)
 * and the 3D one (rocketParts3d) both paint exactly these.
 */
export type Scar = { k: number; tone: 'ash' | 'grey'; alpha: number; x: number; top: number; bottom: number; half: number; lean: number; waist: number };
/** How many marks each flight home leaves. The first is that flight's own scar; the rest are thin streaks (the first flight's second is a spur off its scar). */
export const SCARS_EACH = 4;
/** A run of numbers from 0 to 1 that is the same every time for the same start. */
function numbers(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/**
 * What a ship's flights home leave on it, all of them, for one `seed`: every flight's own scar in its own place, of its own length and shape. The first
 * is much the biggest, beside the porthole, so it can be made out on the small ship on the pad; the second is on the other side, low, and the third on
 * that side too but up at the shoulder, the porthole's height of bare tiles between them, so each is a mark of its own even there. Little enough in all
 * that the black side still reads black.
 */
export function shipScars(seed: number): Scar[] {
  const out: Scar[] = [];
  const first = numbers(seed)() < 0.5 ? -1 : 1; // the side the big one is on
  for (let k = 0; k < SCORCH_MAX; k++) {
    const rnd = numbers((seed + Math.imul(k + 1, 0x9e3779b9)) | 0), span = (a: number, b: number) => a + (b - a) * rnd();
    const add = (tone: Scar['tone'], alpha: number, x: number, top: number, length: number, half: number, lean: number) =>
      out.push({ k, tone, alpha, x, top, bottom: Math.min(25.5, top + length), half, lean, waist: span(0.34, 0.72) });
    let streaks = 3;
    if (k === 0) {
      const x = 12 + first * span(3.9, 4.4), top = span(5.5, 8.5), length = span(9.5, 12), lean = first * span(-0.5, 0.9);
      add('ash', 0.85, x, top, length, span(1.35, 1.7), lean);
      add('ash', 0.6, x + first * span(-0.2, 0.7), top + length * span(0.4, 0.65), span(4, 6), span(0.55, 0.8), first * span(0.4, 1.4));
      streaks = 2;
    } else if (k === 1) add('ash', 0.65, 12 - first * span(3.4, 4.2), span(16.5, 18), span(5, 6), span(0.95, 1.2), span(-0.8, 0.8));
    else add('ash', 0.65, 12 - first * span(1.9, 2.6), span(4, 5.2), span(4.6, 5.4), span(0.9, 1.1), span(-0.6, 0.6));
    // the thin streaks: either side, most of them toward the nose
    for (let i = 0; i < streaks; i++) {
      const side = (i + k) % 2 ? 1 : -1;
      const top = 2.5 + 17 * rnd() ** 1.7, length = span(3.5, 7.5), head = top + length / 4;
      const reach = 6 * Math.sqrt(1 - Math.max(0, (19 - head) / 17.1) ** 2); // about the hull's half width near its head: the nose is narrow
      add('grey', 0.6 - 0.05 * k, 12 + side * span(0.15, 0.82) * reach, top, length, span(0.3, 0.45), span(-0.4, 0.4));
    }
  }
  return out;
}
/** A mark's outline down its length, the same for both ships: [y, middle, half width] at the head (a hair), the shoulder, the widest and the foot. */
export const scarRows = (m: Scar): [number, number, number][] =>
  [[0, 0.15], [0.45 * m.waist, 0.7], [m.waist, 1], [1, 0.45]].map(([t, w]) => [m.top + (m.bottom - m.top) * t, m.x + m.lean * (t - 0.5), m.half * w]);

let seed = 0;
/** The ship's marks are its own: this is what picks them (0 until the flight has rolled one, which is what a page rendered ahead of time is drawn with). */
export const scarSeed = () => seed;
/** A ship that has no marks yet: the next ones are its own. Taken from the clock, so it draws nothing from the page's random numbers. */
export const newScarSeed = () => (seed = (Math.floor((performance.timeOrigin + performance.now()) * 1000) % 0x7fffffff) || 1);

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
