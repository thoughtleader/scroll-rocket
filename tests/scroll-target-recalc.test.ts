import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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

  it('keeps the quick liftoff check, which only schedules a frame', () => {
    expect(source).toMatch(/setInterval\(\(\) => \{ if \(\(scrollTarget\.flying \? 1 : 0\) !== slideTo\) schedule\(\); \}, 100\)/);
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
