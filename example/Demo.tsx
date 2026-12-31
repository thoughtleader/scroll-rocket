import { type ComponentType, type ComponentProps, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CatchTower, ICON_BOX, PadBack, PadBooster, PadFront, PadUnder, RocketBody, RocketHalo } from '@thoughtleader/scroll-rocket/art';
import type { Rocket, RocketEvent, RocketHandle } from '@thoughtleader/scroll-rocket/flight';
import { type PadStage, createPadStage } from '@thoughtleader/scroll-rocket/pad';
import { ScrollTarget } from '@thoughtleader/scroll-rocket/target';

// The selectors the package finds the page by. Keep them module constants: `anchors` is read once.
const PILL = { pill: '.rocket-pill' };
const STAGE = { glyph: '.rocket-pill__glyph', ship: '.rocket-pill__ship' };
const BARE = {
  ...PILL,
  glyph: STAGE.glyph,
  count: '.rocket-pill__count > span',
  tower: '.rocket-pill__tower',
  icon: '.rocket-pill__icon',
  grid: '.page',
  label: 'Menu',
};
// With a booster the tower is the pad's own, and the whole stack is what shivers and flinches.
const ON_BOOSTER = { ...BARE, tower: '.rocket-pill__glyph > .pad', icon: '.rocket-pill__stack' };

/** `?bare` shows the rocket on the button alone, without the booster and the truck. */
const BOOSTER = !new URLSearchParams(location.search).has('bare');
const REDUCED = '(prefers-reduced-motion: reduce)';
/** `?long` repeats the article ten times, to check what a long page costs. */
const SECTIONS = new URLSearchParams(location.search).has('long') ? 120 : 12;

export function Demo() {
  const [open, setOpen] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [pill, setPill] = useState<'off' | 'grow' | 'on'>('off');
  const [Flight, setFlight] = useState<ComponentType<ComponentProps<typeof Rocket>> | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const icon = useRef<SVGSVGElement>(null);
  const stage = useRef<PadStage | null>(null);
  // What the rocket tells of (`onEvent`, experimental): each flight of this visit as one line, shown in the Menu. And its ref, for the buttons at the top.
  const flight = useRef<RocketHandle>(null);
  const [flights, setFlights] = useState<string[][]>([]);
  const onEvent = (e: RocketEvent) => {
    if (e.flight < 1 || e.name === 'countdown') return; // (a countdown belongs to the flight it starts, which has no number yet)
    setFlights((was) => was.toSpliced(e.flight - 1, 1, [...(was[e.flight - 1] ?? []), e.name.replaceAll('-', ' ') + (e.detail ? ` (${e.detail})` : '')]));
  };

  // 1. The pad, before the first paint. The flight is handed its `host`.
  useLayoutEffect(() => {
    if (!BOOSTER || !button.current) return;
    const made = createPadStage(button.current, STAGE);
    stage.current = made;
    return () => {
      made.dispose();
      stage.current = null;
    };
  }, []);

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
    import('@thoughtleader/scroll-rocket/flight')
      .then((m) => {
        if (!dead) setFlight(() => m.Rocket);
      })
      .catch(() => document.documentElement.setAttribute('data-rocket-failed', ''));
    return () => {
      dead = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest('.panel, .rocket-pill')) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);

  const rocket = (
    <svg ref={icon} className="rocket-pill__icon" viewBox={ICON_BOX} width="20" height="20">
      <RocketHalo />
      <RocketBody />
    </svg>
  );

  return (
    <>
      <main className="page">
        <h1 data-rocket-mark="Top">scroll-rocket</h1>
        <p>Scroll down and the rocket on the button takes off. Stop, then move the pointer toward the button, and it comes in to land.</p>
        <p>
          Or ask it: <button type="button" onClick={() => flight.current?.launch()}>Launch</button>{' '}
          <button type="button" onClick={() => flight.current?.home()}>Bring it home</button>{' '}
          {(['satellites', 'rocks', 'barge'] as const).map((cue) => <button key={cue} type="button" data-cue={cue} onClick={() => flight.current?.cue(cue)}>{cue === 'barge' ? 'Next booster to the barge' : cue === 'rocks' ? 'Rocks' : 'Satellites'}</button>)}
        </p>
        {Array.from({ length: SECTIONS }, (_, i) => (
          <section key={i}>
            <h2>Section {i + 1}</h2>
            <p>This is placeholder text. It is here to make the page long enough to scroll, so that there is somewhere for the rocket to go.</p>
            <p>Drag the planet at the right edge to scroll the page: it stands in for the scrollbar where the rocket flies.</p>
          </section>
        ))}
      </main>

      <button
        ref={button}
        type="button"
        className="rocket-pill"
        data-pill={pill}
        data-open={open ? '' : undefined}
        data-booster={BOOSTER ? '' : undefined}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="rocket-pill__glyph" aria-hidden="true">
          {BOOSTER ? (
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
          <span className="rocket-pill__label">{open ? 'Close' : 'Menu'}</span>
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

      {open && (
        <div className="panel" role="dialog" aria-label="Menu">
          <p>A panel of your own goes here. While it is open the rocket stays home.</p>
          {flights.length === 0 ? <p>No flights yet this visit.</p> : <ol style={{ paddingInlineStart: '1.25rem' }}>{flights.map((f, i) => <li key={i}>{f.join(', ')}</li>)}</ol>}
          <button type="button" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      )}

      <ScrollTarget pathname="/" anchors={PILL} />
      {Flight && (
        <Flight
          open={open}
          pill={pill === 'on'}
          arrived={arrived}
          pathname="/"
          anchors={BOOSTER ? ON_BOOSTER : BARE}
          pad={stage.current?.host}
          ref={flight}
          onEvent={onEvent}
        />
      )}
    </>
  );
}
