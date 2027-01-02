/**
 * The sea by the pad's button and the barge on it (flight/sea draws them): where it fits, its four ink wave lines, its timing and where
 * the deck is. Pure: no DOM and no clock of its own, so the booster's path and the drawing agree on where the barge is at any moment.
 */
import { seaInk, seaValue } from '../assets/sea';
import { HALF_LEN, even } from './boosterPath';
import { clamp, lerp, smooth } from './math';

/** The box the sea is drawn in, px; its foot is the window's bottom. */
export const BOX = 100;
/** Where the barge floats at rest, px from the box's top, and the landing circle's middle from that waterline. */
export const WATERLINE = BOX - 17, MARK = -9.5;

export const SEA = {
  /** The sea coming up and going down, ms. */
  riseMs: 900,
  sinkMs: 620,
  /** How far down it waits, px. */
  depth: 70,
  /** The barge sets off after the sea has started up, and takes this long at most. */
  driftDelayMs: 380,
  driftMs: 2400,
  /** The beat it stands there with the booster on it, and the way back out. */
  beatMs: 700,
  leaveMs: 2400,
  /** Where it comes to rest, as a share of the sea's width. */
  rest: 0.56,
  /** How much of the water's slope the deck takes, and its most, degrees. */
  lean: 0.7,
  leanMost: 3.5,
} as const;

/**
 * The barge that floats up (--rocket-barge-drift above 0): sea and barge come up together, fading in, and the barge drifts the last of its way to rest; on the way
 * out it drifts a little back and they sink together. Nothing of the barge moves faster than 60 px a second.
 */
export const FLOAT = {
  /** The sea coming up, ms, and how far down it starts, px; both are less by the same share where the barge has less time. */
  liftMs: 1400,
  depth: 18,
  /** The barge is at rest by this share of the booster's way down: before its landing burn, which lights no sooner than 0.387 of it (core/boosterPath). */
  share: 0.38,
  /** Its fastest sideways, px a second, and the share of a drift it takes to get to that, and to stop. Where there is no time for the whole drift, it drifts less. */
  speed: 54,
  ease: 0.2,
  /** On the way out: the share of the drift it goes back, and how long that takes, ms. */
  outShare: 0.6,
  outMs: 1800,
  /** The sea starts down this long after the barge sets off, and takes this long to be gone, ms. */
  sinkAfterMs: 1000,
  sinkMs: 1100,
  /** Half the barge's hull, px: it does not start with its middle nearer the sea's open end than this. */
  half: 35,
  /** With the booster aboard its middle stays this far from the open end, px: clear of the fade there (styles.css, .rocket-sea__clip). */
  open: 47,
} as const;

/** How long the barge takes to its place, ms, for a booster `eta` ms from touchdown; `drift`: --rocket-barge-drift. */
export const bargeMs = (eta: number, drift: number) =>
  drift > 0 ? clamp(FLOAT.share * eta, 1, SEA.driftMs) : Math.min(SEA.driftMs, Math.max(300, 0.6 * eta - SEA.driftDelayMs));

/** The sea's widest, the least it is worth showing, and its clearances from the text and the button, px. */
const WIDEST = 300, NARROWEST = 150, TEXT_GAP = 12, PILL_GAP = 6;

export type SeaPlace = { left: number; width: number };
/**
 * From the button leftwards, inside the right-hand strip (from `stripLeft`) and clear of the page's text, whose right edges
 * are `textRights`. Null: there is no room for it.
 */
export function seaRoom(windowWidth: number, stripLeft: number, pillLeft: number, textRights: readonly number[]): SeaPlace | null {
  let left = Math.max(stripLeft, windowWidth - WIDEST);
  for (const r of textRights) left = Math.max(left, r + TEXT_GAP);
  const width = Math.floor(pillLeft - PILL_GAP - left);
  return width >= NARROWEST ? { left: Math.ceil(left), width } : null;
}

/**
 * The same from the page's text as it was read earlier: `boxes` in page coordinates, `foot` the page y of the window's bottom now. Only the
 * text that is where the sea would be, along the foot of the window, is in its way.
 */
export function seaRoomAt(windowWidth: number, stripLeft: number, pillLeft: number, boxes: readonly { t: number; b: number; r: number }[], foot: number): SeaPlace | null {
  let left = Math.max(stripLeft, windowWidth - WIDEST);
  for (const q of boxes) if (q.b > foot - BOX - 8 && q.t < foot) left = Math.max(left, q.r + TEXT_GAP);
  const width = Math.floor(pillLeft - PILL_GAP - left);
  return width >= NARROWEST ? { left: Math.ceil(left), width } : null;
}

export const PERIOD = 150;

export type WaveLine = {
  /** Rest height, px from the box's top. */
  y: number;
  /** The long swell and the short crests, px. */
  swell: number;
  crest: number;
  /** Crests in one period, and how tall each is, as a share of `crest`. */
  crests: number[];
  /** px a second; the sign is the way it runs. */
  speed: number;
  phase: number;
  /** The strokes in one period, as shares of it: the gaps are where the pen lifts. */
  strokes: [number, number][];
  tone: 'ink' | 'muted';
  width: number;
};

export const LINES: readonly WaveLine[] = [
  { y: WATERLINE - 21, swell: 0.6, crest: 1.8, crests: [1, 0.6, 0.85, 0.5, 0.9, 0.7], speed: -4, phase: 1.1, strokes: [[0.02, 0.2], [0.36, 0.5], [0.7, 0.86]], tone: 'muted', width: 0.8 },
  { y: WATERLINE - 11, swell: 1.2, crest: 2.4, crests: [0.8, 1, 0.55, 0.9, 0.7], speed: 7, phase: 2.6, strokes: [[0, 0.27], [0.36, 0.71], [0.8, 0.94]], tone: 'muted', width: 0.9 },
  { y: WATERLINE, swell: 2, crest: 2.6, crests: [1, 0.7, 0.9, 0.6], speed: -11, phase: 0, strokes: [[0, 1]], tone: 'ink', width: 1.15 },
  { y: WATERLINE + 9, swell: 1.6, crest: 3.2, crests: [0.75, 1, 0.65], speed: 16, phase: 4, strokes: [[0.03, 0.62], [0.7, 0.97]], tone: 'ink', width: 1.15 },
];
/** The line the barge floats on. */
const OWN = LINES[2]!;

/** The line at `x` px along it, from its rest height: rounded troughs, pointed crests. */
function shape(line: WaveLine, x: number) {
  const u = (((x / PERIOD) % 1) + 1) % 1;
  const n = u * line.crests.length, i = Math.floor(n);
  const swell = line.swell * Math.sin(u * 2 * Math.PI + line.phase);
  return swell + line.crest * (line.crests[i]! * Math.abs(Math.sin(Math.PI * n)) ** 0.8 - 0.62);
}
/** How far a line has slid at `t` seconds, within one period. */
export const slid = (line: WaveLine, t: number) => ((((line.speed * t) % PERIOD) + PERIOD) % PERIOD);
/** The water the barge floats in, at `x` px from the box's left and `t` seconds: px from the box's top. */
export const waterAt = (x: number, t: number) => OWN.y + shape(OWN, x + slid(OWN, t));

/** A line's path for a sea `width` wide: one period more than that, so it can slide with no seam. `mid` is its rest height in it. */
export function wavePath(line: WaveLine, width: number, mid: number) {
  let d = '';
  for (let at = -PERIOD; at < width + PERIOD; at += PERIOD) {
    for (const [from, to] of line.strokes) {
      const a = Math.max(0, at + from * PERIOD), b = Math.min(width + PERIOD, at + to * PERIOD);
      if (b <= a) continue;
      // a whole line has no lifts: its repeats join on the same stroke
      const joined = from === 0 && to === 1 && d !== '';
      for (let x = a, first = !joined; x <= b + 0.01; x += 1.25, first = false) d += `${first ? 'M' : 'L'}${x.toFixed(2)} ${(mid + shape(line, x)).toFixed(2)}`;
    }
  }
  return d;
}

const out = (k: number) => 1 - (1 - clamp(k, 0, 1)) ** 3;
const sink = (k: number) => clamp(k, 0, 1) ** 3;

/**
 * The sea `ms` after it was called: how far up it is, the barge's way in (0 where it starts, 1 at rest), its place in the box and on the
 * swell. `landed`: when the booster stood on it (null: not yet), after which the barge goes out and the sea sinks away.
 * `float`: --rocket-barge-drift; 0, the barge comes in from the open end and goes back out to it; above 0, it floats up (FLOAT). `drop` is how far
 * below its place the sea is drawn, px, `fade` its opacity and `show` the barge's own.
 */
export function seaAt(ms: number, width: number, driftMs: number, landed: number | null, float = 0) {
  const leave = landed === null ? Infinity : landed + SEA.beatMs, rest = width * SEA.rest, t = ms / 1000;
  let rise: number, drift: number, x: number, drop: number, fade = 1, show: number, gone: boolean;
  if (float > 0) {
    const lift = Math.min(FLOAT.liftMs, driftMs), down = leave + FLOAT.sinkAfterMs;
    const far = Math.max(0, Math.min(float, (FLOAT.speed * (1 - FLOAT.ease) * driftMs) / 1000, rest - FLOAT.half));
    const away = Math.max(0, Math.min(float * FLOAT.outShare, rest - FLOAT.open));
    rise = smooth(clamp(ms / lift, 0, 1)) * (1 - smooth(clamp((ms - down) / FLOAT.sinkMs, 0, 1)));
    drift = even(ms / driftMs, FLOAT.ease);
    x = rest - far * (1 - drift) - away * even((ms - leave) / FLOAT.outMs, FLOAT.ease);
    drop = (1 - rise) * ((FLOAT.depth * lift) / FLOAT.liftMs);
    // the barge fades with the water under it, as one
    fade = rise;
    show = 1;
    gone = ms >= Math.max(down + FLOAT.sinkMs, leave + FLOAT.outMs);
  } else {
    const down = leave + 0.7 * SEA.leaveMs;
    rise = out(ms / SEA.riseMs) * (1 - sink((ms - down) / SEA.sinkMs));
    drift = out((ms - SEA.driftDelayMs) / driftMs) * (1 - smooth(clamp((ms - leave) / SEA.leaveMs, 0, 1)));
    x = lerp(-36, rest, drift);
    drop = (1 - rise) * SEA.depth;
    show = Math.min(1, drift * 3);
    gone = ms >= Math.max(down + SEA.sinkMs, leave + SEA.leaveMs);
  }
  // on the swell under its whole length
  let sum = 0, slope = 0, span = 0;
  for (let u = -30; u <= 30; u += 10) {
    const y = waterAt(x + u, t);
    sum += y;
    slope += u * y;
    span += u * u;
  }
  // eased into its most, so a steep wave never holds the deck stiff
  const lean = SEA.leanMost * Math.tanh((Math.atan(slope / span) * SEA.lean * (180 / Math.PI)) / SEA.leanMost);
  return { rise, drift, x, y: sum / 7, lean, t, drop, fade, show, gone };
}

/** A booster standing on the deck of a barge whose waterline's middle is at (x, y) px in the window: its middle and heading. */
export function onDeck(x: number, y: number, lean: number, u: number) {
  const h = HALF_LEN * u - MARK, a = (lean * Math.PI) / 180;
  return { x: x + h * Math.sin(a), y: y - h * Math.cos(a), a: lean };
}

/**
 * The water's answer to a landing (assets/sea holds the strokes and their keys): a wash beside the deck in the last half second, a crest off each end
 * of the hull at touchdown, the water under the deck spreading, a wake behind the barge as it leaves, and the mast's lamp once the booster is
 * secured. Times are ms from touchdown. The deck and the booster on it are not moved: the water alone takes the weight.
 */
export const REACT = {
  /** The longest frame the flight's clock takes whole, ms (Rocket's frame): the wait for touchdown is counted the same way, so a slow frame does not part the two. */
  frameMost: 50,
  /** The wash is on show from this long before touchdown, ms. */
  lead: 500,
  /** The lamp answers this long after touchdown, fades in over `lampIn` and settles from its first flare over `lampOn`, ms. */
  secured: 420, lampIn: 80, lampOn: 260,
  /** The lit lamp's soft halo, this many times the lamp's radius, and the spray a crest throws off its peak: a few flecks of ink, in the crest's own drawing. */
  halo: 2.2, spray: 'M2.2 -8.3h1.1v1.1h-1.1z M4.9 -6.2h0.9v0.9h-0.9z M-0.9 -7.2h0.9v0.9h-0.9z M6.6 -3.9h0.8v0.8h-0.8z',
} as const;

/** The wait for touchdown after a frame of `dt` ms (null: not known, so there is no wash). */
export const etaStep = (eta: number | null, dt: number) => (eta === null ? null : eta - clamp(dt, 0, REACT.frameMost));
/** The water's clock: `since` ms after the booster stood on the deck (null: not yet, and `eta` ms to go as far as is known). It waits at 0 for a booster that is late. */
export const waterClock = (eta: number | null, since: number | null) => (since !== null ? since : eta === null ? Number.NEGATIVE_INFINITY : Math.min(0, -eta));
/**
 * The wash's own clock. It runs on the wait alone and is not cut short by a touchdown that comes a little early (`etaAtLand` ms were left): it
 * runs out from where it was. A touchdown that was not expected within the wash's lead has no wash at all.
 */
export const washClock = (eta: number | null, since: number | null, etaAtLand: number | null) =>
  since === null ? (eta === null ? Number.NEGATIVE_INFINITY : -eta) : etaAtLand === null || etaAtLand > REACT.lead ? Number.POSITIVE_INFINITY : Math.min(0, -etaAtLand) + since;

/** An SVG matrix (a b c d e f), written in place: a frame makes none. */
export type Matrix = [number, number, number, number, number, number];
/** How much taller the strokes are drawn at strength `k` (the --rocket-sea-react tune: 1 as shipped); their ink is `k` times as dark, up to all of it. */
const tall = (k: number) => Math.sqrt(k), dark = (k: number) => Math.min(1, k);

/**
 * A fan of the wash, or the wake, off the hull's end on `side` (-1 left, 1 right) of a barge whose middle is `x` px along the sea, at sea time `t` s:
 * its place on the water into `m`, in the sea's box. Returns its opacity (0: not drawn, `m` untouched).
 */
export function fanAt(part: 'wash' | 'wake', ms: number, side: -1 | 1, x: number, t: number, k: number, m: Matrix) {
  const f = seaInk[part], alpha = seaValue(f.keys, ms, 4) * dark(k);
  if (alpha <= 0) return 0;
  const at = x + side * (f.edge + seaValue(f.keys, ms, 1));
  m[0] = side * seaValue(f.keys, ms, 2); m[1] = 0; m[2] = 0; m[3] = seaValue(f.keys, ms, 3) * tall(k); m[4] = at; m[5] = waterAt(at, t);
  return alpha;
}

/**
 * The crest that runs out from the hull's end on `side` of the landing place (`axis` px along the sea, where the barge stood: it stays there when the
 * barge leaves). The matrix is sheared so that both feet of the stroke stand on the wave as it is now, and the crest dissolves into the ordinary line.
 */
export function crestAt(ms: number, side: -1 | 1, axis: number, t: number, k: number, m: Matrix) {
  const c = seaInk.crest, alpha = seaValue(c.keys, ms, 4) * dark(k);
  if (alpha <= 0) return 0;
  const x = axis + side * (c.edge + seaValue(c.keys, ms, 1)), a = side * seaValue(c.keys, ms, 2);
  const backY = waterAt(x - c.back * a, t), frontY = waterAt(x + c.front * a, t), b = (frontY - backY) / (c.back + c.front);
  m[0] = a; m[1] = b; m[2] = 0; m[3] = seaValue(c.keys, ms, 3) * tall(k); m[4] = x; m[5] = backY + c.back * b;
  return alpha;
}

/** The broken line of disturbed water under the deck, spreading from the landing place and staying there. */
export function ripplesAt(ms: number, axis: number, k: number, m: Matrix) {
  const r = seaInk.ripples, alpha = seaValue(r.keys, ms, 4) * dark(k);
  if (alpha <= 0) return 0;
  m[0] = seaValue(r.keys, ms, 2); m[1] = 0; m[2] = 0; m[3] = seaValue(r.keys, ms, 3) * tall(k); m[4] = axis; m[5] = WATERLINE + r.dy;
  return alpha;
}

/**
 * The mast's lamp, in the barge's own drawing: dark until the booster is secured, then lit, with a short dip late in each beat (the pad beacon's
 * rhythm). It comes on small, flares a little past its size and settles, so that it reads as an answer. `big` is how many times its drawn size
 * it is lit at (the --rocket-sea-lamp tune): a lamp under three px across is a pink speck at a reader's size.
 */
export function lampAt(ms: number, m: Matrix, big = 1) {
  const on = ms - REACT.secured;
  if (on < 0) return 0;
  const l = seaInk.light, beat = on % l.periodMs, p = clamp(on / REACT.lampOn, 0, 1);
  const size = big * seaValue(l.keys, beat, 2) * (1 + 0.3 * Math.sin(Math.PI * p) - 0.5 * (1 - p) ** 2);
  m[0] = size; m[1] = 0; m[2] = 0; m[3] = size; m[4] = l.x; m[5] = l.y;
  return seaValue(l.keys, beat, 4) * clamp(on / REACT.lampIn, 0, 1);
}
