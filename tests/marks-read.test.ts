// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readMarks } from '../src/marksRead';

/**
 * A page of headings as a browser lays them: each has a place in the flow (`flow`) and, while it is held by `position: sticky` or stands in a fixed box,
 * a place in the window that has nothing to do with it (`held`). The stand-in rect gives the held place unless the heading (or the sticky box it is in)
 * has been put in the flow for the read, which is what the reader does.
 */
const SCROLL = 1500;
const inFlow = (n: Element | null): boolean => !n || n === document.documentElement || (getComputedStyle(n).position !== 'sticky' && inFlow(n.parentElement));
function heading(parent: Element, name: string, flow: number, style = '', held = 0) {
  const h = document.createElement('h2');
  h.textContent = name;
  if (style) h.setAttribute('style', style);
  h.getBoundingClientRect = () => ({ top: (inFlow(h) ? flow - SCROLL : held), left: 0, width: 600, height: 30, bottom: 0, right: 600, x: 0, y: 0, toJSON: () => ({}) });
  parent.appendChild(h);
  return h;
}
afterEach(() => document.body.replaceChildren());

describe('section marks: a heading\'s place in the flow of the page', () => {
  it('a heading in the flow is read where it is', () => {
    const a = heading(document.body, 'One', 400), b = heading(document.body, 'Two', 2100);
    expect(readMarks([a, b], SCROLL, document.documentElement).map((r) => [r.el.textContent, r.at])).toEqual([['One', 400], ['Two', 2100]]);
  });

  it('a sticky heading is read where it lies unstuck, not where it is held, and what it had inline is put back', () => {
    // (held at the top of the window with the page 1500 px down: read as it stands, both would be at 1500)
    const a = heading(document.body, 'One', 400, 'position: sticky; top: 8px; color: red', 0), b = heading(document.body, 'Two', 1100, 'position: sticky !important; top: 0px !important; left: 4px', 0), c = heading(document.body, 'Three', 2100);
    expect(readMarks([a, b, c], SCROLL, document.documentElement).map((r) => r.at)).toEqual([400, 1100, 2100]);
    expect([a.style.position, a.style.getPropertyPriority('position'), a.style.top, a.style.bottom, a.style.color]).toEqual(['sticky', '', '8px', '', 'red']);
    expect([b.style.position, b.style.getPropertyPriority('position'), b.style.top, b.style.getPropertyPriority('top'), b.style.right, b.style.left, b.style.getPropertyPriority('left')]).toEqual(['sticky', 'important', '0px', 'important', '', '4px', '']);
    expect(c.hasAttribute('style')).toBe(false);
  });

  it('a heading made sticky by a stylesheet is read unstuck too, and is left with no style attribute of its own', () => {
    const sheet = document.createElement('style');
    sheet.textContent = 'h2.held { position: sticky; top: 0px; }';
    document.head.appendChild(sheet);
    const a = heading(document.body, 'One', 400, '', 0);
    a.className = 'held';
    expect(getComputedStyle(a).position).toBe('sticky');
    expect(readMarks([a], SCROLL, document.documentElement).map((r) => r.at)).toEqual([400]);
    expect(a.hasAttribute('style')).toBe(false);
    expect(getComputedStyle(a).position).toBe('sticky');
    sheet.remove();
  });

  it('a heading in a sticky box is read with the box unstuck', () => {
    const box = document.createElement('header');
    box.setAttribute('style', 'position: sticky; top: 0px');
    document.body.appendChild(box);
    const a = heading(box, 'In the bar', 700, '', 10);
    expect(readMarks([a], SCROLL, document.documentElement).map((r) => r.at)).toEqual([700]);
    expect([box.style.position, box.style.top]).toEqual(['sticky', '0px']);
  });

  it('a heading in a fixed box is not on the page: it gets no mark', () => {
    const drawer = document.createElement('aside');
    drawer.setAttribute('style', 'position: fixed; top: 0px');
    document.body.appendChild(drawer);
    const inDrawer = heading(drawer, 'On this page', 0, '', 300), own = heading(document.body, 'Fixed itself', 0, 'position: fixed', 40), real = heading(document.body, 'Real', 900);
    expect(readMarks([inDrawer, own, real], SCROLL, document.documentElement).map((r) => r.el.textContent)).toEqual(['Real']);
  });
});

describe('section marks: the dash', () => {
  const target = readFileSync(join(__dirname, '..', 'src', 'ScrollTarget.tsx'), 'utf8');
  it('a click goes to the place the dash was measured for, not to the heading as it is drawn', () => {
    expect(target).not.toContain('scrollIntoView');
    expect(target).toMatch(/scrollTo\(\{ top: Math\.max\(0, mk\.at\[d\.i\]! - \(parseFloat\(getComputedStyle\(docEl\)\.scrollPaddingTop\) \|\| 0\)\), behavior: 'smooth' \}\)/);
  });

  it('its tooltip is written whenever it differs from the heading\'s words, not only when a dash moves', () => {
    const lay = target.slice(target.indexOf('const layMarks = () => {'), target.indexOf('const onMarkClick'));
    const keyed = lay.slice(lay.indexOf('if (key !== mk.key) {'), lay.indexOf('mk.lit = -1;'));
    expect(keyed).not.toContain('.title');
    expect(lay.slice(lay.indexOf('mk.lit = -1;'))).toMatch(/const name = markName\(mk\.dash\[k\]!\.i\); if \(mk\.els\[k\]!\.title !== name\) mk\.els\[k\]!\.title = name;/);
  });
});
