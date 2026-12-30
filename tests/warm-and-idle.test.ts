import { afterEach, describe, expect, it, vi } from 'vitest';
import { inSlices, type WarmStep } from '../src/planet3d';
import { quietTicker } from '../src/flight/atmos';
import { sameBoxes } from '../src/starfield3d';

describe('inSlices', () => {
  const run = (steps: WarmStep[], go: () => boolean = () => true, budget = 5) => {
    const queue: (() => void)[] = [];
    let slices = 0;
    let time = 0;
    inSlices(steps.map((s) => () => { time += 2; return s(); }), (f) => queue.push(f), go, () => slices++, budget, () => time);
    const next = () => queue.shift()?.();
    return { next, drain: () => { while (queue.length) next(); }, slices: () => slices, queued: () => queue.length };
  };

  it('starts nothing at once, then runs the steps in order, a few to a slice', () => {
    const done: number[] = [];
    const r = run([1, 2, 3, 4, 5].map((n) => () => { done.push(n); }));
    expect(done).toEqual([]);
    r.next();
    expect(done).toEqual([1, 2, 3]); // two ms a step, a five ms budget
    r.drain();
    expect(done).toEqual([1, 2, 3, 4, 5]);
    expect(r.slices()).toBe(2);
  });

  it('asks a step that is not ready again in a later slice, and nothing after it runs before', () => {
    let asked = 0;
    const done: string[] = [];
    const r = run([() => ++asked >= 3, () => { done.push('after'); }]);
    r.next();
    r.next();
    expect(done).toEqual([]);
    r.drain();
    expect(asked).toBe(3);
    expect(done).toEqual(['after']);
  });

  it('stops for good once told to (a lost context, a disposed planet)', () => {
    let on = true;
    let ran = 0;
    const r = run(Array.from({ length: 9 }, () => () => { ran++; }), () => on);
    r.next();
    on = false;
    r.drain();
    expect(ran).toBe(3);
    expect(r.queued()).toBe(0);
  });
});

describe('quietTicker', () => {
  afterEach(() => vi.useRealTimers());
  const set = (hidden = false, reduced = false) => {
    vi.useFakeTimers();
    const doc = Object.assign(new EventTarget(), { hidden });
    const calm = Object.assign(new EventTarget(), { matches: reduced });
    const tick = vi.fn();
    const motion = vi.fn();
    const stop = quietTicker(tick, 90, doc, calm, motion);
    const hide = (v: boolean) => { doc.hidden = v; doc.dispatchEvent(new Event('visibilitychange')); };
    const reduce = (v: boolean) => { calm.matches = v; calm.dispatchEvent(new Event('change')); };
    return { tick, motion, stop, hide, reduce };
  };

  it('has no timer while the tab is hidden, and ticks again at the same pace once it is back', () => {
    const t = set();
    vi.advanceTimersByTime(900);
    expect(t.tick).toHaveBeenCalledTimes(10);
    t.hide(true);
    expect(vi.getTimerCount()).toBe(0);
    t.hide(false);
    t.hide(false); // one timer, however often the page says so
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(900);
    expect(t.tick).toHaveBeenCalledTimes(20);
  });

  it('has no timer under reduced motion, from the start or after a switch', () => {
    const t = set(false, true);
    expect(vi.getTimerCount()).toBe(0);
    t.reduce(false);
    expect(vi.getTimerCount()).toBe(1);
    t.reduce(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(t.motion.mock.calls).toEqual([[false], [true]]);
    t.hide(true);
    t.hide(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends for good', () => {
    const t = set();
    t.stop();
    t.hide(false);
    t.reduce(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(t.motion).not.toHaveBeenCalled();
  });
});

describe('sameBoxes', () => {
  const box = { x0: 10, y0: 200.3333, x1: 90, y1: 220, pad: 8 };
  it('takes the rounding of a scrolled page as the same box, and a real move, size or count as a change', () => {
    expect(sameBoxes([box], [{ ...box, y0: box.y0 + 1e-9 }])).toBe(true);
    expect(sameBoxes([box], [{ ...box, y0: box.y0 + 1 }])).toBe(false);
    expect(sameBoxes([box], [{ ...box, x1: 120 }])).toBe(false);
    expect(sameBoxes([box], [{ ...box, pad: 10 }])).toBe(false);
    expect(sameBoxes([box], [box, box])).toBe(false);
  });
});
