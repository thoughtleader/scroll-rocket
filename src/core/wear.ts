/**
 * A flight-proven booster: each catch leaves more soot and one tally mark, until the truck brings a clean one. The count lasts for the
 * visit, in memory. The marks are drawn once here, in the rocket art's units (BoosterBody), and both boosters paint them: the SVG one
 * (BoosterWear) on the pad, the truck, the arms and in flight, and the 3D one (soot3d) wrapped round its hull. All of it is ink at some
 * strength over the steel hull: ash, thickest at the engines, streaks up from them, and the tally.
 */
import { channel, cooling, exitFraction, heatStart, minShadow, primary, shownWear, spread, sun } from '../assets/hull-light';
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
export const MARKS: readonly Mark[] = Array.from({ length: WEAR_MAX }, (_, k) => [band(k, BAND_TOP[k]!), streak(k, ...STREAKS[k]!), tally(k)]).flat();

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
  [[0, 0.15], [0.45 * m.waist, 0.7], [m.waist, 1], [1, 0.45]].map(([t, w]) => [m.top + (m.bottom - m.top) * t!, m.x + m.lean * (t! - 0.5), m.half * w!]);

/**
 * The light on the ship's hull beyond its marks (assets/hull-light has the tables). One progression drives everything hot on a flight home: the glow on the
 * 3D hull, the flat artwork's sheath and streaks, and the mark that flight leaves, which comes in as the last hot edge cools. The heat starts at the leading
 * shoulder, spreads along the belly and out along the fins' edges; at the flip it goes from the nose to the tail. Nothing warm is left once it has cooled.
 */
export type HullLight = {
  /** How much of all this is drawn (the tuned --rocket-hull-light; 0: none of it, and the ship is lit and marked as it was without). */
  gain: number;
  /** The clocks, ms: since the first glow (-1: no heat), since it began to cool (-1: still falling belly first), and the flight's clock when last stepped. */
  spread: number; cool: number; t: number;
  /** The heat as it last was in the fall (0 to 1), and the wear the ship came home with. */
  p: number; from: number;
  /** What is hot: the stretch of the hull, in the drawing's y, from `fore` (toward the nose) to `aft`; the belly and the fins' edges, 0 to 1 each. */
  fore: number; aft: number; belly: number; fins: number;
  /** The last hot edge, round the mark this flight leaves: how bright, and where that mark's own start in the list (-1: it leaves none). */
  rim: number; scar: number;
  /** The wear to draw: the new mark waits for the heat to go, then comes in as the edge cools. */
  wear: number;
  /** A light and a shadow passing over the hull, 0 to 1 each (the planet's reflection on the steel, a cloud's shade on the way down; 0: none). */
  glint: number; cloud: number;
  /** Where the cloud's shade is along the hull, model y, when the sky says (flight/atmos); NaN: the hull places it by its strength. */
  cloudAt: number;
};
export const createHullLight = (): HullLight => ({ gain: 1, spread: -1, cool: -1, t: -1, p: 0, from: 0, fore: 0, aft: 0, belly: 0, fins: 0, rim: 0, scar: -1, wear: 0, glint: 0, cloud: 0, cloudAt: NaN });
/** The heat has gone and the mark is whole this long after the flip, ms. */
export const COOLED = cooling[cooling.length - 1]![0];
/** A ship that is home before it has cooled (a very short way down) cools this many times faster from there, so nothing hot stands on the pad for long. */
const COOL_HOME = 5;
/** The glow keeps something of itself through a slow fall (a low flight home hardly gets up to speed): the heat's share of full, of which this much is always there. */
const HEAT_FLOOR = 0.45;
/**
 * One frame of it. `flop`: falling belly first, with `plasma` (0 to 1) the heat on it; `scorch` the wear it has earned by now; `home`: caught, or on the
 * pad; `dt` ms. A fall that never got hot has no heat to show and its mark comes in as the wear itself does. `parked`: standing on the pad, where nothing
 * is drawn each frame: the heat ends there and then, so the mark that is written once for the parked ship is the whole of it.
 */
export function heatStep(h: HullLight, flop: boolean, plasma: number, scorch: number, home: boolean, dt: number, parked = false) {
  // (tuned off; on the pad; falling again before the last of the heat had gone, where it starts over; or another ship, a new one with no wear)
  if (h.gain <= 0 || parked || (flop && h.cool >= 0) || scorch < h.from) h.spread = h.cool = -1;
  if (flop && h.gain > 0) {
    if (h.spread >= 0) h.spread += dt;
    else if (plasma >= heatStart) { h.spread = 0; h.from = scorch; }
    if (h.spread >= 0) h.p = plasma;
  } else if (h.spread >= 0) {
    h.cool = h.cool < 0 ? 0 : h.cool + dt * (home ? COOL_HOME : 1);
    if (h.cool >= COOLED) h.spread = h.cool = -1;
  }
  if (h.spread < 0) { h.from = h.wear = scorch; h.p = h.fore = h.aft = h.belly = h.fins = h.rim = 0; h.scar = -1; return; }
  const c = Math.max(0, h.cool), hot = HEAT_FLOOR + (1 - HEAT_FLOOR) * h.p;
  h.fore = Math.max(channel(spread, h.spread, 1), channel(cooling, c, 1));
  h.aft = channel(spread, h.spread, 2);
  h.belly = hot * channel(spread, h.spread, 3) * channel(cooling, c, 2);
  h.fins = hot * channel(spread, h.spread, 4) * channel(cooling, c, 3);
  h.scar = scorch > h.from + 1e-3 ? primary(h.from) : -1;
  h.rim = h.scar < 0 ? 0 : channel(cooling, c, 4);
  h.wear = shownWear(h.from, scorch, c);
}

/**
 * Coming out of the planet's shadow. Going in, and for a shallow dip, the ship dims as a whole (`dim` is the shade itself). Once the shade has fallen a tenth
 * from a deep enough peak, that darkness is held and let go a surface at a time: a fin's edge, the steel, the porthole, the tiles (each 0 dark to 1 lit).
 */
export type Sun = { peak: number; ms: number; held: number; low: number; back: boolean; dim: number; fin: number; steel: number; glass: number; tiles: number };
export const createSun = (): Sun => ({ peak: 0, ms: -1, held: 0, low: 0, back: false, dim: 0, fin: 0, steel: 0, glass: 0, tiles: 0 });
const SUN_END = sun[sun.length - 1]![0];
/** The shade must climb this far above its lowest since the way out began to count as going back in. */
const SUN_BACK = 0.08;
/** One frame of it: `raw` is the shade where the ship is (0 to 1), `dt` ms; `staged` false keeps the plain dimming (reduced motion, or tuned off). */
export function sunStep(s: Sun, raw: number, dt: number, staged = true) {
  if (!staged) { s.ms = -1; s.peak = 0; s.back = false; }
  else if (s.ms < 0) {
    s.peak = raw <= 0 ? 0 : Math.max(s.peak, raw);
    if (s.peak >= minShadow && raw < exitFraction * s.peak) { s.ms = 0; s.held = s.low = raw; s.back = false; }
  } else if (s.back || raw > s.low + SUN_BACK) {
    // back into the shadow part way out: the same steps the other way, and the shade is the plain one again by the time they are done
    s.back = true; s.held += (raw - s.held) * (1 - Math.exp(-dt / 80)); s.ms -= dt;
    if (s.ms <= 0) { s.ms = -1; s.peak = raw; s.back = false; }
  } else {
    s.low = Math.min(s.low, raw); s.ms = Math.min(SUN_END, s.ms + dt);
    // all of it is lit from here; the next shadow starts afresh once this one is quite behind it
    if (raw <= 0 && s.ms >= SUN_END) { s.ms = -1; s.peak = 0; }
  }
  s.dim = s.ms < 0 ? raw : s.held;
  s.fin = channel(sun, s.ms, 1); s.steel = channel(sun, s.ms, 2); s.glass = channel(sun, s.ms, 3); s.tiles = channel(sun, s.ms, 4);
}

/**
 * A light or a shadow passing along the hull is known here only by its strength (0 to 1), which comes and goes; where it is follows from that: at the tail
 * as it comes, half way along at its strongest, at the nose as it goes. `up`: it was last growing. Gives the share of the way from tail to nose.
 */
export const passAt = (v: number, up: boolean) => (up ? v / 2 : 1 - v / 2);
/** Whether a passing strength is growing: `was` is its last value, `up` what this said then. */
export const passUp = (v: number, was: number, up: boolean) => v <= 0 || (v === was ? up : v > was);

let seed = 0;
/** The ship's marks are its own: this is what picks them (0 until the flight has rolled one, which is what a page rendered ahead of time is drawn with). */
export const scarSeed = () => seed;
/** A ship that has no marks yet: the next ones are its own. Taken from the clock, so it draws nothing from the page's random numbers. */
export const newScarSeed = () => (seed = (Math.floor((performance.timeOrigin + performance.now()) * 1000) % 0x7fffffff) || 1);

let count = 0;
/** Catches the booster in use has on it. */
export const wear = () => count;

/** Follow the pad's sequencer and write the count where the SVG marks read it (--booster-wear on `root`). Returns the way to stop, which takes the dev hook down too. */
export function watchWear(host: { watch(w: (s: PadState, was: PadState) => void): () => void }, root: HTMLElement) {
  const set = (n: number) => { count = n; root.style.setProperty('--booster-wear', String(n)); };
  // Dev checks only: put a number of catches on the booster.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __boosterWear?: (n: number) => void }).__boosterWear = set;
  const stop = host.watch((s, was) => {
    if (!extrasOn()) return;
    const v = Number.parseFloat(getComputedStyle(root).getPropertyValue('--rocket-reuse'));
    const n = wearStep(count, Math.min(WEAR_MAX, Math.max(0, Math.round(Number.isFinite(v) ? v : DEFAULTS.reuse))), s, was);
    if (n !== count) set(n);
  });
  return () => { stop(); if (process.env.NODE_ENV !== 'production') delete (window as unknown as { __boosterWear?: unknown }).__boosterWear; };
}
