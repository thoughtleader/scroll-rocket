/// <reference path="./env.d.ts" />
'use client';

/**
 * The button and all that goes with it, in one component (experimental: its name and props may still change): the button's markup, the pad stage, the
 * arrival, the growth, the flight (loaded with `import()`, so neither it nor three is in a page's first code) and the planet. What the button opens is
 * the host's: it keeps `open`, and `onClick` is its own.
 *
 * `booster`, `grid` and the first `label` are read once per mount, as `<Rocket>` reads its `pad` and `anchors`.
 */
import { type ComponentProps, type ComponentType, type MouseEventHandler, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Rocket } from './Rocket';
import { CatchTower, ICON_BOX, PadBack, PadBooster, PadFront, PadUnder, RocketBody, RocketHalo } from './RocketArt';
import { ScrollTarget } from './ScrollTarget';
import { type PadStage, createPadStage } from './stage/padStage';

// The selectors the parts find the button by.
const PILL = { pill: '.rocket-pill' };
const STAGE = { glyph: '.rocket-pill__glyph', ship: '.rocket-pill__ship' };
const BARE = { ...PILL, glyph: STAGE.glyph, count: '.rocket-pill__count > span', tower: '.rocket-pill__tower', icon: '.rocket-pill__icon' };
// With a booster the tower is the pad's own, and the whole stack is what shivers and flinches.
const ON_BOOSTER = { ...BARE, tower: '.rocket-pill__glyph > .pad', icon: '.rocket-pill__stack' };
const REDUCED = '(prefers-reduced-motion: reduce)';

type Flown = ComponentProps<typeof Rocket>;

// The mark a failed load leaves on <html>. One put there here is taken off again when the flight is asked for again and when it has loaded; one the host set is left.
const FAILED = 'data-rocket-failed';
let marked = false;
const unmark = () => {
  if (marked) document.documentElement.removeAttribute(FAILED);
  marked = false;
};

export function RocketButton({ label, open, onClick, pathname, grid = ':not(*)', booster = true, grounded, onEvent, ref, resnapEvent }: {
  /** The word on the button. While `open` it reads "Close". */
  label: string;
  /** What your button opens is open: the rocket goes home and stays. */
  open: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
  /** The current route: a change re-targets the flight and does not land it. */
  pathname: string;
  /** Your page's grid (a selector): the width of its last column is the gutter the rocket may fly in. Left out, it has none. */
  grid?: string;
  /** The booster, the truck and the tower's arms; `false` is the rocket on its own beside the catch tower. */
  booster?: boolean;
  grounded?: Flown['grounded'];
  onEvent?: Flown['onEvent'];
  /** `launch()`, `home()` and `cue(name)`; null until the flight has loaded. */
  ref?: Flown['ref'];
  /** A window event you send when the tuned custom properties have changed, to have the planet read them again. */
  resnapEvent?: string;
}) {
  const [{ boosted, anchors }] = useState(() => ({ boosted: booster, anchors: { ...(booster ? ON_BOOSTER : BARE), grid, label } }));
  const [arrived, setArrived] = useState(false);
  const [pill, setPill] = useState<'off' | 'grow' | 'on'>('off');
  const [Flight, setFlight] = useState<ComponentType<Flown> | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const icon = useRef<SVGSVGElement>(null);
  const stage = useRef<PadStage | null>(null);

  // 1. The pad, before the first paint. The flight is handed its `host`.
  useLayoutEffect(() => {
    if (!boosted || !button.current) return;
    const made = createPadStage(button.current, STAGE);
    stage.current = made;
    return () => {
      made.dispose();
      stage.current = null;
    };
  }, [boosted]);

  // 2. The arrival: the truck drives the stack in. Where nothing is driven in (no booster, a narrow or touch screen,
  //    reduced motion) the icon fades in.
  useLayoutEffect(() => {
    let fade: Animation | undefined;
    const done = () => setArrived(true);
    const frame = requestAnimationFrame(() => {
      if (stage.current?.deliver({ delay: 150, ms: 1100 })) return done();
      fade = icon.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'backwards' });
      if (fade) fade.onfinish = done;
      else done();
    });
    return () => {
      cancelAnimationFrame(frame);
      fade?.cancel();
    };
  }, []);

  // 3. The pill grows out from behind the rocket, and counts as there when the growth has ended.
  useEffect(() => {
    if (arrived && pill === 'off') setPill('grow');
  }, [arrived, pill]);
  useEffect(() => {
    if (pill !== 'grow') return;
    const timer = setTimeout(() => setPill('on'), matchMedia(REDUCED).matches ? 260 : 940);
    return () => clearTimeout(timer);
  }, [pill]);

  // 4. The flight, loaded after the page. If it cannot load, the native scrollbar comes back.
  useEffect(() => {
    let dead = false;
    unmark();
    import('./Rocket')
      .then((m) => {
        unmark();
        if (!dead) setFlight(() => m.Rocket);
      })
      .catch(() => {
        if (dead || document.documentElement.hasAttribute(FAILED)) return;
        marked = true;
        document.documentElement.setAttribute(FAILED, '');
      });
    return () => {
      dead = true;
    };
  }, []);

  const rocket = (
    <svg ref={icon} className="rocket-pill__icon" viewBox={ICON_BOX} width="20" height="20">
      <RocketHalo />
      <RocketBody />
    </svg>
  );

  return (
    <>
      <button
        ref={button}
        type="button"
        className="rocket-pill"
        data-pill={pill}
        data-open={open ? '' : undefined}
        data-booster={boosted ? '' : undefined}
        aria-expanded={open}
        onClick={onClick}
      >
        <span className="rocket-pill__glyph" aria-hidden="true">
          {boosted ? (
            <>
              <PadBack />
              <span className="rocket-pill__stack">
                <PadUnder />
                <span className="rocket-pill__ship">{rocket}</span>
                <PadBooster />
              </span>
              <PadFront />
            </>
          ) : (
            <>
              <svg className="rocket-pill__tower" viewBox="0 -2 25 22" width="25" height="22">
                <CatchTower />
              </svg>
              {rocket}
            </>
          )}
          <svg className="rocket-pill__x" viewBox="0 0 20 20" width="20" height="20">
            <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </span>
        <span className="rocket-pill__words">
          <span className="rocket-pill__label">{open ? 'Close' : label}</span>
          <span className="rocket-pill__close" aria-hidden="true">
            ×
          </span>
          <span className="rocket-pill__count" aria-hidden="true">
            <span>3</span>
            <span>2</span>
            <span>1</span>
          </span>
        </span>
      </button>

      <ScrollTarget pathname={pathname} anchors={PILL} resnapEvent={resnapEvent} />
      {Flight && (
        <Flight
          open={open}
          pill={pill === 'on'}
          arrived={arrived}
          pathname={pathname}
          anchors={anchors}
          pad={stage.current?.host}
          ref={ref}
          onEvent={onEvent}
          grounded={grounded}
        />
      )}
    </>
  );
}
