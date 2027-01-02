import { Window } from 'happy-dom';
import { StrictMode, act, createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const PROPS = { label: 'Menu', open: false, onClick: () => {}, pathname: '/' };
const count = { made: 0, disposed: 0, mounted: 0, unmounted: 0 };
/** The props the flight was last rendered with. */
let flown: Record<string, unknown> = {};

afterEach(() => {
  vi.doUnmock('../src/stage/padStage');
  vi.doUnmock('../src/Rocket');
  vi.doUnmock('../src/ScrollTarget');
  vi.resetModules();
  vi.unstubAllGlobals();
  Object.assign(count, { made: 0, disposed: 0, mounted: 0, unmounted: 0 });
});

/** A page, and in place of the pad, the flight and the planet, parts that only count: what is under test is what the component makes and undoes. */
const page = async (flight?: () => never) => {
  const win = new Window();
  vi.stubGlobal('window', win);
  for (const k of ['document', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame', 'Node', 'HTMLElement', 'HTMLIFrameElement'] as const) {
    const v = (win as unknown as Record<string, unknown>)[k];
    vi.stubGlobal(k, typeof v === 'function' && /^[a-z]/.test(k) ? v.bind(win) : v);
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.doMock('../src/stage/padStage', () => ({
    createPadStage: () => {
      count.made++;
      const host = { n: count.made };
      return { host, deliver: () => true, dispose: () => { count.disposed++; } };
    },
  }));
  vi.doMock('../src/ScrollTarget', () => ({ ScrollTarget: () => null }));
  const { useEffect } = await import('react');
  vi.doMock('../src/Rocket', flight ?? (() => ({
    Rocket: (props: Record<string, unknown>) => {
      flown = props;
      useEffect(() => { count.mounted++; return () => { count.unmounted++; }; }, []);
      return createElement('div', { className: 'rocket-layer' });
    },
  })));
  const { RocketButton } = await import('../src/RocketButton');
  const container = win.document.body.appendChild(win.document.createElement('div')) as unknown as HTMLElement;
  return { win, container, RocketButton };
};

describe('`<RocketButton>` (the `./button` entry)', () => {
  it('renders on a server: the button\'s markup, with and without the booster, and no stage or flight', async () => {
    expect(typeof window).toBe('undefined');
    const { RocketButton } = await import('../src/RocketButton');
    const html = renderToString(createElement(RocketButton, PROPS));
    expect(html).toContain('class="rocket-pill" data-pill="off" data-booster="" aria-expanded="false"');
    expect(html).toContain('<span class="rocket-pill__label">Menu</span>');
    expect(html).toContain('data-pad="booster"');
    expect(html).not.toContain('rocket-layer');
    const bare = renderToString(createElement(RocketButton, { ...PROPS, booster: false, open: true }));
    expect(bare).toContain('class="rocket-pill__tower"');
    expect(bare).not.toContain('data-pad="booster"');
    expect(bare).toContain('<span class="rocket-pill__label">Close</span>');
  });

  it('server rendered and then taken up under Strict Mode, it has one stage and one flight, the flight has that stage, and unmounting leaves neither', async () => {
    const { container, RocketButton } = await page();
    const { hydrateRoot } = await import('react-dom/client');
    const onEvent = () => {}, ref = { current: null }, mismatched: unknown[] = [];
    const tree = createElement(StrictMode, null, createElement(RocketButton, { ...PROPS, grid: '.page', grounded: true, onEvent, ref }));
    container.innerHTML = renderToString(tree);
    const served = container.querySelector('.rocket-pill');
    expect(count.made).toBe(0);
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => { root = hydrateRoot(container, tree, { onRecoverableError: (e) => mismatched.push(e) }); });
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(mismatched).toEqual([]);
    expect(container.querySelector('.rocket-pill')).toBe(served); // (the server's button is taken up, not drawn again)
    expect(count.made).toBe(2); // (the double mount did happen)
    expect(count.made - count.disposed).toBe(1);
    expect(count.mounted - count.unmounted).toBe(1);
    expect(container.querySelectorAll('.rocket-layer')).toHaveLength(1);
    expect(flown).toMatchObject({ pathname: '/', grounded: true, onEvent, ref, pad: { n: 2 }, anchors: { grid: '.page', label: 'Menu', icon: '.rocket-pill__stack' } });
    await act(async () => { root.unmount(); });
    expect(count.made - count.disposed).toBe(0);
    expect(count.mounted - count.unmounted).toBe(0);
  });

  it('a flight that cannot load gives the page its scrollbar back', async () => {
    const { win, container, RocketButton } = await page(() => { throw new Error('no such chunk'); });
    const { createRoot } = await import('react-dom/client');
    const root = createRoot(container);
    await act(async () => { root.render(createElement(RocketButton, PROPS)); });
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(win.document.documentElement.hasAttribute('data-rocket-failed')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  it('takes its failure mark off when the flight is asked for again and loads, and leaves one the host set', async () => {
    let fails = true, asks = 0;
    const { win, container, RocketButton } = await page(() => {
      asks++;
      if (fails) throw new Error('no such chunk');
      return { Rocket: () => createElement('div', { className: 'rocket-layer' }) } as never;
    });
    const html = win.document.documentElement, marked = () => html.getAttribute('data-rocket-failed');
    const { createRoot } = await import('react-dom/client');
    const mount = async () => {
      const root = createRoot(container);
      await act(async () => { root.render(createElement(RocketButton, PROPS)); });
      await act(async () => { await vi.dynamicImportSettled(); });
      return async () => { await act(async () => { root.unmount(); }); };
    };
    let leave = await mount();
    expect(marked()).toBe('');
    await leave();
    leave = await mount(); // (asked again, and it fails again)
    expect([marked(), asks]).toEqual(['', 2]);
    await leave();
    fails = false;
    leave = await mount();
    expect([marked(), container.querySelectorAll('.rocket-layer').length, asks]).toEqual([null, 1, 3]);
    await leave();
    html.setAttribute('data-rocket-failed', 'by the host');
    leave = await mount();
    expect(marked()).toBe('by the host');
    await leave();
  });
});
