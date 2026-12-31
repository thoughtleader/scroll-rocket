// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollTarget, TARGET_MQ, scrollTarget } from '../src/ScrollTarget';

/**
 * The planet's goal and the rocket's arrival. The end of the planet's track depends on what the rocket sets when it mounts (`scrollTarget.arcs`,
 * `scrollTarget.drop`: the room the ship's lowest orbit needs over the corner button), and nothing lays the planet out again when it does. The goal is
 * the first thing a frame asks, so it brings the track's end up to date itself: the first frame after the rocket has come aims at the track with that
 * room in it, layout or no layout in between. (Left to chance, a recorded flight came out in one of two ways: 65-release, "the trace noise".)
 *
 * The real component, in a page of 1440 x 900 that is 4300 px tall, with a button in its corner, the flat planet (no 3D), and frames stepped by hand.
 */
const W = 1440, H = 900, TALL = 4300, PILL = { left: 1290, top: 842, right: 1420, bottom: 880 };
let frames: FrameRequestCallback[] = [], clock = 1000, root: Root | null = null, host: HTMLElement | null = null;
/** One frame, 16 ms on: every callback asked for since the last one. */
const frame = () => { clock += 16; const run = frames; frames = []; for (const f of run) f(clock); };
const set = (o: object, k: string, v: unknown) => Object.defineProperty(o, k, { value: v, configurable: true, writable: true });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  frames = []; clock = 1000;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === TARGET_MQ, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  // (the planet starts at idle after its first frame: here, at once)
  set(window, 'requestIdleCallback', (f: () => void) => { f(); return 1; });
  set(window, 'cancelIdleCallback', () => {});
  set(window, 'innerWidth', W); set(window, 'innerHeight', H); set(window, 'scrollY', 0);
  set(document.documentElement, 'clientWidth', W); set(document.documentElement, 'scrollHeight', TALL);
  document.documentElement.setAttribute('style', '--target-3d: 0');
  const pill = document.createElement('button');
  pill.className = 'pill';
  pill.getBoundingClientRect = () => ({ ...PILL, width: PILL.right - PILL.left, height: PILL.bottom - PILL.top, x: PILL.left, y: PILL.top, toJSON: () => ({}) });
  host = document.createElement('div');
  document.body.append(pill, host);
  scrollTarget.arcs = false; scrollTarget.drop = () => 0; scrollTarget.flying = false;
});
afterEach(() => {
  act(() => root?.unmount()); root = null;
  document.body.replaceChildren(); document.documentElement.removeAttribute('style');
  scrollTarget.arcs = false; scrollTarget.drop = () => 0;
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

/** The planet mounted and at rest with the page scrolled to `y`: where its middle stands, window px. */
function planetAt(y: number) {
  root = createRoot(host!);
  act(() => root!.render(createElement(ScrollTarget, { pathname: '/', anchors: { pill: '.pill' } })));
  frame(); // (the frame after which it starts; it lays itself out there)
  set(window, 'scrollY', y);
  window.dispatchEvent(new Event('scroll'));
  for (let i = 0; i < 400; i++) frame();
  return scrollTarget.pos.cy;
}
/** The rocket comes (core/orbit `orbitDrop` stands in as a plain number of px), as Rocket's effect sets it: no layout, no event. */
const rocketComes = (drop: number) => { scrollTarget.arcs = true; scrollTarget.drop = () => drop; };
const scrolls = () => { window.dispatchEvent(new Event('scroll')); frame(); return scrollTarget.pos.cy; };

describe('the planet\'s goal after the rocket has come', () => {
  it('stands on a track that ends above the corner button, and stays there frame after frame while nothing changes', () => {
    const y = planetAt(TALL - H);
    expect(y).toBeGreaterThan(H / 2); expect(y).toBeLessThan(PILL.top);
    expect(scrolls()).toBe(y); expect(scrolls()).toBe(y);
  });

  it('aims at the track with the room over the button in the very first frame after the rocket came, with no layout in between', () => {
    const y = planetAt(TALL - H);
    rocketComes(260);
    const first = scrolls();
    // (the ship's lowest orbit comes 260 px under the planet's middle, so the planet may stand no lower than that much above the button, less the margin)
    expect(first).toBeLessThan(y);
    // ...and that is the same goal a layout would have given it: a planet laid out after the rocket came moves the same way in its first frame
    act(() => root!.unmount()); root = null;
    scrollTarget.arcs = false; scrollTarget.drop = () => 0;
    const again = planetAt(TALL - H);
    expect(again).toBe(y);
    rocketComes(260);
    window.dispatchEvent(new Event('resize'));
    expect(scrolls()).toBe(first);
  });

  it('comes to rest where the lowest orbit clears the button, and goes back when the rocket has gone', () => {
    const y = planetAt(TALL - H);
    rocketComes(260);
    for (let i = 0; i < 400; i++) scrolls();
    const rest = scrollTarget.pos.cy;
    expect(rest).toBeLessThan(PILL.top - 260); expect(rest).toBeGreaterThan(PILL.top - 260 - 40);
    scrollTarget.arcs = false;
    expect(scrolls()).toBeGreaterThan(rest);
    for (let i = 0; i < 400; i++) scrolls();
    expect(scrollTarget.pos.cy).toBe(y);
  });
});
