import { Fragment, Suspense, lazy, useEffect, useRef, useState } from 'react';
import { RocketButton } from '@thoughtleader/scroll-rocket/button';
import type { RocketEvent, RocketHandle } from '@thoughtleader/scroll-rocket/flight';
import hostLoop from './host-loop.webm';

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
 * `?remote` adds buttons in plain HTML, with no handler and no ref: the `./remote` entry's one listener serves them once the flight is up, the last one a
 * flight plan (`data-rocket-plan`). They are a block of their own under the words, so the page without the switch is as it is.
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
  // What the rocket tells of (`onEvent`, experimental): each flight of this visit as one line, shown in the Menu. And its ref, for the buttons at the top.
  const flight = useRef<RocketHandle>(null);
  const [flights, setFlights] = useState<string[][]>([]);
  const [grounded, setGrounded] = useState(false); // (kept here only: a reload flies again)
  const onEvent = (e: RocketEvent) => {
    if (e.flight < 1) return; // (the first stack set down, before any flight: a countdown carries the number of the flight it starts)
    setFlights((was) => was.toSpliced(e.flight - 1, 1, [...(was[e.flight - 1] ?? []), e.name.replaceAll('-', ' ') + (e.detail ? ` (${e.detail})` : '')]));
  };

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
            <button type="button" data-rocket-ask="home">Call it home</button> <button type="button" data-rocket-ask="satellites">Ask for satellites</button>{' '}
            <button type="button" data-rocket-plan="launch satellites rocks salute home">Fly a plan</button>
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

      {/* The button, the pad, the flight and the planet. `.page` is the grid whose last column the rocket may fly in. */}
      <RocketButton
        label="Menu"
        open={open}
        onClick={() => setOpen((o) => !o)}
        pathname={route}
        grid=".page"
        booster={BOOSTER}
        ref={flight}
        onEvent={onEvent}
        grounded={grounded}
        resnapEvent={TunePanel ? RESNAP : undefined}
      />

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

      {TunePanel && (
        <Suspense fallback={null}>
          <TunePanel flight={flight} menu={open} booster={BOOSTER} grounded={grounded} ground={setGrounded} resnap={RESNAP} />
        </Suspense>
      )}
    </>
  );
}
