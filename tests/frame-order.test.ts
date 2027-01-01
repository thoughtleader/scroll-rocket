// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollTarget, TARGET_MQ, scrollTarget } from '../src/ScrollTarget';
import { askAgain, createLead, type FrameHost, shipFrames } from '../src/core/frames';

/**
 * The rocket's loop and the planet's read each other (the planet reads whether the rocket is out; the rocket reads where the planet is drawn), and each
 * sleeps until a scroll wakes it. A browser runs a frame's callbacks in the order they were asked for, so the order the two scroll listeners were added
 * in at load (the flight is a lazy chunk, the planet sets itself up at idle: either can be first) decided which loop ran first in every frame of the
 * flight, and the other saw it a frame late. core/frames makes the rocket's frame the first of the two whichever was woken first.
 */

/** Frames as a browser gives them: a frame runs the callbacks asked for before it began, in the order they were asked, less the ones taken back. */
const browser = () => {
  let ids = 0, t = 0;
  const asked = new Map<number, FrameRequestCallback>();
  const host: FrameHost = {
    requestAnimationFrame(f) { asked.set(++ids, f); return ids; },
    cancelAnimationFrame(id) { asked.delete(id); },
  };
  const frame = () => {
    t += 1000 / 60;
    for (const id of [...asked.keys()]) { const f = asked.get(id); if (!f) continue; asked.delete(id); f(t); }
  };
  return { host, frame, waiting: () => asked.size };
};

/** Two loops shaped as the package's are: asleep until woken, then each asks for its next frame inside its own. `follows: false` is the planet as it was. */
const page = ({ follows = true } = {}) => {
  const b = browser(), lead = createLead(), ran: string[] = [];
  let ship = 0, planet = 0, shipStays = true, onShipFrame = () => {};
  const frame = lead.frame(() => { ship = 0; ran.push('ship'); onShipFrame(); if (shipStays && !ship) ship = b.host.requestAnimationFrame(frame); });
  const start = () => { if (ship) return; ship = b.host.requestAnimationFrame(frame); lead.started(); };
  let planetAt = 0;
  const tick = (t: number) => { planet = 0; planetAt = t; ran.push('planet'); planet = b.host.requestAnimationFrame(tick); };
  const schedule = () => { if (!planet) planet = b.host.requestAnimationFrame(tick); };
  const unfollow = follows ? lead.follow(() => { planet = askAgain(planet, tick, b.host); }, () => planetAt) : () => {};
  const frames = (n: number) => { ran.length = 0; for (let i = 0; i < n; i++) b.frame(); return ran.join(' '); };
  /** A host's own frame loop, asked for now, that calls the handle's start in its `at`th frame. Returns the loops that ran in each of `n` frames. */
  const hosted = (at: number, n: number) => {
    let i = 0;
    const loop = () => { ran.push('host'); if (++i === at) lead.fromHost(start); b.host.requestAnimationFrame(loop); };
    b.host.requestAnimationFrame(loop);
    return () => Array.from({ length: n }, () => frames(1));
  };
  return { start, asked: () => lead.fromHost(start), hosted, schedule, frames, unfollow, waiting: b.waiting, rest: () => { shipStays = false; }, stay: () => { shipStays = true; }, inShipFrame: (f: () => void) => { onShipFrame = f; } };
};

describe('the order of the rocket\'s frame and the planet\'s', () => {
  it('is the rocket first when the planet\'s scroll listener was added first', () => {
    const p = page();
    p.schedule(); p.start(); // one scroll: the planet's listener, then the rocket's
    expect(p.frames(3)).toBe('ship planet ship planet ship planet');
  });

  it('is the rocket first when the rocket\'s scroll listener was added first', () => {
    const p = page();
    p.start(); p.schedule();
    expect(p.frames(3)).toBe('ship planet ship planet ship planet');
  });

  it('was the order of the listeners, without it', () => {
    const p = page({ follows: false });
    p.schedule(); p.start();
    expect(p.frames(2)).toBe('planet ship planet ship');
  });

  it('holds when the rocket\'s loop rests and starts again under a planet that never slept', () => {
    const p = page();
    p.start(); p.schedule();
    p.rest();
    expect(p.frames(3)).toBe('ship planet planet planet');
    p.stay(); p.start();
    expect(p.frames(2)).toBe('ship planet ship planet');
  });

  it('costs the planet no frame and gives it none twice', () => {
    const p = page();
    p.schedule(); p.start();
    expect(p.waiting()).toBe(2);
    expect(p.frames(1)).toBe('ship planet');
    expect(p.waiting()).toBe(2);
  });

  it('wakes no loop that is at rest', () => {
    const b = browser();
    expect(askAgain(0, () => {}, b.host)).toBe(0);
    expect(b.waiting()).toBe(0);
    const p = page();
    p.start();
    expect(p.frames(2)).toBe('ship ship');
  });

  it('takes nothing back when the rocket\'s loop starts again from inside its own frame', () => {
    // (a launch queued during the frame: the planet's turn in that same frame is still to come)
    const p = page();
    p.start(); p.schedule();
    p.rest();
    p.inShipFrame(() => { p.stay(); p.start(); p.inShipFrame(() => {}); });
    expect(p.frames(2)).toBe('ship planet ship planet');
  });

  it('costs the planet no frame when a host\'s own frame callback before it starts the rocket\'s loop', () => {
    const p = page(), run = p.hosted(3, 5);
    p.schedule();
    expect(run()).toEqual(['host planet', 'host planet', 'host planet', 'ship host planet', 'ship host planet']);
  });

  it('costs it none when that callback runs after it, and has the rocket first from the frame after the rocket\'s first', () => {
    const p = page();
    p.schedule();
    expect(p.frames(1)).toBe('planet');
    const run = p.hosted(2, 5);
    expect(run()).toEqual(['planet host', 'planet host', 'planet ship host', 'ship planet host', 'ship planet host']);
  });

  it('has the rocket first from the frame after its first, too, on a call of the host\'s made between frames', () => {
    const p = page();
    p.schedule();
    p.frames(2);
    p.asked();
    expect([p.frames(1), p.frames(1), p.frames(1)]).toEqual(['planet ship', 'ship planet', 'ship planet']);
  });

  it('is done with a host\'s call once it is over, and with one that throws', () => {
    const b = browser(), lead = createLead();
    let again = 0;
    lead.follow(() => { again++; }, () => 0);
    expect(() => lead.fromHost(() => { throw new Error('no'); })).toThrow('no');
    lead.started();
    expect([again, b.waiting()]).toEqual([1, 0]);
  });

  it('lets a follower go', () => {
    const p = page();
    p.unfollow();
    p.schedule(); p.start();
    expect(p.frames(1)).toBe('planet ship');
  });

  it('tells the followers in the order they came', () => {
    const b = browser(), lead = createLead(), ran: string[] = [];
    const loop = (name: string) => { let id = 0; const tick = () => { id = 0; ran.push(name); }; return { wake: () => { id = b.host.requestAnimationFrame(tick); }, again: () => { id = askAgain(id, tick, b.host); } }; };
    const planet = loop('planet'), stars = loop('stars'), ship = loop('ship');
    lead.follow(planet.again, () => 0); lead.follow(stars.again, () => 0);
    stars.wake(); planet.wake(); ship.wake(); lead.started();
    b.frame();
    expect(ran).toEqual(['ship', 'planet', 'stars']);
  });
});

/**
 * The real planet (flat, no 3D) in a page of 1440 x 900 that is 4300 px tall, frames stepped by hand as a browser gives them, and a loop that stands in
 * for the rocket's, written as Rocket's is: asleep until a scroll, its start told to `shipFrames`, the liftoff declared inside its frame.
 */
describe('the real planet and a liftoff', () => {
  const W = 1440, H = 900, TALL = 4300;
  const set = (o: object, k: string, v: unknown) => Object.defineProperty(o, k, { value: v, configurable: true, writable: true });
  let b = browser(), clock = 1000, root: Root | null = null, host: HTMLElement | null = null;
  const frame = () => { clock += 16; b.frame(); };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    b = browser(); clock = 1000;
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => b.host.requestAnimationFrame(() => f(clock)));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => b.host.cancelAnimationFrame(id));
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === TARGET_MQ, media: q, addEventListener() {}, removeEventListener() {} }));
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    set(window, 'requestIdleCallback', (f: () => void) => { f(); return 1; });
    set(window, 'cancelIdleCallback', () => {});
    set(window, 'innerWidth', W); set(window, 'innerHeight', H); set(window, 'scrollY', 0);
    set(document.documentElement, 'clientWidth', W); set(document.documentElement, 'scrollHeight', TALL);
    document.documentElement.setAttribute('style', '--target-3d: 0');
    const pill = document.createElement('button');
    pill.className = 'pill';
    pill.getBoundingClientRect = () => ({ left: 1290, top: 842, right: 1420, bottom: 880, width: 130, height: 38, x: 1290, y: 842, toJSON: () => ({}) });
    host = document.createElement('div');
    document.body.append(pill, host);
    scrollTarget.arcs = false; scrollTarget.near = 1; scrollTarget.flying = false;
  });
  afterEach(() => {
    act(() => root?.unmount()); root = null;
    document.body.replaceChildren(); document.documentElement.removeAttribute('style');
    scrollTarget.arcs = false; scrollTarget.near = 1; scrollTarget.flying = false;
    vi.unstubAllGlobals(); vi.restoreAllMocks();
  });

  /** How many frames after the one the rocket's loop declared the liftoff in the planet is first on show (0: that same frame). */
  function framesLate(first: 'planet' | 'rocket') {
    root = createRoot(host!);
    act(() => root!.render(createElement(ScrollTarget, { pathname: '/', anchors: { pill: '.pill' } })));
    const planet = host!.querySelector<HTMLElement>('.scroll-target')!;
    for (let i = 0; i < 60; i++) frame(); // (it starts after its first frame, lays itself out and comes to rest)
    expect(b.waiting()).toBe(0);
    let raf = 0, n = 0, late = -1;
    const rocket = shipFrames.frame(() => {
      raf = 0;
      // (a launch on a booster, its third frame: the planet comes up from far off at once, core/arc)
      if (++n === 3) { scrollTarget.arcs = true; scrollTarget.near = 0.3; scrollTarget.flying = true; }
      raf = requestAnimationFrame(rocket);
    });
    const start = () => { if (raf) return; raf = requestAnimationFrame(rocket); shipFrames.started(); };
    // one scroll, heard by the two scroll listeners in the order they were added at load
    set(window, 'scrollY', 100);
    if (first === 'rocket') start();
    window.dispatchEvent(new Event('scroll'));
    if (first === 'planet') start();
    for (let i = 0; i < 8 && late < 0; i++) { frame(); if (n >= 3 && planet.dataset.show === '1') late = n - 3; else expect(planet.dataset.show).toBe('0'); }
    cancelAnimationFrame(raf);
    return late;
  }

  it('shows the planet in the frame the liftoff is declared in when the rocket\'s scroll listener was added first', () => {
    expect(framesLate('rocket')).toBe(0);
  });

  it('shows it in that same frame when the planet\'s was added first (it came a frame late)', () => {
    expect(framesLate('planet')).toBe(0);
  });
});

describe('the package\'s loops keep that order', () => {
  const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

  it('the rocket\'s loop leads: its frame is marked, and its start from rest is told', () => {
    const rocket = read('src/Rocket.tsx');
    expect(rocket).toMatch(/const frame = shipFrames\.frame\(\(ts: number\) => \{/);
    expect(rocket).toMatch(/const start = \(\) => \{\s*if \(loop\.raf\) return;\s*loop\.last = now\(\);\s*loop\.raf = requestAnimationFrame\(frame\);[^}]*shipFrames\.started\(\);\s*\};/);
  });

  it('each of the handle\'s commands is told as a call of the host\'s', () => {
    const rocket = read('src/Rocket.tsx');
    for (const command of ['launch', 'home']) expect(rocket).toContain(`${command}: () => shipFrames.fromHost(() => asks.current?.${command}() ?? false),`);
    expect(rocket).toContain('cue: (name) => shipFrames.fromHost(() => asks.current?.cue(name) ?? false),');
  });

  it('the planet\'s loop and the star field\'s follow it, the planet first, and let go when they end', () => {
    const planet = read('src/ScrollTarget.tsx'), stars = read('src/starfield3d.ts');
    expect(planet).toMatch(/const unfollow = shipFrames\.follow\(\(\) => \{ raf = askAgain\(raf, tick\); \}, \(\) => ranAt\);/);
    expect(stars).toMatch(/const unfollow = shipFrames\.follow\(\(\) => \{ raf = askAgain\(raf, step\); \}, \(\) => ranAt\);/);
    // (each notes the time of the frame it has, first thing)
    expect(planet).toMatch(/const tick = \(frameT: number\) => \{\s*raf = 0;\s*ranAt = frameT;/);
    expect(stars).toMatch(/const step = \(nowMs: number\) => \{\s*raf = 0;\s*ranAt = nowMs;/);
    expect(planet.match(/unfollow\(\);/g)?.length).toBe(1);
    expect(stars.match(/unfollow\(\);/g)?.length).toBe(1);
    // (the star field is mounted from the planet's own setup, after the planet has begun to follow)
    expect(planet.indexOf('shipFrames.follow(')).toBeLessThan(planet.indexOf('m.mountStarfield('));
  });
});
