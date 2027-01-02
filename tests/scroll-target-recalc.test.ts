import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARK_REST_TOP, MARKS_MAX, type MarkTrack, markAppr, markHeights, markLead, markNow, markRests, markTick, markY, thinMarks } from '../src/core/marks';
import { tuneRow } from '../src/core/tune';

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

  it('at rest, puts the tick where the planet would stand for the page as it is scrolled', () => {
    const kept: MarkTrack = { ...track, rest: 659.6 };
    // A long page read to its middle: scrolled 1740 of 3400 px. The tick is at the height the planet settles at for that progress, on the track in force.
    const p = 1740 / 3400, a = markAppr(p, kept), top = 66 + 46 * a;
    expect(markTick(1740, 3400, kept)).toBe(markY(p, kept));
    expect(markTick(1740, 3400, kept)).toBeCloseTo(top + p * (Math.min(790 - 46 * a, 659.6) - top), 9);
    // (the planet has come to 1.249 times its size there, so its lane runs from 123.5 to 659.6: 123.5 + 0.512 x 536.1, written at the whole pixel)
    expect(Math.round(markTick(1740, 3400, kept))).toBe(398);
    // The top and the end of the page are the ends of the planet's track, and scrolling down never takes the tick up.
    expect(markTick(0, 3400, kept)).toBeCloseTo(66 + 46, 6);
    expect(markTick(3400, 3400, kept)).toBeCloseTo(659.6, 6);
    for (let y = 100; y <= 3400; y += 100) expect(markTick(y, 3400, kept)).toBeGreaterThan(markTick(y - 100, 3400, kept));
    // It passes a dash as that dash's heading passes the window's top: the two are one rule.
    for (const d of markHeights([300, 1500, 3100], 3400, kept)) expect(markTick(d.p * 3400, 3400, kept)).toBeCloseTo(d.y, 9);
    // A scroll position past either end (a rubber band, a page that has just grown shorter) stays on the track; a page that does not scroll divides nothing by zero.
    expect(markTick(-80, 3400, kept)).toBe(markTick(0, 3400, kept));
    expect(markTick(5000, 3400, kept)).toBe(markTick(3400, 3400, kept));
    expect(Number.isFinite(markTick(0, 0, kept))).toBe(true);
  });

  it('at rest, draws nothing at the top of the page or with the switch off', () => {
    expect(MARK_REST_TOP).toBe(4);
    expect(markRests(true, 1740)).toBe(true);
    expect(markRests(true, 5)).toBe(true);
    expect(markRests(true, 4)).toBe(false);
    expect(markRests(true, 0)).toBe(false);
    expect(markRests(false, 1740)).toBe(false);
    // The switch is read with the marks' layout, on unless set off, and counts only where there are marks at all: not on a page that cannot scroll,
    // not with --target-marks 0, and not while the rocket is grounded or motion is reduced (the mode is 0 for each of those).
    const rest = tuneRow('--target-marks-rest');
    expect(rest).toMatchObject({ def: 1, hold: 'switch', min: 0, max: 1, group: 'planet' });
    expect(source).toContain("const rs = parseFloat(cs.getPropertyValue('--target-marks-rest'));");
    expect(source).toContain(`mk.rest = mk.mode > 0 && (Number.isFinite(rs) ? rs >= 0.5 : ${rest?.def === 1});`);
    expect(source).toContain('mk.mode = !sel || !mq.matches || max <= 4 ? 0 :');
    expect(source).toContain('const mq = notGrounded(matchMedia(TARGET_MQ));');
    // With the switch off the attribute is not there at all, and the stylesheet's rules for the rest all hang on it.
    expect(source).toContain("say = !mk.rest ? '' : on ? '1' : '0';");
    expect(source).toContain("if (say) marksEl.dataset.rest = say; else marksEl.removeAttribute('data-rest');");
  });

  it('at rest, writes the tick on the scroll event and with the layout, and fades marks across when their track changes', () => {
    // markRest is the one writer of data-rest and of the tick's place; it is called from the scroll handler and from the lay, nowhere else.
    expect(source.match(/\bmarkRest\(\);/g)).toHaveLength(2);
    const scroll = source.slice(source.indexOf('const markScroll = () => {'), source.indexOf('const layMarks = () => {'));
    expect(scroll).toMatch(/if \(scrollTarget\.dragging\) placeLabel\(\);\n\s+markRest\(\);\n\s+\};/);
    expect(source).toContain("if (at.length) markScroll(); else { mk.now = -1; labelEl.dataset.on = '0'; markRest(); }");
    expect(source.match(/\.tick\.style\./g)).toHaveLength(1);
    expect(source.match(/dataset\.rest|'data-rest'/g)).toHaveLength(3); // (set, taken off with the switch, taken off with the effect)
    // No timer and no frame does any of it: the fade is the stylesheet's.
    expect(source).not.toMatch(/setTimeout\([^)]*mark/i);
    // A track that ends somewhere else under marks on show at rest (the rocket's measure come late, a resize): the lay itself sees it, however it was called.
    const lay = source.slice(source.indexOf('const layMarks = () => {'), source.indexOf('const onMarkClick'));
    expect(lay).toMatch(/const was = mk\.track\.rest;[\s\S]+mk\.track\.rest = restsAt\(\);[\s\S]+if \(mk\.said === '1' && mk\.track\.rest !== was\) \{/);
    expect(lay).toContain("mk.face ^= 1; mk.els = faces[mk.face]!.els; mk.tickY = NaN; mk.key = '';");
  });

  it('at rest, shows the dashes with no planet out and the tick only without it, in ink and grey, with a fade of 150 to 200 ms', () => {
    const css = readFileSync(join(__dirname, '..', 'styles.css'), 'utf8');
    // The dashes: the planet's column is hidden with no planet out, so the marks say for themselves that they are to be seen.
    expect(css).toMatch(/\.scroll-target__marks\[data-rest="1"\] \{ opacity: 1; visibility: visible;/);
    expect(css).toContain('.scroll-target[data-grab="1"] .scroll-target__mark, .scroll-target__marks[data-rest="1"] .scroll-target__mark { pointer-events: auto; cursor: pointer; }');
    // The tick: ink, hidden by itself, and shown only at rest with no planet in.
    const tick = css.slice(css.indexOf('.scroll-target__tick {'), css.indexOf('}', css.indexOf('.scroll-target__tick {')));
    expect(tick).toContain('background: var(--ink);');
    expect(tick).toContain('opacity: 0; visibility: hidden;');
    expect(tick).not.toMatch(/--accent/);
    expect(css).toContain('.scroll-target:not([data-grab="1"]) .scroll-target__marks[data-rest="1"] .scroll-target__tick { opacity: 1; visibility: visible;');
    const fades = [...css.matchAll(/scroll-target__(?:tick|face)[^\n]*?opacity (\d+)ms/g)].map((m) => +m[1]);
    expect(fades.length).toBeGreaterThanOrEqual(3);
    for (const ms of fades) { expect(ms).toBeGreaterThanOrEqual(150); expect(ms).toBeLessThanOrEqual(200); }
    // Every rule of the rest is inside the block for where the rocket flies, and that block takes the planet's column off the page while grounded.
    const fly = css.slice(css.indexOf('@media (min-width: 768px) and (prefers-reduced-motion: no-preference) and (hover: hover) {\n  html { scrollbar-width: none; }'), css.indexOf('.scroll-target svg { display: block;'));
    for (const rule of ['.scroll-target__marks[data-rest="1"]', '.scroll-target__tick {', '.scroll-target__face {']) expect(fly).toContain(rule);
    expect(fly).toContain('html[data-rocket-grounded] :is(.scroll-target, .scroll-target__label, .scroll-target__glhost, .starfield) { display: none !important; }');
    expect(css.slice(0, css.indexOf(fly))).not.toMatch(/scroll-target__(tick|face)|data-rest/);
    expect(css.slice(css.indexOf(fly) + fly.length)).not.toMatch(/scroll-target__(tick|face)|data-rest/);
  });

  it('uses no accent colour, and shows nothing unless the planet is in and staying or the marks are at rest', () => {
    const css = readFileSync(join(__dirname, '..', 'styles.css'), 'utf8');
    const rules = css.split('\n').filter((l) => /scroll-target__(marks?|label|tick|face)/.test(l) || /^\s+(position: absolute; right: 0; width: var\(--mark-len|background: var\(--muted\)|background: color-mix|white-space|opacity: 0; transition: opacity var\(--target-mark-fade)/.test(l));
    expect(rules.length).toBeGreaterThan(8);
    expect(rules.join('\n')).not.toMatch(/--accent|orange|#d6336c/);
    expect(css).toMatch(/\.scroll-target__marks \{ position: absolute; inset: 0; opacity: 0;/);
    expect(css).toMatch(/\.scroll-target\[data-grab="1"\] \.scroll-target__marks \{ opacity: 1;/);
    expect(css).toMatch(/html\[data-target-drag\] \.scroll-target__label\[data-on="1"\] \{ opacity: 1;/);
    expect(css).toMatch(/\.scroll-target, \.scroll-target__label \{ display: none; \}/);
  });
});
