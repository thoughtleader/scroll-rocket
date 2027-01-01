import { type ComponentType, type ComponentProps, Fragment, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CatchTower, ICON_BOX, PadBack, PadBooster, PadFront, PadUnder, RocketBody, RocketHalo } from '@thoughtleader/scroll-rocket/art';
import type { Rocket, RocketEvent, RocketHandle } from '@thoughtleader/scroll-rocket/flight';
import { type PadStage, createPadStage } from '@thoughtleader/scroll-rocket/pad';
import { ScrollTarget } from '@thoughtleader/scroll-rocket/target';
import hostLoop from './host-loop.webm';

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
/** `?worlds` gives each page a planet of its own (`--target-worlds: 1`); `?world=3` holds one world, by its number, on every page (`--target-world`). */
const ASKED = new URLSearchParams(location.search);
if (ASKED.has('worlds')) document.documentElement.style.setProperty('--target-worlds', '1');
if (ASKED.get('world')) document.documentElement.style.setProperty('--target-world', ASKED.get('world') as string);
/** `?short` leaves the sections out, so the page fits the window, and lets the rocket fly on it all the same (`--rocket-short-page: 1`). */
const SHORT = ASKED.has('short');
if (SHORT) document.documentElement.style.setProperty('--rocket-short-page', '1');
/**
 * `?host` makes the page a busier host's: a reading bar across the top that the scroll drives, section headings that come up as they enter the window,
 * and a short film on a loop under the heading. None of them is ever still, so it is the page to check the rocket's first paints on: the bar and the
 * headings do not hold them up, the film does for as long as it plays. `?host=bar` leaves the film out.
 */
const HOST = ASKED.has('host'), FILM = HOST && ASKED.get('host') !== 'bar';
/**
 * `?tune` opens a dock at the left edge: a slider for every tune value, the handle's commands as buttons, and what the rocket tells (TunePanel). It is
 * loaded only then. The planet reads its values with its layout, so with the dock it is given an event to read them again at (`resnapEvent`).
 */
const TunePanel = ASKED.has('tune') ? lazy(() => import('./TunePanel').then((m) => ({ default: m.TunePanel }))) : null;
const RESNAP = 'rocket:tune';
/**
 * `?remote` adds buttons in plain HTML, with no handler and no ref: the `./remote` entry's one listener serves them once the flight is up. They are a block
 * of their own under the words, so the page without the switch is as it is.
 */
const REMOTE = ASKED.has('remote');
/**
 * `?cues` marks three headings of each page `data-rocket-cue` (experimental), by their place: the flight is asked for the act as the reader reaches one,
 * and keeps the ask until it can be met. Nothing but the attribute is added, so the page looks as it did.
 */
const CUES: Record<number, string> = ASKED.has('cues') ? { 2: 'salute', 4: 'look', 6: 'turn' } : {};
/**
 * The demo's five pages: path, link, heading, and what a section of it is called. With `?worlds` each has one of the five planets (the front page the first;
 * the others' paths were picked so that no two share one). The route is the fragment (`#/notes`), so the built demo needs no server rules.
 */
const PAGES = [
  ['/', 'Front page', 'scroll-rocket', 'Section'],
  ['/log', 'Log', 'Log', 'Entry'],
  ['/journal', 'Journal', 'Journal', 'Day'],
  ['/guide', 'Guide', 'Guide', 'Step'],
  ['/notes', 'Notes', 'Notes', 'Note'],
] as const;
const routeNow = (): string => PAGES.find(([path]) => location.hash === `#${path}`)?.[0] ?? '/';

export function Demo() {
  const [open, setOpen] = useState(false);
  // The page: a change of route goes to the top, as a page change does, and is passed on as `pathname` (the flight stays out; the planet is measured again).
  const [route, setRoute] = useState(routeNow);
  useEffect(() => {
    const onRoute = () => { setRoute(routeNow()); window.scrollTo(0, 0); };
    addEventListener('hashchange', onRoute);
    return () => removeEventListener('hashchange', onRoute);
  }, []);
  const [arrived, setArrived] = useState(false);
  const [pill, setPill] = useState<'off' | 'grow' | 'on'>('off');
  const [Flight, setFlight] = useState<ComponentType<ComponentProps<typeof Rocket>> | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const icon = useRef<SVGSVGElement>(null);
  const stage = useRef<PadStage | null>(null);
  // What the rocket tells of (`onEvent`, experimental): each flight of this visit as one line, shown in the Menu. And its ref, for the buttons at the top.
  const flight = useRef<RocketHandle>(null);
  const [flights, setFlights] = useState<string[][]>([]);
  const [grounded, setGrounded] = useState(false); // (kept here only: a reload flies again)
  const onEvent = (e: RocketEvent) => {
    if (e.flight < 1) return; // (the first stack set down, before any flight: a countdown carries the number of the flight it starts)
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

  const [, , title, part] = PAGES.find(([path]) => path === route) ?? PAGES[0];

  return (
    <>
      {/* The pages, in the room above the heading (out of the flow: the page is as long as it was). */}
      <nav style={{ position: 'absolute', insetBlockStart: '0.9rem', insetInline: 0, textAlign: 'center', fontSize: '0.875rem' }}>
        {PAGES.map(([path, link], i) => <Fragment key={path}>{i > 0 && ' · '}<a href={`#${path}`}>{link}</a></Fragment>)} <span style={{ opacity: 0.6 }}>(with <code>?worlds</code> each page has a planet of its own)</span>
      </nav>
      {HOST && <div className="host-bar" aria-hidden="true" />}
      <main className={HOST ? 'page host' : 'page'}>
        <h1 data-rocket-mark="Top">{title}</h1>
        <p>{SHORT
          ? 'This page fits the window. Rest the pointer on the button and the rocket on it counts down and takes off. Move the pointer toward the button, and it comes in to land.'
          : 'Scroll down and the rocket on the button takes off. Stop, then move the pointer toward the button, and it comes in to land.'}</p>
        <p>
          Or ask it: <button type="button" onClick={() => flight.current?.launch()}>Launch</button>{' '}
          <button type="button" onClick={() => flight.current?.home()}>Bring it home</button>{' '}
          {(['satellites', 'rocks', 'barge'] as const).map((cue) => <button key={cue} type="button" data-cue={cue} onClick={() => flight.current?.cue(cue)}>{cue === 'barge' ? 'Next booster to the barge' : cue === 'rocks' ? 'Rocks' : 'Satellites'}</button>)}
        </p>
        {REMOTE && (
          <p>
            Or by attribute (<code>./remote</code>, experimental): <button type="button" data-rocket-ask="launch">Launch the rocket</button>{' '}
            <button type="button" data-rocket-ask="home">Call it home</button> <button type="button" data-rocket-ask="satellites">Ask for satellites</button>
          </p>
        )}
        {FILM && <video className="host-loop" src={hostLoop} width={480} height={270} autoPlay loop muted playsInline aria-hidden="true" ref={(v) => { if (v) { v.muted = true; void v.play().catch(() => {}); } }} />}
        {Array.from({ length: SHORT ? 0 : route === '/' ? SECTIONS : Math.max(4, SECTIONS - 4) }, (_, i) => (
          <section key={i}>
            <h2 data-rocket-cue={CUES[i]}>{part} {i + 1}</h2>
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
          <label style={{ display: 'block' }}><input type="checkbox" checked={grounded} onChange={(e) => setGrounded(e.target.checked)} /> Keep the rocket on its pad</label>
          {flights.length === 0 ? <p>No flights yet this visit.</p> : <ol style={{ paddingInlineStart: '1.25rem' }}>{flights.map((f, i) => <li key={i}>{f.join(', ')}</li>)}</ol>}
          <button type="button" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      )}

      <ScrollTarget pathname={route} anchors={PILL} resnapEvent={TunePanel ? RESNAP : undefined} />
      {TunePanel && (
        <Suspense fallback={null}>
          <TunePanel flight={flight} menu={open} booster={BOOSTER} grounded={grounded} ground={setGrounded} resnap={RESNAP} />
        </Suspense>
      )}
      {Flight && (
        <Flight
          open={open}
          pill={pill === 'on'}
          arrived={arrived}
          pathname={route}
          anchors={BOOSTER ? ON_BOOSTER : BARE}
          pad={stage.current?.host}
          ref={flight}
          onEvent={onEvent}
          grounded={grounded}
        />
      )}
    </>
  );
}
