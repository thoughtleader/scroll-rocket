/**
 * The section marks' rule (ScrollTarget draws them): where the dash of a heading stands in the planet's lane, which headings get one, and which the reader
 * is in. Pure: no page is read here. Internal to the package: not part of the `./target` entry.
 */
import { clamp } from './math';

/** Room above the planet at the top of the page: the ship goes round it there too. */
export const HEADROOM = 66;
/** The headings a page is marked by, unless the host passes its own selector. */
export const MARKS_SEL = 'h2, [data-rocket-mark]';
/** The most dashes drawn (a longer page keeps every so-many-th heading), the most headings read for the label's names, and the least room between two dashes (px). */
export const MARKS_MAX = 24, MARKS_READ = 240, MARK_GAP = 4;
/** How far a heading may still be below the window's top and count as reached (px: scroll positions are not whole numbers on every screen). */
const MARK_SLACK = 2;
/**
 * What the planet's height is taken from: its resting radius, the line its track ends above, the lowest its middle may stand for the ship's orbits to stay
 * clear of the corner button (`rest`: Infinity where nothing asks for that), and the approach (off, or from `far` to `near` along `curve`, never past `cap`).
 */
export type MarkTrack = { r: number; bottom: number; rest: number; appr: boolean; far: number; near: number; curve: number; cap: number };
/** How near the planet has come at scroll progress `p` (1 = its resting size): the frame's own rule, settled. */
export const markAppr = (p: number, t: MarkTrack) => (t.appr ? Math.min(t.far + (t.near - t.far) * ((1 - t.curve) * p + t.curve * p ** 2.4), t.cap) : 1);
/** The height (window px) the planet's centre settles at with the page at scroll progress `p`: the same progress-to-height rule the frame and the drag use. */
export function markY(p: number, t: MarkTrack) {
  const a = markAppr(p, t), top = HEADROOM + t.r * a, end = Math.max(top, Math.min(t.bottom - t.r * a, t.rest));
  return top + p * (end - top);
}
/** Which of `n` things stand when only `max` are kept: spread evenly through them, the first always. */
export function thinMarks(n: number, max: number) {
  const out: number[] = [];
  if (n <= max) { for (let i = 0; i < n; i++) out.push(i); return out; }
  for (let k = 0; k < max; k++) out.push(Math.floor((k * n) / max));
  return out;
}
/** A dash: the heading it is named for and goes to (`i`), the first heading it stands for (`from`: every heading from there to the next dash's is under it), its scroll progress and its height. */
export type MarkDash = { i: number; from: number; p: number; y: number };
/**
 * The dashes for headings at `offsets` (px from the top of the page, in order) on a page that scrolls `scrollMax` px: at most `max` of them, each at the
 * height of the scroll progress that brings its heading to the top (a heading the page's end comes before stays at the end). Two that would come closer
 * than `gap` px are one dash: the earlier heading's, but at the page's end the last one's (the end of the page is its last section).
 */
export function markHeights(offsets: readonly number[], scrollMax: number, t: MarkTrack, max = MARKS_MAX, gap = MARK_GAP) {
  const out: MarkDash[] = [];
  for (const i of thinMarks(offsets.length, max)) {
    const p = clamp(offsets[i]! / Math.max(1, scrollMax), 0, 1), y = markY(p, t), prev = out[out.length - 1];
    if (prev && y - prev.y < gap) { if (p >= 1) { prev.i = i; prev.p = p; prev.y = y; } continue; }
    out.push({ i, from: i, p, y });
  }
  return out;
}
/**
 * How far below the window's top a heading already counts as reached, px: `share` of the window's height (a reader who lets go with a heading in the top
 * of the window has landed in its section, not in the tail of the one before), but never so far that the planet's disc has not yet come to that heading's dash.
 */
export function markLead(share: number, vh: number, scrollMax: number, t: MarkTrack) {
  return Math.max(0, Math.min(share * vh, (t.r * scrollMax) / Math.max(1, markY(1, t) - markY(0, t))));
}
/** How far the page must be scrolled for the marks to stay while the ship is home, px: at the very top of the page nothing is drawn. */
export const MARK_REST_TOP = 4;
/** Whether the marks stay with the ship home and no planet out: the rest switch on (`on`: with marks at all), and the page scrolled `top` px off its top. */
export const markRests = (on: boolean, top: number) => on && top > MARK_REST_TOP;
/**
 * The height (window px) of the tick that stands in for the planet while the ship is home, with the page scrolled `top` of `scrollMax` px: where the
 * planet's centre would settle, by the same progress-to-height rule, so the tick passes a dash as that dash's heading passes the window's top.
 */
export const markTick = (top: number, scrollMax: number, t: MarkTrack) => markY(clamp(top / Math.max(1, scrollMax), 0, 1), t);
/** The heading the reader is in with the page scrolled to `top`: the last one within `lead` px of the window's top or above it (or that the page's end has come to), -1 above the first. */
export function markNow(offsets: readonly number[], top: number, scrollMax: number, lead = 0) {
  let lo = 0, hi = offsets.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (Math.min(offsets[mid]! - lead, scrollMax) <= top + MARK_SLACK) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at;
}
