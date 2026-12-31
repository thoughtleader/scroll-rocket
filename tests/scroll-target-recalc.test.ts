import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARKS_MAX, type MarkTrack, markAppr, markHeights, markLead, markNow, markY, thinMarks } from '../src/ScrollTarget';

/**
 * Reading the tuned values (getComputedStyle of <html>) and the pill's box restyles the page, so ScrollTarget re-reads them only where
 * its inputs change: the window's size, a page change, the pill (it comes in late, or moves) and the host's own event. The planet's
 * follow of the scroll is per frame (a rAF loop) and reads none of this.
 */
const source = readFileSync(join(__dirname, '..', 'src/ScrollTarget.tsx'), 'utf8');

describe('ScrollTarget re-reads its config on events, not on a timer', () => {
  it('has no interval that re-lays the planet out', () => {
    expect(source).not.toMatch(/setInterval\(\s*relayout/);
    expect(source).not.toMatch(/setInterval\([^)]*layout\(/);
  });

  it('keeps the quick liftoff check, which only schedules a frame, on a timer that stops in a hidden tab and with motion reduced', () => {
    expect(source).toMatch(/const liftCheck = \(\) => \{ if \(\(scrollTarget\.flying \? 1 : 0\) !== slideTo\) schedule\(\); \};/);
    expect(source).toMatch(/quietTicker\(liftCheck, 100, document, matchMedia\('\(prefers-reduced-motion: reduce\)'\), liftCheck\)/);
    expect(source).not.toMatch(/setInterval\(/);
  });

  it('re-reads on resize, on a page change, when the pill comes in or moves, and on the event the host names', () => {
    expect(source).toMatch(/addEventListener\('resize', relayout\)/);
    expect(source).toMatch(/useEffect\(\(\) => \{ update\.current\?\.\(\); \}, \[pathname\]\)/);
    expect(source).toMatch(/bodyMo\.observe\(document\.body, \{ childList: true \}\)/);
    expect(source).toMatch(/pillRo\.observe\(p\)/);
    expect(source).toMatch(/pillMo\.observe\(p, \{ attributes: true/);
    expect(source).toMatch(/addEventListener\('transitionend', onPillGlide\)/);
    // The event's name is the host's, passed in as `resnapEvent`.
    expect(source).toMatch(/addEventListener\(resnap, relayout\)/);
  });

  it('lets every observer and listener go with the effect', () => {
    expect(source).toMatch(/bodyMo\.disconnect\(\); pillMo\.disconnect\(\); pillRo\.disconnect\(\)/);
    expect(source).toMatch(/removeEventListener\(resnap, relayout\)/);
    expect(source).toMatch(/removeEventListener\('transitionend', onPillGlide\)/);
  });
});

/**
 * The section marks: a dash for each heading, at the height the planet has when that heading is at the top of the window. The heights come from a pure
 * rule (the frame's own progress-to-height rule, settled), and the dashes are written with the layout and on the scroll event, never in the frame.
 */
describe('section marks', () => {
  // The demo at 1440 x 900: a planet of 92 px (radius 46), a track that ends above the pill, the approach on (1 to 1.7, never past 15% of the window).
  const track: MarkTrack = { r: 46, bottom: 790, rest: Infinity, appr: true, far: 1, near: 1.7, curve: 0.5, cap: (0.15 * 1440) / 92 };
  const flat: MarkTrack = { ...track, appr: false };

  it('puts a heading at the top of the page where the planet starts and one at the end where it ends', () => {
    // 66 px of headroom plus the planet's radius at its far size; the line its track ends above less its radius at its near size.
    expect(markY(0, track)).toBeCloseTo(66 + 46, 6);
    expect(markY(1, track)).toBeCloseTo(790 - 46 * 1.7, 6);
    expect(markY(0.5, flat)).toBeCloseTo((66 + 46 + 790 - 46) / 2, 6);
  });

  it('maps heading offsets to dash heights by the scroll progress that brings each to the top', () => {
    const offsets = [0, 300, 1500, 3000], scrollMax = 3000;
    const got = markHeights(offsets, scrollMax, track);
    expect(got.map((d) => d.i)).toEqual([0, 1, 2, 3]);
    expect(got.map((d) => d.p)).toEqual([0, 0.1, 0.5, 1]);
    for (const d of got) expect(d.y).toBeCloseTo(markY(d.p, track), 9);
    // Halfway down, the planet has come 0.5 x 0.5 + 0.5 x 0.5^2.4 of the way near: the height is taken with that size.
    const a = 1 + 0.7 * (0.25 + 0.5 * 0.5 ** 2.4);
    expect(markAppr(0.5, track)).toBeCloseTo(a, 9);
    expect(got[2].y).toBeCloseTo(66 + 46 * a + 0.5 * (790 - 46 * a - (66 + 46 * a)), 9);
    // Further down the page is always lower in the lane.
    for (let i = 1; i <= 100; i++) expect(markY(i / 100, track)).toBeGreaterThan(markY((i - 1) / 100, track));
  });

  it('keeps the frame and the drag on the rule the marks are taken from', () => {
    expect(source).toMatch(/const pc = \(1 - cfg\.apprCurve\) \* pS \+ cfg\.apprCurve \* Math\.pow\(pS, 2\.4\);/);
    expect(source).toMatch(/appr = cfg\.appr \? Math\.min\(cfg\.apprFar \+ \(cfg\.apprNear - cfg\.apprFar\) \* pc, Math\.max\(1, \(0\.15 \* docEl\.clientWidth\) \/ cfg\.size\)\) : 1;/);
    expect(source).toMatch(/geo\.top = HEADROOM \+ geo\.r \* appr; geo\.end = Math\.max\(geo\.top, Math\.min\(geo\.bottom - geo\.r \* appr, restsAt\(\)\)\);/);
    expect(source).toMatch(/return geo\.top \+ p \* Math\.max\(0, geo\.end - geo\.top\);/);
    expect(source).toMatch(/const p = clamp\(\(e\.clientY - grabDy - geo\.top\) \/ Math\.max\(1, geo\.end - geo\.top\), 0, 1\);/);
  });

  it('ends the lane where the planet rests when the ship\'s orbits must stay clear of the corner button', () => {
    // With a booster the planet's track ends higher than the button alone asks (the demo at 1440 x 900: its middle at 659.6, not 711.8).
    const kept: MarkTrack = { ...track, rest: 659.6 };
    expect(markY(1, track)).toBeCloseTo(711.8, 6);
    expect(markY(1, kept)).toBeCloseTo(659.6, 6);
    // The top of the lane is the same, and every dash between is as much higher as the page is scrolled there: where the planet itself stands.
    expect(markY(0, kept)).toBe(markY(0, track));
    for (let i = 1; i <= 100; i++) {
      const p = i / 100, a = markAppr(p, kept), top = 66 + 46 * a;
      expect(markY(p, kept)).toBeCloseTo(top + p * (Math.min(790 - 46 * a, 659.6) - top), 9);
      expect(markY(p, kept)).toBeLessThan(markY(p, track));
      expect(markY(p, kept)).toBeGreaterThan(markY((i - 1) / 100, kept));
    }
    // The last heading's dash is the page's end: the planet's resting place, not the old track's end.
    const got = markHeights([0, 1500, 3100], 3000, kept);
    expect(got[got.length - 1].y).toBeCloseTo(659.6, 6);
    // A rest above the top of the lane leaves the planet (and every dash) at the top; no rest asked for is the old rule.
    expect(markY(1, { ...track, rest: 0 })).toBeCloseTo(66 + 46 * 1.7, 6);
    // The marks read the same rest the frame does, with the layout, and are laid again on a scroll where it has changed since.
    expect(source).toMatch(/mk\.track\.rest = restsAt\(\);/);
    expect(source).toMatch(/if \(restsAt\(\) !== mk\.track\.rest\) \{ layMarks\(\); return; \}/);
  });

  it('thins a long page to 24 dashes, spread evenly, the first heading always among them', () => {
    expect(thinMarks(5, MARKS_MAX)).toEqual([0, 1, 2, 3, 4]);
    const kept = thinMarks(120, MARKS_MAX);
    expect(kept).toHaveLength(24);
    expect(kept.slice(0, 4)).toEqual([0, 5, 10, 15]);
    const offsets = Array.from({ length: 120 }, (_, i) => 200 + i * 323), got = markHeights(offsets, 200 + 120 * 323 - 900, track);
    expect(got.length).toBeLessThanOrEqual(24);
    expect(got[0].i).toBe(0);
    for (let k = 1; k < got.length; k++) expect(got[k].y - got[k - 1].y).toBeGreaterThanOrEqual(4);
  });

  it('makes one dash of headings that would come closer than 4 px, and gives the page\'s end to its last heading', () => {
    // Three headings share the last window of the page (the page scrolls 3000 px): none can reach the top, all stand at the end, as the last of them.
    const got = markHeights([100, 1500, 3100, 3400, 3700], 3000, track);
    expect(got.map((d) => d.i)).toEqual([0, 1, 4]);
    expect(got[2].p).toBe(1);
    expect(got[2].from).toBe(2); // (it stands for all three)
    // Mid-page, two headings 10 px apart on a long page are one dash: the earlier one's.
    const near = markHeights([1000, 1010, 20000], 40000, track);
    expect(near.map((d) => [d.i, d.from])).toEqual([[0, 0], [2, 2]]);
    // No headings, or a page that does not scroll: nothing to mark, and nothing divided by zero.
    expect(markHeights([], 3000, track)).toEqual([]);
    expect(markHeights([50], 0, track).every((d) => Number.isFinite(d.y))).toBe(true);
  });

  it('names the section the reader is in: the last heading to reach the top, none above the first, the last at the page\'s end', () => {
    const offsets = [300, 1500, 3100, 3400], scrollMax = 3000;
    expect(markNow(offsets, 0, scrollMax)).toBe(-1);
    expect(markNow(offsets, 297, scrollMax)).toBe(-1);
    expect(markNow(offsets, 299, scrollMax)).toBe(0); // (within 2 px: scroll positions are not whole numbers on every screen)
    expect(markNow(offsets, 1499.4, scrollMax)).toBe(1);
    expect(markNow(offsets, 2900, scrollMax)).toBe(1);
    expect(markNow(offsets, 3000, scrollMax)).toBe(3);
    expect(markNow([], 500, scrollMax)).toBe(-1);
  });

  it('counts a heading in the top quarter of the window as reached, but never before the planet has come to its dash', () => {
    const offsets = [300, 1500, 3100, 3400], scrollMax = 3000;
    // 900 px of window: a heading 225 px below the top is the section the reader would land in; one px lower (and the 2 px of slack) it is still the one before.
    expect(markLead(0.25, 900, scrollMax, track)).toBe(225);
    expect(markNow(offsets, 1500 - 225, scrollMax, 225)).toBe(1);
    expect(markNow(offsets, 1500 - 228, scrollMax, 225)).toBe(0);
    expect(markNow(offsets, 0, scrollMax, 225)).toBe(-1);
    expect(markNow(offsets, 80, scrollMax, 225)).toBe(0);
    // The page's end still belongs to its last heading, and the one before it gets its turn on the way there.
    expect(markNow(offsets, 2900, scrollMax, 225)).toBe(2);
    expect(markNow(offsets, 3000, scrollMax, 225)).toBe(3);
    // On a short page a quarter of the window is a long way down the lane: the lead is cut to the scroll that moves the planet by its own radius.
    const lane = markY(1, track) - markY(0, track);
    expect(markLead(0.25, 900, 600, track)).toBeCloseTo((46 * 600) / lane, 9);
    expect(markLead(0.25, 900, 600, track)).toBeLessThan(225);
    expect(markLead(0, 900, scrollMax, track)).toBe(0);
  });

  it('writes the dashes with the layout and the current one on the scroll event, never in the frame', () => {
    const frame = source.slice(source.indexOf('const tick = (frameT: number) => {'), source.indexOf('const schedule = () =>'));
    expect(frame.length).toBeGreaterThan(1000);
    expect(frame).not.toMatch(/mark|label/i);
    // The layout (resize, page change, the body's size, the pill, the host's event) ends by laying the marks; the scroll event and the grab do the rest.
    expect(source).toMatch(/if \(gl && cfg\.gl\) refreshPalette\(\);\n\s+layMarks\(\);\n\s+\};/);
    expect(source).toMatch(/addEventListener\('scroll', markScroll, \{ passive: true \}\)/);
    expect(source).toMatch(/hit\.addEventListener\('pointerdown', onMarkGrab\)/);
    expect(source).toMatch(/removeEventListener\('scroll', markScroll\)/);
    expect(source).toMatch(/hit\.removeEventListener\('pointerdown', onMarkGrab\)/);
    expect(source).toMatch(/delete \(window as unknown as \{ __marks\?: unknown \}\)\.__marks;/);
  });

  it('uses no accent colour, and shows nothing unless the planet is in and staying', () => {
    const css = readFileSync(join(__dirname, '..', 'styles.css'), 'utf8');
    const rules = css.split('\n').filter((l) => /scroll-target__(marks?|label)/.test(l) || /^\s+(position: absolute; right: 0; width: var\(--mark-len|background: var\(--muted\)|background: color-mix|white-space|opacity: 0; transition: opacity var\(--target-mark-fade)/.test(l));
    expect(rules.length).toBeGreaterThan(8);
    expect(rules.join('\n')).not.toMatch(/--accent|orange|#d6336c/);
    expect(css).toMatch(/\.scroll-target__marks \{ position: absolute; inset: 0; opacity: 0;/);
    expect(css).toMatch(/\.scroll-target\[data-grab="1"\] \.scroll-target__marks \{ opacity: 1;/);
    expect(css).toMatch(/html\[data-target-drag\] \.scroll-target__label\[data-on="1"\] \{ opacity: 1;/);
    expect(css).toMatch(/\.scroll-target, \.scroll-target__label \{ display: none; \}/);
  });
});
