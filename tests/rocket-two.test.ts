// @vitest-environment happy-dom
/**
 * Two rockets that overlap for a moment (a page change mounts the new button before the old one has gone): the one that stays keeps the page's marks.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Rocket } from '../src/Rocket';
import { ScrollTarget } from '../src/ScrollTarget';

const anchors = { pill: '.rocket-pill', glyph: '.rocket-pill__glyph', count: '.rocket-pill__count > span', tower: '.rocket-pill__tower', icon: '.rocket-pill__icon', grid: ':not(*)', label: 'Menu' };
const flight = (key: string) => [
  createElement(ScrollTarget, { key: `${key}t`, pathname: '/', anchors: { pill: '.rocket-pill' } }),
  createElement(Rocket, { key, open: false, pill: true, arrived: true, pathname: '/', anchors }),
];
const marks = () => [...document.documentElement.attributes].map((a) => a.name).filter((n) => n.startsWith('data-rocket-')).sort();

afterEach(() => { vi.unstubAllGlobals(); for (const n of marks()) document.documentElement.removeAttribute(n); });

describe('two rockets on a page for a moment', () => {
  it.each([['the second', 'a'], ['the first', 'b']] as const)('keeps the marks of the one that stays when %s goes', async (_, stays) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: !/reduce|hover: none|max-width/.test(q), media: q, addEventListener() {}, removeEventListener() {} }));
    document.body.innerHTML = '<button class="rocket-pill"><span class="rocket-pill__glyph"></span><span class="rocket-pill__label">Menu</span><svg class="rocket-pill__icon"></svg></button>';
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () => { root.render([...flight('a'), ...flight('b')]); });
    expect(marks()).toEqual(['data-rocket-phase']);
    await act(async () => { root.render(flight(stays)); });
    expect(marks()).toEqual(['data-rocket-phase']);
    expect(document.documentElement.getAttribute('data-rocket-phase')).toBe('pad');
    await act(async () => { root.unmount(); });
    // (the last one takes them all off, and the planet's mark gives the scrollbar back)
    expect(marks()).toEqual(['data-rocket-gone']);
  });

  it('says every mark the flight writes again', () => {
    const rocket = readFileSync(join(__dirname, '..', 'src', 'Rocket.tsx'), 'utf8'), at = rocket.indexOf('const restamp = ');
    const again = rocket.slice(at, rocket.indexOf('flightsUp.push(restamp)', at));
    for (const mark of ['rocketPhase = phase', "'data-rocket-flying', ship.phase !== 'pad'", "'data-rocket-fuel', vap.shiver", "'data-rocket-count', cnt.cdUi", 'if (down) docEl.setAttribute(GROUNDED']) expect(again, mark).toContain(mark);
  });
});
