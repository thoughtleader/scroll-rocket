/**
 * The barge's landing zone: a strip of sea along the window's bottom, left of the pad's button, drawn as four ink wave lines, and on it
 * a drone ship drawn like the pad. The sea rises, the barge drifts in from the open end, takes the booster (flight/booster), goes back
 * the way it came with it, and the sea sinks away (core/sea). Each line is an <svg> that slides, so a frame moves a few transforms and
 * redraws nothing. Hidden, there is nothing in the page.
 */
import { type CSSProperties, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { BOOSTER_OUTLINE, BoosterBody } from '../RocketArt';
import { HALF_LEN } from '../core/boosterPath';
import { BOX, LINES, MARK, PERIOD, SEA, type SeaPlace, WATERLINE, onDeck, seaAt, slid, waterAt, wavePath } from '../core/sea';

type Shown = SeaPlace & { u: number; wear: string };

/** What the flight tells the sea and asks of it; <Sea> draws it. */
export function createSea() {
  /** The flight's clock, once it is up (`use`). */
  let now = () => performance.now();
  let shown: Shown | null = null, calledAt = 0, landedAt: number | null = null, driftMs: number = SEA.driftMs;
  let measure: () => SeaPlace | null = () => null, paint = () => {};
  const listeners = new Set<() => void>();
  const tell = () => { for (const l of listeners) l(); };
  const drop = () => {
    if (!shown) return;
    shown = null;
    tell();
  };
  const state = () => (shown ? seaAt(now() - calledAt, shown.width, driftMs, landedAt) : null);
  return {
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    shown: () => shown,
    busy: () => !!shown,
    use(clock: () => number) { now = clock; },
    /** Bring it up, for a booster drawn at `u` px per unit with `wear` catches on it. */
    call(find: () => SeaPlace | null, place: SeaPlace, u: number, wear: string) {
      measure = find;
      calledAt = now();
      landedAt = null;
      driftMs = SEA.driftMs;
      shown = { ...place, u, wear };
      tell();
    },
    /** The booster is `ms` from touchdown: the barge is at rest well before. */
    expect(ms: number) { driftMs = Math.min(SEA.driftMs, Math.max(300, 0.6 * ms - SEA.driftDelayMs)); },
    /** Where the booster's middle stands on the barge at rest, and the deck there: window px. */
    rest() {
      if (!shown) return null;
      const x = shown.left + shown.width * SEA.rest, y = innerHeight - BOX + WATERLINE;
      return { ...onDeck(x, y, 0, shown.u), u: shown.u, deck: y + MARK };
    },
    /** The same on the barge as it rides the swell now. */
    deck() {
      const s = state();
      return s && shown ? onDeck(shown.left + s.x, innerHeight - BOX + s.y, s.lean, shown.u) : null;
    },
    /** It stands on the deck: shown there at once. */
    land() {
      if (!shown) return;
      landedAt = now() - calledAt;
      paint();
    },
    /** The window changed: the sea finds its place again, or goes where there is none. */
    resize() {
      if (!shown) return;
      const place = measure();
      if (!place) { drop(); return; }
      shown = { ...shown, ...place };
      tell();
    },
    drop,
    state,
    get landed() { return landedAt !== null; },
    attach(p: () => void) { paint = p; return () => { paint = () => {}; }; },
  };
}
export type SeaControl = ReturnType<typeof createSea>;

/** The barge's drawing, px about its waterline's middle. */
const ART = { x: -45, y: -52, w: 90, h: 64 } as const;
/** A line's <svg> is this tall, its rest height half way. */
const MID = 8;

/** A wide deck seen a little from above with the landing circle on it, a narrower hull under it, and the booster once it stands there. */
function Barge({ u, booster }: { u: number; booster: React.Ref<SVGGElement> }) {
  return (
    <svg className="rocket-sea__art" viewBox={`${ART.x} ${ART.y} ${ART.w} ${ART.h}`} width={ART.w} height={ART.h} style={{ left: ART.x, top: ART.y }} focusable="false">
      {/* hull, under the overhanging deck */}
      <path className="rocket-sea__plate" d="M-30 -4H30L27.5 6Q27 8 25 8H-25Q-27 8 -27.5 6Z" />
      <path className="pad__muted" d="M-28 -1.7H28V-0.8H-28Z" />
      {/* deck: its top, then its edge */}
      <path className="rocket-sea__plate" d="M-34.5 -6L-29 -13H29L34.5 -6Z" />
      <path className="pad__ink" d="M-35 -6.4H35V-3.8H-35Z" />
      <ellipse className="rocket-sea__ring" cx="0" cy={MARK} rx="17" ry="2.7" />
      <ellipse className="rocket-sea__ring rocket-sea__ring--fine" cx="0" cy={MARK} rx="10.5" ry="1.5" />
      {/* a deckhouse and a mast, at the ends */}
      <path className="rocket-sea__plate" d="M-28.5 -15.8H-22.5V-9.6H-28.5Z" />
      <path className="pad__ink" d="M-27.3 -14.4h3.6v1.5h-3.6z M23 -9.6h5v-2.2h-5z M25 -20h0.9v8.6h-0.9z M23.6 -18.2h3.7v0.8h-3.7z" />
      <circle className="pad__ink" cx="25.45" cy="-20.4" r="1.1" />
      <g ref={booster} opacity="0" transform={`translate(0 ${MARK}) scale(${u}) translate(-12 ${-(5.7 + HALF_LEN)})`}>
        <path className="pad__outline pad__outline--fly" d={BOOSTER_OUTLINE} />
        <BoosterBody />
      </g>
    </svg>
  );
}

function Strip({ sea, at }: { sea: SeaControl; at: Shown }) {
  const tide = useRef<HTMLDivElement>(null), clip = useRef<HTMLDivElement>(null), barge = useRef<HTMLDivElement>(null);
  const booster = useRef<SVGGElement>(null), lines = useRef<Array<SVGSVGElement | null>>([]);
  const { left, width } = at;

  useLayoutEffect(() => {
    let raf = 0;
    const paint = () => {
      const s = sea.state();
      if (!s) return;
      if (s.gone) { sea.drop(); return; }
      tide.current!.style.transform = `translate3d(0,${((1 - s.rise) * SEA.depth).toFixed(2)}px,0)`;
      LINES.forEach((line, i) => { lines.current[i]!.style.transform = `translate3d(${(-slid(line, s.t)).toFixed(2)}px,0,0)`; });
      barge.current!.style.transform = `translate3d(${s.x.toFixed(2)}px,${s.y.toFixed(2)}px,0) rotate(${s.lean.toFixed(2)}deg)`;
      barge.current!.style.opacity = Math.min(1, s.drift * 3).toFixed(3);
      booster.current!.setAttribute('opacity', sea.landed ? '1' : '0');
      // cut at the water's own line, so the hull's foot is under it
      let cut = '';
      for (let u = width; u > -4; u -= 4) cut += `,${Math.max(0, u)}px ${waterAt(Math.max(0, u), s.t).toFixed(2)}px`;
      clip.current!.style.clipPath = `polygon(0px 0px,${width}px 0px${cut})`;
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      paint();
    };
    const resize = () => sea.resize();
    const detach = sea.attach(paint);
    addEventListener('resize', resize);
    paint();
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      detach();
    };
  }, [sea, width]);

  // the barge's own line and the nearer one lie over it
  const water = (front: boolean) => (
    <div className="rocket-sea__layer">
      {LINES.map((line, i) => (line.y >= WATERLINE) === front && (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <svg key={i} ref={(e) => { lines.current[i] = e; }} className="rocket-sea__line" width={width + PERIOD} height={MID * 2} viewBox={`0 0 ${width + PERIOD} ${MID * 2}`} style={{ top: line.y - MID }} focusable="false">
          <path className={`rocket-sea__stroke rocket-sea__stroke--${line.tone}`} strokeWidth={line.width} d={wavePath(line, width, MID)} />
        </svg>
      ))}
    </div>
  );

  return (
    <div className="rocket-sea" aria-hidden="true" style={{ left, width, height: BOX, '--booster-wear': at.wear } as CSSProperties}>
      <div ref={tide} className="rocket-sea__tide" style={{ transform: `translate3d(0,${SEA.depth}px,0)` }}>
        {water(false)}
        <div ref={clip} className="rocket-sea__clip">
          <div ref={barge} className="rocket-sea__barge" style={{ opacity: 0 }}><Barge u={at.u} booster={booster} /></div>
        </div>
        {water(true)}
      </div>
    </div>
  );
}

export function Sea({ sea }: { sea: SeaControl }) {
  const at = useSyncExternalStore(sea.subscribe, sea.shown, () => null);
  return at && <Strip sea={sea} at={at} />;
}
