/**
 * The barge's landing zone: a strip of sea along the window's bottom, left of the pad's button, drawn as four ink wave lines, and on it
 * a drone ship drawn like the pad. The sea comes up with the barge on it, which drifts the last of its way in, takes the booster
 * (flight/booster), drifts a little back with it, and the two sink away (core/sea; with --rocket-barge-drift 0 it comes in from the open
 * end and goes back out to it). Each line is an <svg> that slides, so a frame moves a few transforms and
 * redraws nothing. Hidden, there is nothing in the page.
 *
 * The water answers the landing (assets/sea, core/sea): a wash beside the deck just before, a crest off each end of the hull, the water under
 * the deck spreading, a wake as the loaded barge leaves, and the mast's lamp once the booster is secured. A few more strokes in one <svg> over
 * the front waves, placed on the same sea clock and only while they show. The deck and the booster stay locked together.
 */
import { type CSSProperties, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { BOOSTER_OUTLINE, BoosterBody } from '../RocketArt';
import { seaInk } from '../assets/sea';
import { HALF_LEN } from '../core/boosterPath';
import { clamp } from '../core/math';
import { BOX, LINES, MARK, type Matrix, PERIOD, REACT, SEA, type SeaPlace, WATERLINE, crestAt, etaStep, fanAt, lampAt, onDeck, ripplesAt, seaAt, bargeMs, slid, washClock, waterAt, waterClock, wavePath } from '../core/sea';
import { DEFAULTS } from '../core/tune';

/**
 * `react`: how strongly the water answers the landing (the --rocket-sea-react tune; 0: not at all, and the lamp stays dark). `lamp`: the lit lamp's size
 * (--rocket-sea-lamp). `float`: how far the barge drifts as it floats up (--rocket-barge-drift; 0: it comes in from the open end).
 */
type Shown = SeaPlace & { u: number; wear: string; react: number; lamp: number; float: number };

/** What the flight tells the sea and asks of it; <Sea> draws it. */
export function createSea() {
  /** The flight's clock, once it is up (`use`). */
  let now = () => performance.now();
  let shown: Shown | null = null, calledAt = 0, landedAt: number | null = null, driftMs: number = SEA.driftMs;
  let measure: () => SeaPlace | null = () => null, paint = () => {};
  /** The wait for touchdown as the flight gave it at the parting, counted down frame by frame (null: not known); when it was last counted; and what was left of it at touchdown. */
  let eta: number | null = null, etaSeen = 0, etaAtLand: number | null = null;
  /** The water's clocks, ms from touchdown (core/sea): one object, written each frame. */
  const clocks = { wash: Number.NEGATIVE_INFINITY, water: Number.NEGATIVE_INFINITY };
  const tick = () => { const t = now(); eta = etaStep(eta, t - etaSeen); etaSeen = t; };
  const listeners = new Set<() => void>();
  const tell = () => { for (const l of listeners) l(); };
  const drop = () => {
    if (!shown) return;
    shown = null;
    tell();
  };
  const state = () => (shown ? seaAt(now() - calledAt, shown.width, driftMs, landedAt, shown.float) : null);
  // Dev checks only: the water's clocks and how far out the wait for touchdown was when it came (ms; under 0: the booster was late).
  const peek = () =>
    shown && { ms: now() - calledAt, landedAt, eta, etaAtLand, react: shown.react, wash: washClock(eta, landedAt === null ? null : now() - calledAt - landedAt, etaAtLand), water: waterClock(eta, landedAt === null ? null : now() - calledAt - landedAt) };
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
      eta = etaAtLand = null;
      // (the flight has just read the page's style for the booster's wear: this read costs no layout)
      const style = getComputedStyle(document.documentElement);
      const read = (name: string, d: number, min: number, max: number) => { const v = Number.parseFloat(style.getPropertyValue(name)); return clamp(Number.isFinite(v) ? v : d, min, max); };
      shown = { ...place, u, wear, react: read('--rocket-sea-react', DEFAULTS.seaReact, 0, 2), lamp: read('--rocket-sea-lamp', DEFAULTS.seaLamp, 0.5, 2.5), float: read('--rocket-barge-drift', DEFAULTS.bargeDrift, 0, 120) };
      // (set here, by the sea that is in use: React's strict mode makes a second one that is thrown away)
      if (process.env.NODE_ENV !== 'production') (window as unknown as { __sea?: () => unknown }).__sea = peek;
      tell();
    },
    /** The booster is `ms` from touchdown: the barge is at rest well before, and the water's wash is timed by it. `again`: its way was planned anew (the window changed): only the wait is new, the barge drifts in as it was. */
    expect(ms: number, again = false) {
      if (!again) driftMs = bargeMs(ms, shown?.float ?? 0);
      eta = ms;
      etaSeen = now();
    },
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
      tick();
      etaAtLand = eta;
      landedAt = now() - calledAt;
      paint();
    },
    /** The water's clocks now. Asked once a frame: the asking counts the frame toward touchdown, as the flight's clock does. */
    water() {
      tick();
      const since = landedAt === null ? null : now() - calledAt - landedAt;
      clocks.wash = washClock(eta, since, etaAtLand);
      clocks.water = waterClock(eta, since);
      return clocks;
    },
    /** The window changed: the sea finds its place again, or goes where there is none. */
    resize() {
      if (!shown) return;
      // The flight plans the rest of the booster's way again and the wait is no longer known: no wash, unless it is on show already. The rest starts at touchdown itself.
      if (landedAt === null && eta !== null && eta > REACT.lead) eta = null;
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
function Barge({ u, booster, dot, lamp }: { u: number; booster: React.Ref<SVGGElement>; dot: React.Ref<SVGCircleElement>; lamp: React.Ref<SVGGElement> }) {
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
      {/* the mast's lamp: an ink dot, and (below) the lit one that takes its place once the booster is secured */}
      <circle ref={dot} className="pad__ink" cx="25.45" cy="-20.4" r="1.1" />
      <g ref={booster} opacity="0" transform={`translate(0 ${MARK}) scale(${u}) translate(-12 ${-(5.7 + HALF_LEN)})`}>
        <path className="pad__outline pad__outline--fly" d={BOOSTER_OUTLINE} />
        <BoosterBody />
      </g>
      {/* the lit lamp, in a faint halo of its own colour. It stands clear of the booster, and comes after it so that the booster's group stays the art's first */}
      <g ref={lamp} display="none">
        <circle className="rocket-sea__lamp rocket-sea__lamp--halo" r={1.4 * REACT.halo} />
        <path className="rocket-sea__lamp" d={seaInk.light.d} />
      </g>
    </svg>
  );
}

/** The strokes of the water's answer, in the order they are drawn: the ripples under the deck, the wash's two fans, the wake, the two crests; then the lamp. */
const RIPPLES = 0, WASH_L = 1, WASH_R = 2, WAKE = 3, CREST_L = 4, CREST_R = 5, LAMP = 6;
/** One matrix for them all. */
const M: Matrix = [1, 0, 0, 1, 0, 0];

function Strip({ sea, at }: { sea: SeaControl; at: Shown }) {
  const tide = useRef<HTMLDivElement>(null), clip = useRef<HTMLDivElement>(null), barge = useRef<HTMLDivElement>(null);
  const booster = useRef<SVGGElement>(null), lines = useRef<Array<SVGSVGElement | null>>([]);
  const ink = useRef<Array<SVGElement | null>>([]), dot = useRef<SVGCircleElement>(null);
  const { left, width, react, lamp: lampSize } = at, floats = at.float > 0;

  useLayoutEffect(() => {
    let raf = 0, lampLit = false;
    /** What each stroke was last given: one that has not changed, or is not on show, is not touched. */
    const seen: string[] = [];
    /** Place stroke `i` by the matrix in M at `alpha`, or put it away. */
    const put = (i: number, alpha: number) => {
      const el = ink.current[i];
      if (!el) return;
      const v = alpha > 0.004 ? `${alpha.toFixed(2)} matrix(${M[0].toFixed(3)} ${M[1].toFixed(3)} 0 ${M[3].toFixed(3)} ${M[4].toFixed(2)} ${M[5].toFixed(2)})` : '';
      if (v === seen[i]) return;
      const was = seen[i];
      seen[i] = v;
      if (!v) { el.setAttribute('display', 'none'); return; }
      if (!was) el.setAttribute('display', 'inline');
      el.setAttribute('opacity', v.slice(0, 4));
      el.setAttribute('transform', v.slice(5));
    };
    const paint = () => {
      const s = sea.state();
      if (!s) return;
      if (s.gone) { sea.drop(); return; }
      tide.current!.style.transform = `translate3d(0,${s.drop.toFixed(2)}px,0)`;
      // (set only where the sea fades as it comes and goes: the barge that floats up)
      if (floats) tide.current!.style.opacity = s.fade.toFixed(3);
      LINES.forEach((line, i) => { lines.current[i]!.style.transform = `translate3d(${(-slid(line, s.t)).toFixed(2)}px,0,0)`; });
      barge.current!.style.transform = `translate3d(${s.x.toFixed(2)}px,${s.y.toFixed(2)}px,0) rotate(${s.lean.toFixed(2)}deg)`;
      barge.current!.style.opacity = s.show.toFixed(3);
      booster.current!.setAttribute('opacity', sea.landed ? '1' : '0');
      // cut at the water's own line, so the hull's foot is under it
      let cut = '';
      for (let u = width; u > -4; u -= 4) cut += `,${Math.max(0, u)}px ${waterAt(Math.max(0, u), s.t).toFixed(2)}px`;
      clip.current!.style.clipPath = `polygon(0px 0px,${width}px 0px${cut})`;
      if (react <= 0) return;
      // the water's answer: each stroke rides the wave where it stands; the crests and the ripples stay at the landing place
      const w = sea.water(), axis = width * SEA.rest;
      put(RIPPLES, ripplesAt(w.water, axis, react, M));
      put(WASH_L, fanAt('wash', w.wash, -1, s.x, s.t, react, M));
      put(WASH_R, fanAt('wash', w.wash, 1, s.x, s.t, react, M));
      put(WAKE, fanAt('wake', w.water, 1, s.x, s.t, react, M));
      put(CREST_L, crestAt(w.water, -1, axis, s.t, react, M));
      put(CREST_R, crestAt(w.water, 1, axis, s.t, react, M));
      // the lit lamp takes the ink dot's place
      const lamp = lampAt(w.water, M, lampSize), lit = lamp > 0.004;
      put(LAMP, lamp);
      if (lit !== lampLit) { lampLit = lit; dot.current!.setAttribute('display', lit ? 'none' : 'inline'); }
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
  }, [sea, width, react, lampSize, floats]);

  // the barge's own line and the nearer one lie over it
  const water = (front: boolean) => (
    <div className="rocket-sea__layer">
      {LINES.map((line, i) => (line.y >= WATERLINE) === front && (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <svg key={i} ref={(e) => { lines.current[i] = e; }} className="rocket-sea__line" width={width + PERIOD} height={MID * 2} viewBox={`0 0 ${width + PERIOD} ${MID * 2}`} style={{ top: line.y - MID }} focusable="false">
          <path className={`rocket-sea__stroke rocket-sea__stroke--${line.tone}`} strokeWidth={line.width} d={wavePath(line, width, MID)} />
        </svg>
      ))}
      {front && react > 0 && (
        // the water's answer to the landing, over the ordinary strokes and under the same fade at the sea's ends
        <svg className="rocket-sea__ink" width={width} height={BOX} viewBox={`0 0 ${width} ${BOX}`} focusable="false">
          <path ref={(e) => { ink.current[RIPPLES] = e; }} className="rocket-sea__stroke rocket-sea__stroke--muted" strokeWidth={seaInk.ripples.width} vectorEffect="non-scaling-stroke" d={seaInk.ripples.d} display="none" />
          <path ref={(e) => { ink.current[WASH_L] = e; }} className="rocket-sea__stroke rocket-sea__stroke--ink" strokeWidth={seaInk.wash.width} vectorEffect="non-scaling-stroke" d={seaInk.wash.left} display="none" />
          <path ref={(e) => { ink.current[WASH_R] = e; }} className="rocket-sea__stroke rocket-sea__stroke--ink" strokeWidth={seaInk.wash.width} vectorEffect="non-scaling-stroke" d={seaInk.wash.right} display="none" />
          <path ref={(e) => { ink.current[WAKE] = e; }} className="rocket-sea__stroke rocket-sea__stroke--ink" strokeWidth={seaInk.wake.width} vectorEffect="non-scaling-stroke" d={seaInk.wake.d} display="none" />
          {[CREST_L, CREST_R].map((i) => (
            // paper under the new peak hides the old wave inside it
            <g key={i} ref={(e) => { ink.current[i] = e; }} display="none">
              <path className="rocket-sea__foam" d={seaInk.crest.foam} />
              <path className="rocket-sea__stroke rocket-sea__stroke--ink" strokeWidth={seaInk.crest.width} vectorEffect="non-scaling-stroke" d={seaInk.crest.d} />
              {/* the paper only hides the old wave: what a reader takes for foam is the spray off the peak */}
              <path className="rocket-sea__spray" d={REACT.spray} />
            </g>
          ))}
        </svg>
      )}
    </div>
  );

  return (
    <div className="rocket-sea" aria-hidden="true" style={{ left, width, height: BOX, '--booster-wear': at.wear } as CSSProperties}>
      <div ref={tide} className="rocket-sea__tide" style={{ transform: `translate3d(0,${SEA.depth}px,0)` }}>
        {water(false)}
        <div ref={clip} className="rocket-sea__clip">
          <div ref={barge} className="rocket-sea__barge" style={{ opacity: 0 }}><Barge u={at.u} booster={booster} dot={dot} lamp={(e) => { ink.current[LAMP] = e; }} /></div>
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
