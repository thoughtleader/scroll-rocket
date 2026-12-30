/**
 * The sea by the pad's button and the barge on it (flight/sea draws them): where it fits, its four ink wave lines, its timing and where
 * the deck is. Pure: no DOM and no clock of its own, so the booster's path and the drawing agree on where the barge is at any moment.
 */
import { HALF_LEN } from './boosterPath';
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
const OWN = LINES[2];

/** The line at `x` px along it, from its rest height: rounded troughs, pointed crests. */
function shape(line: WaveLine, x: number) {
  const u = (((x / PERIOD) % 1) + 1) % 1;
  const n = u * line.crests.length, i = Math.floor(n);
  const swell = line.swell * Math.sin(u * 2 * Math.PI + line.phase);
  return swell + line.crest * (line.crests[i] * Math.abs(Math.sin(Math.PI * n)) ** 0.8 - 0.62);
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
 * The sea `ms` after it was called: how far up it is, the barge's way in (0 the open end, 1 at rest), its place in the box and on the
 * swell. `landed`: when the booster stood on it (null: not yet), after which the barge goes back out and the sea sinks away.
 */
export function seaAt(ms: number, width: number, driftMs: number, landed: number | null) {
  const leave = landed === null ? Infinity : landed + SEA.beatMs, down = leave + 0.7 * SEA.leaveMs;
  const rise = out(ms / SEA.riseMs) * (1 - sink((ms - down) / SEA.sinkMs));
  const drift = out((ms - SEA.driftDelayMs) / driftMs) * (1 - smooth(clamp((ms - leave) / SEA.leaveMs, 0, 1)));
  const x = lerp(-36, width * SEA.rest, drift), t = ms / 1000;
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
  return { rise, drift, x, y: sum / 7, lean, t, gone: ms >= Math.max(down + SEA.sinkMs, leave + SEA.leaveMs) };
}

/** A booster standing on the deck of a barge whose waterline's middle is at (x, y) px in the window: its middle and heading. */
export function onDeck(x: number, y: number, lean: number, u: number) {
  const h = HALF_LEN * u - MARK, a = (lean * Math.PI) / 180;
  return { x: x + h * Math.sin(a), y: y - h * Math.cos(a), a: lean };
}
