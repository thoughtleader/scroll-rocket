// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageMoves, primePaints } from '../src/flight/prime';

/** A flight's first paints are made in the page's quiet moments, by throwaway copies that no eye sees and that are gone a moment later. */
describe('primePaints', () => {
  afterEach(() => {
    vi.useRealTimers(); delete (document as { getAnimations?: unknown }).getAnimations;
    document.documentElement.removeAttribute('style');
  });
  const stand = (o: { up?: boolean; rest?: boolean; seen?: boolean; loaded?: boolean; sea?: boolean } = {}) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    const state = { up: o.up ?? true, rest: o.rest ?? true, flying: false, steady: false, seen: o.seen ?? true, loaded: o.loaded ?? true, sea: o.sea ?? true };
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (state.seen ? 'visible' : 'hidden') });
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => (state.loaded ? 'complete' : 'loading') });
    document.body.innerHTML = '<button class="pill"><i class="crew"></i></button><div class="rocket-layer"><div class="rocket"><svg viewBox="0 0 24 40"><g id="heat" opacity="0" data-live="0"><defs><linearGradient id="rocket-heat"></linearGradient></defs><g class="rocket__sheath"><path d="M0 0"/></g><g class="rocket__trail"><path d="M0 0"/></g></g></svg></div><div class="rocket__clip"><div class="rocket__splash"></div></div><span class="rocket__puff"></span></div><p class="host"></p>';
    const layer = document.querySelector<HTMLElement>('.rocket-layer')!, also = vi.fn();
    const stop = primePaints(layer, document.getElementById('heat')!, {
      up: () => state.up, also, flying: () => state.flying, rest: () => state.rest, steady: () => state.steady,
      own: (el) => layer.contains(el) || !!el.closest('.pill'), sea: () => state.sea,
    });
    /** The clock moves on to `ms` after the start. */
    const to = (ms: number) => vi.advanceTimersByTime(ms - performance.now() + t0), t0 = performance.now();
    const show = (seen: boolean) => { state.seen = seen; document.dispatchEvent(new Event('visibilitychange')); };
    /** The copies that are in now (the layer's own three come first). */
    const copies = () => Array.from(layer.children).slice(3) as HTMLElement[];
    return { layer, stop, to, show, state, also, copies, kids: () => layer.children.length };
  };
  /** What is running in the page, as the browser lists it. `by`: it goes by a scroll's place or an element's place in view, not by the clock. */
  const run = (...list: { on: string; ends: number; box?: [number, number]; by?: 'scroll' | 'view' }[]) => {
    (document as unknown as { getAnimations: () => unknown[] }).getAnimations = () => list.map((a) => {
      const target = document.querySelector(a.on)!;
      const [w, top] = a.box ?? [0, 0];
      target.getBoundingClientRect = () => ({ width: w, height: w, top, left: 0, bottom: top + w, right: w }) as DOMRect;
      return { playState: 'running', timeline: a.by ? { axis: 'block', source: document.documentElement, ...(a.by === 'view' ? { subject: target } : {}) } : { currentTime: 0 }, effect: { target, getComputedTiming: () => ({ endTime: a.ends }) } };
    });
  };
  /** A video in the page, playing in view until told otherwise. */
  const film = () => {
    const video = document.createElement('video'), is = { paused: false, ended: false, top: 100 };
    Object.defineProperty(video, 'paused', { get: () => is.paused }); Object.defineProperty(video, 'ended', { get: () => is.ended });
    video.getBoundingClientRect = () => ({ width: 300, height: 200, top: is.top, left: 0, bottom: is.top + 200, right: 300 }) as DOMRect;
    document.body.append(video);
    return is;
  };
  /** When each paint is made on a page that is quiet from the start (ms after it). */
  const AT = { puffs: 3000, deck: 3450, rings: 3900, flat: 4350, sheath: 4800, trail: 5250, fan: 5700, water: 6150, barge: 6600 };

  it('makes one paint in each quiet moment, what a liftoff meets first, none in the page\'s first three seconds, and then holds nothing', () => {
    const { layer, to, also, kids, copies } = stand();
    to(2999);
    expect(kids()).toBe(3);
    to(AT.puffs); // a frost flake and a wisp of vapor: one kind of paint, and the longest still a liftoff met
    expect(copies().map((c) => c.className)).toEqual(['rocket__puff', 'rocket__puff']);
    to(3399);
    expect(kids()).toBe(5);
    to(3400); // out again before the next goes in
    expect(kids()).toBe(3);
    to(AT.deck); // the fan a liftoff lights under the bells, in a clip of its own: its two gradients, faded toward the tower in its own paint
    const deck = copies()[0], bells = deck.firstElementChild as HTMLElement;
    expect(copies().length).toBe(1);
    expect(deck.className).toBe('rocket__clip');
    expect(bells.className).toBe('rocket__splash');
    expect(bells.hasAttribute('data-bells')).toBe(true);
    expect(bells.style.getPropertyValue('--fan-end')).toBe('70px');
    to(AT.rings - 1);
    expect(also).not.toHaveBeenCalled();
    to(AT.rings);
    expect(also).toHaveBeenCalledTimes(1);
    expect(kids()).toBe(3);
    to(AT.flat); // two boxes on layers of their own, at an angle: one flat, one of two colours (a layer the browser keeps as a picture)
    expect(copies().length).toBe(2);
    for (const flat of copies()) {
      expect(flat.style.transform).toContain('rotate');
      expect(flat.style.willChange).toBe('transform');
      expect(+flat.style.opacity).toBeGreaterThanOrEqual(1 / 255); // weaker than one part in 255, a flat layer is not drawn at all
    }
    expect(copies()[0].style.borderLeftWidth).toBe('');
    expect(copies()[1].style.borderLeftWidth).toBe('2px');
    // the plasma, a part at a time: each is a paint of its own kind
    to(AT.sheath);
    expect(copies().length).toBe(1);
    expect(copies()[0].querySelector('.rocket__sheath')).not.toBeNull();
    expect(copies()[0].querySelector('.rocket__trail')).toBeNull();
    to(AT.trail);
    expect(copies().length).toBe(1);
    expect(copies()[0].querySelector('.rocket__trail')).not.toBeNull();
    expect(copies()[0].querySelector('.rocket__sheath')).toBeNull();
    to(AT.fan); // the landing burn's fan (the plain one)
    expect(copies().map((c) => [c.className, c.hasAttribute('data-bells')])).toEqual([['rocket__splash', false]]);
    // the sea's two masks, each round a layer of its own
    to(AT.water);
    expect(copies().map((c) => c.className)).toEqual(['rocket-sea__layer']);
    expect((copies()[0].firstElementChild as HTMLElement).style.willChange).toBe('transform');
    to(AT.barge);
    expect(copies().map((c) => c.className)).toEqual(['rocket-sea__clip']);
    expect(vi.getTimerCount()).toBe(1); // (only the last copy's way out)
    to(AT.barge + 400);
    expect(kids()).toBe(3);
    expect(also).toHaveBeenCalledTimes(1);
    expect(layer.querySelectorAll('.rocket__puff').length).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the copies unseen, and leaves the real ones as they were', () => {
    const { to, copies } = stand();
    const seen: HTMLElement[] = [];
    for (const at of Object.values(AT)) { to(at); seen.push(...copies()); }
    expect(seen.length).toBe(10);
    for (const c of seen) {
      expect(c.style.visibility).toBe('visible');
      // (a clip or a mask is as the real one, at full strength with nothing of its own to show: what is inside it is the unseen one)
      const shown = /rocket__clip|rocket-sea__/.test(c.className) ? c.firstElementChild as HTMLElement : c;
      expect(+shown.style.opacity).toBeLessThanOrEqual(0.004); expect(+shown.style.opacity).toBeGreaterThan(0);
    }
    // the first of each class is still the real one (the page's own lookups find it), and no name is in the page twice
    expect(document.querySelector('.rocket__splash')!.parentElement!.className).toBe('rocket__clip');
    expect(document.querySelectorAll('#rocket-heat').length).toBe(1);
    expect(document.getElementById('heat')!.getAttribute('opacity')).toBe('0');
    // the plasma's copies are shown, with their streaks still
    for (const ship of seen.slice(5, 7)) {
      const heat = ship.querySelector('g')!;
      expect(heat.getAttribute('opacity')).toBe('1');
      expect(heat.getAttribute('data-live')).toBe('0');
      expect(heat.querySelector('defs')).toBeNull();
    }
  });

  it('is put off by a whole quiet stretch by whatever the reader does', () => {
    const { to, kids, also } = stand();
    to(2900);
    window.dispatchEvent(new Event('wheel'));
    to(3699);
    expect(kids()).toBe(3);
    to(3700);
    expect(kids()).toBe(5);
    to(4100); // (the puffs are out; the fan in its clip went in at 4150 otherwise)
    document.body.dispatchEvent(new Event('pointermove', { bubbles: true }));
    to(4899);
    expect(kids()).toBe(3);
    to(4900);
    expect(kids()).toBe(4);
    to(5349);
    expect(also).not.toHaveBeenCalled();
    to(5350);
    expect(also).toHaveBeenCalledTimes(1);
    // a reader who never stops: nothing is made
    for (let at = 5500; at < 20000; at += 500) { to(at); window.dispatchEvent(new Event('scroll')); }
    expect(kids()).toBe(3);
  });

  it('waits for the page to load, for the rocket to stand still, and for the 3D four seconds at most', () => {
    const a = stand({ loaded: false });
    a.to(9000);
    expect(a.kids()).toBe(3);
    a.state.loaded = true; window.dispatchEvent(new Event('load'));
    a.to(11999);
    expect(a.kids()).toBe(3);
    a.to(12000);
    expect(a.kids()).toBe(5);
    a.stop();

    const b = stand({ rest: false });
    b.to(5000);
    expect(b.kids()).toBe(3);
    b.state.rest = true;
    b.to(5400);
    expect(b.kids()).toBe(5);
    b.stop();

    const c = stand({ up: false });
    c.to(6999);
    expect(c.kids()).toBe(3);
    c.to(7000);
    expect(c.kids()).toBe(5);
    c.stop();
  });

  it('waits while the page moves: an animation that ends, one that loops in view, a video playing in view; not for the package\'s own', () => {
    const a = stand();
    run({ on: '.host', ends: 500 });
    a.to(8000);
    expect(a.kids()).toBe(3);
    run({ on: '.host', ends: Infinity }); // one that loops for ever out of view is not waited for: it would never end, and no eye is on it
    a.to(8600);
    expect(a.kids()).toBe(5);
    run({ on: '.host', ends: Infinity, box: [40, 100] }); // in view it is
    a.to(12000);
    expect(a.kids()).toBe(3);
    run({ on: '.host', ends: Infinity, box: [40, 5000] });
    a.to(12300); // (it asks again every 0.8 s)
    expect(a.kids()).toBe(4);
    a.stop();

    // the crew walking out to the pad, and whatever else the package itself animates, hold nothing up
    const b = stand();
    run({ on: '.crew', ends: 2350, box: [10, 700] }, { on: '.rocket', ends: Infinity, box: [20, 100] });
    b.to(3000);
    expect(b.kids()).toBe(5);
    b.stop();

    // a video playing in view: it is waited for as long as it plays (a paint would stop it for a moment)
    const c = stand(), video = film();
    c.to(6000);
    expect(c.kids()).toBe(3);
    video.top = 4000; // scrolled out of view: it plays to no one
    c.to(6300);
    expect(c.kids()).toBe(5);
    video.top = 100;
    c.to(8000);
    expect(c.kids()).toBe(3);
    video.paused = true;
    c.to(8300);
    expect(c.kids()).toBe(4);
    c.stop();
  });

  it('does not count an animation that goes by the scroll: a progress bar pinned in view holds nothing up', () => {
    const a = stand();
    // as a browser lists them: running for as long as the page stands, with an end that is no number of ms
    run({ on: '.host', ends: NaN, box: [40, 0], by: 'scroll' }, { on: '.host', ends: NaN, box: [40, 300], by: 'view' });
    a.to(AT.puffs - 1);
    expect(a.kids()).toBe(3);
    a.to(AT.puffs);
    expect(a.kids()).toBe(5);
    a.to(AT.deck);
    expect(a.copies().map((c) => c.className)).toEqual(['rocket__clip']);
    a.stop();
    // the same two on the clock would hold it
    const b = stand();
    run({ on: '.host', ends: Infinity, box: [40, 0] });
    b.to(20000);
    expect(b.kids()).toBe(3);
    b.stop();
  });

  it('where the host says so (--rocket-prime-wait 1600) it waits 1.6 s for a video that plays on in view, then makes the paints under it, each as ever and twice as far apart', () => {
    document.documentElement.style.setProperty('--rocket-prime-wait', '1600');
    const { to, kids, copies, also } = stand();
    film();
    to(4599); // the first look, at 3 s, finds the page still but for the video; so do the next two
    expect(kids()).toBe(3);
    const seen: string[] = [], at: number[] = [];
    for (let t = 4600; t <= 13000; t += 50) {
      to(t);
      const now = copies().map((c) => c.className || (c.querySelector('svg') ? 'plasma' : 'box')).join('+');
      if (now && now !== seen[seen.length - 1]) { seen.push(now); at.push(t); }
      if (!now && seen[seen.length - 1] !== '') seen.push('');
    }
    // the same nine paints in the same order, one at a time, each out again after 0.4 s (the rings' has no copy: it is drawn on the air's canvas)
    const made = seen.filter(Boolean);
    expect(made).toEqual(['rocket__puff+rocket__puff', 'rocket__clip', 'box+box', 'plasma', 'plasma', 'rocket__splash', 'rocket-sea__layer', 'rocket-sea__clip']);
    expect(at).toEqual([4600, 5500, 7300, 8200, 9100, 10000, 10900, 11800]); // 0.9 s apart; the rings' at 6400
    expect(also).toHaveBeenCalledTimes(1);
    expect(kids()).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('under a video: is still put off by the reader, goes back to its usual pace when the video stops, and waits again for one that starts', () => {
    document.documentElement.style.setProperty('--rocket-prime-wait', '1600');
    const { to, kids, also } = stand(), video = film();
    to(4600);
    expect(kids()).toBe(5);
    to(5400);
    window.dispatchEvent(new Event('wheel')); // (the fan was due at 5500)
    to(6199);
    expect(kids()).toBe(3);
    to(6200);
    expect(kids()).toBe(4);
    video.paused = true; // the video stops: the next paint is still 0.9 s after the last, the ones after it 0.45 s
    to(7099);
    expect(also).not.toHaveBeenCalled();
    to(7100);
    expect(also).toHaveBeenCalledTimes(1);
    to(7550);
    expect(kids()).toBe(5);
    video.paused = false; // it plays again: 1.6 s of waiting from the look that finds it
    to(8000 + 1599);
    expect(kids()).toBe(3);
    to(8000 + 1600);
    expect(kids()).toBe(4);
  });

  it('under a video: the host sets the wait, and anything else that moves on the page still holds it', () => {
    document.documentElement.style.setProperty('--rocket-prime-wait', '4000');
    const a = stand();
    film();
    a.to(6999);
    expect(a.kids()).toBe(3);
    a.to(7000);
    expect(a.kids()).toBe(5);
    a.stop();
    document.documentElement.style.setProperty('--rocket-prime-wait', '1600');
    const b = stand();
    film();
    run({ on: '.host', ends: Infinity, box: [40, 100] }); // a spinner in view beside the video: the page is moving, video or no
    b.to(30000);
    expect(b.kids()).toBe(3);
    run();
    b.to(31799); // the look at 30.2 s is the first to find the page still but for the video: its wait runs from there
    expect(b.kids()).toBe(3);
    b.to(31800);
    expect(b.kids()).toBe(5);
    b.stop();
  });

  it('holds no timer in a hidden tab, and starts a quiet stretch over when the tab is seen', () => {
    const { to, show, kids } = stand({ seen: false });
    expect(vi.getTimerCount()).toBe(0);
    to(10000);
    show(true);
    to(10799);
    expect(kids()).toBe(3);
    to(10800);
    expect(kids()).toBe(5);
    show(false);
    to(11200); // (the copy that is in still goes out)
    expect(vi.getTimerCount()).toBe(0);
    expect(kids()).toBe(3);
  });

  it('holds no timer once the reader asks for less motion, and starts over when motion is allowed again', () => {
    const real = window.matchMedia;
    const calm = { matches: false, on: [] as (() => void)[], addEventListener(_: string, f: () => void) { this.on.push(f); }, removeEventListener(_: string, f: () => void) { this.on = this.on.filter((g) => g !== f); } };
    window.matchMedia = (() => calm) as unknown as typeof window.matchMedia;
    try {
      const { to, kids } = stand();
      const set = (less: boolean) => { calm.matches = less; for (const f of [...calm.on]) f(); };
      to(AT.puffs);
      expect(kids()).toBe(5);
      set(true);
      to(20000); // (the copy that is in still goes out)
      expect(vi.getTimerCount()).toBe(0);
      expect(kids()).toBe(3);
      set(false);
      to(20799);
      expect(kids()).toBe(3);
      to(20800);
      expect(kids()).toBe(4);
      to(30000); // done: it listens no more
      expect(calm.on.length).toBe(0);
    } finally { window.matchMedia = real; }
  });

  it('makes nothing on the way up; in a steady orbit it makes what the way home needs; the rest once the rocket is back on its pad', () => {
    const { to, state, also, copies, kids } = stand();
    to(AT.puffs);
    state.flying = true; // a launch after the first paint
    to(20000);
    expect(kids()).toBe(3);
    expect(also).not.toHaveBeenCalled();
    state.steady = true; // in orbit, slowed, nothing else out: three seconds of that first
    to(20000 + 2999);
    expect(kids()).toBe(3);
    const made: string[] = [];
    for (let at = 23000; at < 26000; at += 50) { to(at); for (const c of copies()) { const k = c.querySelector('.rocket__sheath') ? 'sheath' : c.querySelector('.rocket__trail') ? 'trail' : c.className; if (!made.includes(k)) made.push(k); } }
    expect(made).toEqual(['sheath', 'trail', 'rocket__splash']);
    expect(also).not.toHaveBeenCalled(); // (what a liftoff meets is not made up there: this flight has made its own)
    // a turn, a satellite, a call home: not steady, and it starts the wait over
    state.steady = false; state.flying = false; state.rest = false; // landed, the pad still at work
    to(40000);
    expect(kids()).toBe(3);
    state.rest = true;
    to(40800);
    expect(copies().map((c) => c.className)).toEqual(['rocket__clip']);
    to(41250);
    expect(also).toHaveBeenCalledTimes(1);
    to(43000);
    expect(kids()).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is put off in orbit too by what the reader does, and by an orbit that is not steady for long', () => {
    const { to, state, kids } = stand();
    to(2000);
    state.flying = true;
    state.steady = true;
    to(5000);
    state.steady = false;
    to(6000);
    state.steady = true;
    to(8000);
    window.dispatchEvent(new Event('scroll'));
    expect(kids()).toBe(3);
    to(9599);
    expect(kids()).toBe(3);
    to(9600); // three seconds of a steady orbit from 6.2 s on, and 0.8 s after the scroll
    expect(kids()).toBe(4);
  });

  it('gives up after a minute of a page that is never still on the pad; a flight\'s length is not counted', () => {
    const a = stand({ rest: false });
    a.to(70000);
    expect(vi.getTimerCount()).toBe(0);
    a.state.rest = true;
    a.to(90000);
    expect(a.kids()).toBe(3);

    const b = stand();
    b.state.flying = true;
    b.to(200000);
    b.state.flying = false;
    b.to(200800);
    expect(b.kids()).toBe(5);
    b.stop();

    // a video that plays on: given up on after the minute, as it was
    const c = stand(), video = film();
    c.to(70000);
    expect(vi.getTimerCount()).toBe(0);
    video.paused = true;
    c.to(90000);
    expect(c.kids()).toBe(3);
  });

  it('obeys the host: --rocket-prime 0 is off for good, 2 does not wait for the page, --rocket-busy holds it', () => {
    const root = document.documentElement;
    root.style.setProperty('--rocket-prime', '0');
    const add = vi.spyOn(window, 'addEventListener');
    const a = stand();
    expect(vi.getTimerCount()).toBe(0);
    expect(add).not.toHaveBeenCalled();
    add.mockRestore();
    root.style.setProperty('--rocket-prime', '1');
    a.to(20000);
    expect(a.kids()).toBe(3);
    a.stop();

    const b = stand();
    b.to(AT.puffs);
    root.style.setProperty('--rocket-prime', '0'); // turned off later: it ends at its next look
    b.to(20000);
    expect(b.kids()).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
    b.stop();

    root.style.setProperty('--rocket-prime', '2');
    const c = stand();
    run({ on: '.host', ends: Infinity, box: [40, 100] });
    c.to(AT.puffs);
    expect(c.kids()).toBe(5);
    c.stop();

    root.style.setProperty('--rocket-prime', '1'); root.style.setProperty('--rocket-busy', '1');
    delete (document as { getAnimations?: unknown }).getAnimations;
    const d = stand();
    d.to(9000);
    expect(d.kids()).toBe(3);
    root.style.setProperty('--rocket-busy', '0');
    d.to(9500);
    expect(d.kids()).toBe(5);
    d.stop();
  });

  it('leaves the sea\'s paints out where no booster lands on a barge', () => {
    const { to, copies, kids } = stand({ sea: false });
    const made: string[] = [];
    for (let at = 3000; at < 9000; at += 50) { to(at); for (const c of copies()) if (!made.includes(c.className)) made.push(c.className); }
    expect(made.some((k) => k.startsWith('rocket-sea'))).toBe(false);
    expect(kids()).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is gone at once when stopped, whenever that is', () => {
    const { to, stop, kids } = stand();
    to(3100);
    expect(kids()).toBe(5);
    stop();
    expect(kids()).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
    to(20000);
    expect(kids()).toBe(3);
  });
});

/** The rule for "the page is moving", on its own: what the browser lists, what is the package's own, what is in view. */
describe('pageMoves', () => {
  const el = (name: string) => { const e = document.createElement('div'); e.id = name; return e; };
  const host = el('host'), far = el('far'), crew = el('crew');
  const out = new Set<Element>([far]), own = (e: Element) => e === crew, seen = (e: Element) => !out.has(e);
  const CLOCK = { currentTime: 1234 }, SCROLL = { axis: 'block', source: host, currentTime: { value: 12, unit: 'percent' } }, VIEW = { ...SCROLL, subject: host };
  const anim = (target: Element, endTime: unknown, timeline: unknown = CLOCK, playState = 'running') => ({ playState, timeline, effect: { target, getComputedTiming: () => ({ endTime }) } });
  const video = (o: { paused?: boolean; ended?: boolean; away?: boolean } = {}) => {
    const v = document.createElement('video');
    Object.defineProperty(v, 'paused', { get: () => o.paused ?? false }); Object.defineProperty(v, 'ended', { get: () => o.ended ?? false });
    if (o.away) out.add(v);
    return v;
  };
  const moves = (anims: Parameters<typeof pageMoves>[0], videos: HTMLVideoElement[] = []) => pageMoves(anims, videos, own, seen);

  it('a still page: nothing listed, or only what is not running', () => {
    expect(moves([])).toBeNull();
    expect(moves([anim(host, 500, CLOCK, 'paused'), anim(host, 500, CLOCK, 'finished'), anim(host, Infinity, CLOCK, 'idle')])).toBeNull();
  });

  it('on the clock: one that ends counts anywhere, one that never ends only in view, the package\'s own never', () => {
    expect(moves([anim(far, 500)])).toBe('page');
    expect(moves([anim(far, Infinity)])).toBeNull();
    expect(moves([anim(host, Infinity)])).toBe('page');
    expect(moves([anim(crew, 2350), anim(crew, Infinity)])).toBeNull();
    // (a list with no timeline told, as an older browser gives it, is taken as the clock's)
    expect(moves([{ playState: 'running', effect: { target: host, getComputedTiming: () => ({ endTime: 500 }) } }])).toBe('page');
  });

  it('by the scroll or by an element\'s place in view: never, in view or not, whatever its end is given as', () => {
    for (const tl of [SCROLL, VIEW]) for (const end of [NaN, Infinity, 100, { value: 100, unit: 'percent' }]) {
      expect(moves([anim(host, end, tl)])).toBeNull();
      expect(moves([anim(far, end, tl)])).toBeNull();
    }
    // beside one on the clock, that one still counts
    expect(moves([anim(host, NaN, SCROLL), anim(host, 300)])).toBe('page');
  });

  it('a video: playing in view it is told apart from the rest; paused, ended or out of view it is nothing; an animation beside it wins', () => {
    expect(moves([], [video()])).toBe('video');
    expect(moves([], [video({ paused: true }), video({ ended: true }), video({ away: true })])).toBeNull();
    expect(moves([anim(host, NaN, SCROLL)], [video()])).toBe('video');
    expect(moves([anim(host, 500)], [video()])).toBe('page');
    expect(moves([anim(far, Infinity)], [video({ away: true }), video()])).toBe('video');
  });
});
