// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { primePaints } from '../src/flight/prime';

/** A flight's first paints are made in the page's quiet moments, by throwaway copies that no eye sees and that are gone a moment later. */
describe('primePaints', () => {
  afterEach(() => { vi.useRealTimers(); delete (document as { getAnimations?: unknown }).getAnimations; });
  const stand = (o: { up?: boolean; rest?: boolean; seen?: boolean; loaded?: boolean } = {}) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    const state = { up: o.up ?? true, rest: o.rest ?? true, flying: false, seen: o.seen ?? true, loaded: o.loaded ?? true };
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (state.seen ? 'visible' : 'hidden') });
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => (state.loaded ? 'complete' : 'loading') });
    document.body.innerHTML = '<div class="rocket-layer"><div class="rocket"><svg viewBox="0 0 24 40"><g id="heat" opacity="0" data-live="0"><defs><linearGradient id="rocket-heat"></linearGradient></defs><g class="rocket__sheath"><path d="M0 0"/></g></g></svg></div><div class="rocket__clip"><div class="rocket__splash"></div></div><span class="rocket__puff"></span></div>';
    const layer = document.querySelector<HTMLElement>('.rocket-layer')!, also = vi.fn();
    const stop = primePaints(layer, document.getElementById('heat')!, () => state.up, also, () => state.flying, () => state.rest);
    /** The clock moves on to `ms` after the start. */
    const to = (ms: number) => vi.advanceTimersByTime(ms - performance.now() + t0), t0 = performance.now();
    const show = (seen: boolean) => { state.seen = seen; document.dispatchEvent(new Event('visibilitychange')); };
    return { layer, stop, to, show, state, also, kids: () => layer.children.length };
  };

  it('makes one paint in each quiet stretch, in the order a flight meets them, none in the page\'s first three seconds, and then holds nothing', () => {
    const { layer, to, also, kids } = stand();
    to(2999);
    expect(kids()).toBe(3);
    to(3000);
    expect(kids()).toBe(5);
    // the fan a liftoff lights under the bells, in a clip of its own: its two gradients, and the clip's rounded shape and mask
    const deck = layer.lastElementChild as HTMLElement, bells = deck.firstElementChild as HTMLElement;
    expect(deck.className).toBe('rocket__clip');
    expect(deck.style.getPropertyValue('--fan-stop')).toBe('8px');
    expect(bells.className).toBe('rocket__splash');
    expect(bells.hasAttribute('data-bells')).toBe(true);
    const flat = layer.children[3] as HTMLElement; // the flat box on a layer of its own, at an angle, goes in with the fan
    expect(flat.style.transform).toContain('rotate');
    expect(flat.style.willChange).toBe('transform');
    expect(+flat.style.opacity).toBeGreaterThanOrEqual(1 / 255); // weaker than one part in 255, a flat layer is not drawn at all
    to(3399);
    expect(kids()).toBe(5);
    to(3400); // out again before the next goes in
    expect(kids()).toBe(3);
    to(3799);
    expect(also).not.toHaveBeenCalled();
    to(3800);
    expect(also).toHaveBeenCalledTimes(1);
    expect(kids()).toBe(3);
    to(4600);
    expect(kids()).toBe(5);
    expect(layer.querySelectorAll('.rocket__puff').length).toBe(3); // the page's own and the two copies
    to(5400); // the landing burn's fan (the plain one) goes in with the plasma: a flight meets both on its way home
    expect(kids()).toBe(5);
    expect(layer.children[3].className).toBe('rocket__splash');
    expect(layer.children[3].hasAttribute('data-bells')).toBe(false);
    expect(layer.lastElementChild!.querySelector('svg')).not.toBeNull();
    to(6200);
    expect(kids()).toBe(3);
    expect(also).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the copies unseen, and leaves the real ones as they were', () => {
    const { layer, to } = stand();
    const seen: HTMLElement[] = [];
    for (const at of [3000, 4600, 5400]) { to(at); seen.push(...(Array.from(layer.children).slice(3) as HTMLElement[])); }
    expect(seen.length).toBe(6);
    for (const c of seen) {
      expect(c.style.visibility).toBe('visible');
      // (the clip is as the real one, at full strength with nothing of its own to show: the fan inside it is the unseen one)
      const shown = c.className === 'rocket__clip' ? c.firstElementChild as HTMLElement : c;
      expect(shown.style.visibility).toBe('visible');
      expect(+shown.style.opacity).toBeLessThanOrEqual(0.004); expect(+shown.style.opacity).toBeGreaterThan(0);
    }
    // the first of each class is still the real one (the page's own lookups find it), and no name is in the page twice
    expect(document.querySelector('.rocket__splash')!.parentElement!.className).toBe('rocket__clip');
    expect(document.querySelectorAll('#rocket-heat').length).toBe(1);
    expect(document.getElementById('heat')!.getAttribute('opacity')).toBe('0');
    // the plasma's copy is shown, with its streaks still
    const heat = seen[5].querySelector('g')!;
    expect(heat.getAttribute('opacity')).toBe('1');
    expect(heat.getAttribute('data-live')).toBe('0');
  });

  it('is put off by a whole quiet stretch by whatever the reader does', () => {
    const { to, kids, also } = stand();
    to(2900);
    window.dispatchEvent(new Event('wheel'));
    to(3699);
    expect(kids()).toBe(3);
    to(3700);
    expect(kids()).toBe(5);
    to(4000);
    document.body.dispatchEvent(new Event('pointermove', { bubbles: true }));
    to(4799);
    expect(also).not.toHaveBeenCalled();
    to(4800);
    expect(also).toHaveBeenCalledTimes(1);
    // a reader who never stops: nothing is made
    for (let at = 5000; at < 20000; at += 500) { to(at); window.dispatchEvent(new Event('scroll')); }
    expect(kids()).toBe(3);
  });

  it('waits for the page to load, for the rocket to stand still and for an animation that ends, and for the 3D four seconds at most', () => {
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
    let ends = 500;
    const anim = { playState: 'running', effect: { getComputedTiming: () => ({ endTime: ends }) } };
    (document as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [anim];
    b.to(8000);
    expect(b.kids()).toBe(3);
    ends = Infinity; // one that loops for ever is not waited for
    b.to(8600);
    expect(b.kids()).toBe(5);
    b.stop();

    const c = stand({ up: false });
    c.to(6999);
    expect(c.kids()).toBe(3);
    c.to(7000);
    expect(c.kids()).toBe(5);
    c.stop();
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

  it('ends for good when a flight begins, and after a minute of a page that is never still', () => {
    const a = stand();
    a.to(3000);
    a.state.flying = true;
    a.to(3800);
    expect(a.also).not.toHaveBeenCalled();
    expect(a.kids()).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
    a.state.flying = false;
    a.to(30000);
    expect(a.also).not.toHaveBeenCalled();

    const b = stand({ rest: false });
    b.to(70000);
    expect(vi.getTimerCount()).toBe(0);
    b.state.rest = true;
    b.to(90000);
    expect(b.kids()).toBe(3);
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
