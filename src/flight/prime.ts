/**
 * A flight's first paints, made before it. The first time the browser paints a new kind of thing (a gradient of some kind in a shape of some kind) it
 * first builds what draws it, and on some GPUs the whole picture stands still meanwhile: 0.1 to 0.3 s each, measured, and a flight begun on a new
 * visit met four or five of them in its first second (the engines' fan on the button, a frost flake, the re-entry plasma on the way home), and a
 * smaller one at the scroll that began it. So each is painted once here before any flight, where no eye can see it: a throwaway copy at 1/500 of full
 * strength in the layer's corner, gone again a moment later. Nothing is built twice, so the flight finds them all made. (The air's own two are drawn
 * by the air: see `ring` in atmos.)
 *
 * When: only in quiet moments. The picture standing still costs a reader nothing while nothing on the page moves and they are not doing anything, and
 * it costs them a jolt while they scroll, a transition runs or a video plays. So one paint is made at a time, each as small as it can be (what is
 * built costs the same however small the copy is, so the only way to a shorter still is fewer kinds of paint in one copy: see `primeCopies`), and
 * never in the page's opening seconds, which are full of the page's own first work. A host can turn it off or hold it: `--rocket-prime`,
 * `--rocket-busy` (README, "Host switches").
 *
 * A video playing in view is waited for as long as it plays: each paint stops it for a moment (a tenth of a second, three on a busy machine), and ten
 * such catches in a host's video are worse than the first flight's few long frames. So a page with a loop at its head gets no paints ahead of its first
 * flight, unless its host says the loop may be caught (`--rocket-prime-wait`, ms): then it is waited for that long and the paints are made under it, further
 * apart (`SPREAD`), so that what the video shows of each is one short catch with most of a second of smooth play on either side, never a run of them.
 * (Nothing a page can do builds these off the frame: they are the browser's own, made when it first paints a kind of thing, not programs of the 3D
 * renderer, which are all built and linked before the first of them.)
 */
import { FROST } from './particles';
import { VAPOR } from './vapor';
import { orGrounded } from '../grounded';

/** How long nothing must have been done by the reader before a paint is made (ms). */
const QUIET = 800;
/** The least time from one paint to the next (ms): the one before has been sent and its copy is out again (`STAY`). */
const GAP = 450;
/** The same under a video that plays on in view, where the host lets them be made there (ms): twice as far apart, so each paint's still is a catch on its own in the video's play. */
const SPREAD = 900;
/** How long after the page has loaded the first paint may be made (ms): the opening seconds are the page's own. */
const SETTLE = 3000;
/** How long the wait for the page's 3D lasts at most (ms of quiet waiting): a page without it has its paints made then. */
const LATEST = 4000;
/** How long it waits in all, on the pad, for a page that is never still (ms of quiet waiting) before it gives up: the first flight then makes its own. */
const PATIENCE = 60000;
/** How long a copy stays (ms) once it is in: long enough for its one paint to have been sent, and out again before the next goes in. */
const STAY = 400;
/** How long the ship must have been in a steady orbit before a paint is made up there (ms): it has slowed, and nothing else is going on. */
const ORBIT = 3000;
/** What a reader does that says they are not idle. One number is written for each; nothing else happens. */
const INPUTS = ['scroll', 'wheel', 'pointerdown', 'pointermove', 'keydown', 'touchstart', 'touchmove'];
/** A copy shows although its layer is hidden, and at a strength too low for any screen to show. */
const UNSEEN = 'visibility:visible;opacity:0.002;pointer-events:none;';

/** What is asked of an animation and of a video: the browser's own, or anything with as much to tell. */
type Anim = { playState: string; timeline?: unknown; effect: { target?: Element | null; getComputedTiming(): { endTime?: unknown } } | null };
type Video = Element & { paused: boolean; ended: boolean };
/**
 * Is the page moving, and by what? 'page': an animation the clock drives is running, one that ends anywhere in the page or one that never ends in view;
 * 'video': nothing but a video playing in view; null: it is still. Not counted: the package's own pieces (`own`), and an animation driven by a scroll's
 * place or by an element's place in view instead of the clock (a reading-progress bar, a rail that fills as a section passes). Such a one is "running" for as
 * long as the page stands and never ends, yet it stands still whenever the page does, and the scroll that moves it puts a paint off by itself.
 */
export function pageMoves(anims: Iterable<Anim>, videos: Iterable<Video>, own: (el: Element) => boolean, seen: (el: Element) => boolean): 'page' | 'video' | null {
  for (const a of anims) {
    const tl = a.timeline;
    // (a scroll's timeline and a view's have an axis; the document's clock has none)
    if (a.playState !== 'running' || (typeof tl === 'object' && tl !== null && 'axis' in tl)) continue;
    const e = a.effect?.target;
    if (e && !own(e) && (Number.isFinite(Number(a.effect?.getComputedTiming().endTime)) || seen(e))) return 'page';
  }
  for (const v of videos) if (!v.paused && !v.ended && seen(v)) return 'video';
  return null;
}

/** What the page tells it, and what it asks the flight (`primePaints`). */
export type PrimeHost = {
  /** The page's 3D is up: the browser does one thing for the page at a time, and these paints would keep the 3D's own start waiting. */
  up: () => boolean;
  /** Makes the air's two rings' first paints, on the air's own canvas (flight/atmos `prime`). */
  also: () => void;
  /** A flight is on: the ship is off its pad, or its countdown has begun. */
  flying: () => boolean;
  /** The rocket stands still on its pad, nothing is at work there, and it may fly from it. */
  rest: () => boolean;
  /** The ship is in its slow, steady orbit and nothing else is under way (satellites that are out and only going round are not): the one stretch of a flight where a paint may be made up. */
  steady: () => boolean;
  /** `el` is one of the package's own pieces (the corner button with its pad and crew, the flight's layer, the sea). */
  own: (el: Element) => boolean;
  /** A booster may land on the barge here, so the sea's paints are worth making. */
  sea: () => boolean;
};

/**
 * The copies, for the layer to hold, by what they are for:
 *
 * `puffs`: a puff in each gradient a puff wears (frost, then the fuelling vapor; the plain ones are a flat colour, which every page has painted
 * already). One paint: both are the same kind of gradient in the same round shape.
 *
 * `deck`: the fan a liftoff lights under the bells, inside a clip of its own, both in their real classes: that fan is two gradients, faded out toward
 * the tower in its own paint, on a layer of its own inside the clip's rounded shape. A liftoff met them in its first quarter second. The fade ends
 * 70 px into the fan's box, as it does under a tower. The fan is the accent at 1/250, less than half a level on a light page.
 *
 * `flat`: two small boxes, each on a layer of its own, drawn at an angle: the browser puts such a layer on the screen with soft edges, in ways of
 * its own that the page's upright layers never needed. One is a flat colour (the scroll that begins a flight was the first to ask for it: a still of
 * 35 to 55 ms, measured); the other has an edge of a second colour, so the browser keeps it as a picture, and a faded picture at an angle is one
 * more way (a flight asked for it a second after liftoff: 30 to 50 ms, measured). The boxes are white at 1/250: a flat layer weaker than one part in
 * 255 is not drawn at all (at 1/500 it built nothing, measured), and white at that strength changes a light page by less than one level.
 *
 * `heat`: the re-entry plasma, in drawings of their own laid out as the rocket's is, one for each part of it (the sheath's strokes, the streaks'
 * fills): each part is a paint of its own kind, and the browser builds them one after the other, so two short stills take the place of one long one.
 *
 * `fan`: the landing burn's fan (its real class, so its real gradient). As the stylesheet stands it is the same kind of paint as one of the bells'
 * two, so it builds nothing and costs no still (measured); it stays, so that a change to either fan's colours loses nothing.
 *
 * `sea`: the barge's sea is two masks, each round layers of their own: the water's (it thins to open water at both ends) and the barge's (it comes in
 * out of that water). Each mask is a gradient painted on a layer of its own and laid over what it masks in a way nothing else on the page asks
 * for. The first booster to stage for the barge met both (one still of 0.18 to 0.22 s, measured). Here each is the sea's real class around one
 * small layer that holds a dot of paper at 1/250, a fraction of a px off the grid as the sea is while its tide moves. (The barge's mask is the same
 * kind of gradient as the fan's fade, so as things stand it builds nothing more.)
 */
export function primeCopies(doc: Document, plasma: Element, viewBox: string) {
  const el = (css: string, cls = '') => { const e = doc.createElement('div'); if (cls) e.className = cls; e.style.cssText = css; return e; };
  const fan = el(`${UNSEEN}left:0;top:0`, 'rocket__splash');
  const puffs = [FROST, VAPOR].map((look, i) => {
    const p = doc.createElement('span');
    p.className = 'rocket__puff'; p.style.cssText = `${UNSEEN}transform:translate3d(${8 + i * 12}px,16px,0)`; p.style.background = look;
    return p;
  });
  // (its gradients stay the rocket's own, found by name: a second pair of the same names would be one too many; its streaks stay still)
  const parts = Array.from(plasma.children).filter((c) => c.localName !== 'defs');
  const heat = (parts.length ? parts : [null]).map((part, i) => {
    const ship = el(`${UNSEEN}position:absolute;left:${60 + i * 24}px;top:8px;width:18px;will-change:transform`);
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'), g = plasma.cloneNode(!part) as Element;
    svg.setAttribute('viewBox', viewBox); svg.setAttribute('style', 'display:block;width:100%;height:auto;overflow:visible');
    g.querySelector('defs')?.remove(); g.setAttribute('opacity', '1'); g.setAttribute('data-live', '0'); g.setAttribute('style', '--pl:0.6');
    if (part) g.append(part.cloneNode(true));
    svg.append(g); ship.append(svg);
    return ship;
  });
  const flat = ['', 'border-left:2px solid #f4f4f4;'].map((more, i) => el(`${UNSEEN}opacity:0.004;position:absolute;left:${36 + i * 10}px;top:30px;width:4px;height:4px;background:#fff;${more}will-change:transform;transform:rotate(7deg)`));
  const deck = el('visibility:visible;left:120px;top:8px;width:100px;height:18px;border-radius:9px', 'rocket__clip');
  const bells = el(`${UNSEEN}opacity:0.004;left:0;top:0;--fan-end:70px;--fan-k:1`, 'rocket__splash');
  bells.toggleAttribute('data-bells', true);
  deck.append(bells);
  const sea = ['layer', 'clip'].map((kind, i) => {
    const mask = el(`visibility:visible;pointer-events:none;inset:auto;left:${8 + i * 130}px;top:40px;width:120px;height:4px;transform:translate3d(0.4px,0.4px,0)`, `rocket-sea__${kind}`);
    mask.append(el('position:absolute;left:58px;top:1px;width:2px;height:2px;background:#fff;opacity:0.004;will-change:transform'));
    return mask;
  });
  return { puffs, deck, flat, heat, fan, sea };
}

/** One paint: its copies, or a call; `late`: a flight meets it only on its way home, so one already up may still have it made in orbit; `sea`: the barge's. */
type Step = { els?: HTMLElement[]; run?: () => void; late?: boolean; sea?: boolean };

/**
 * Makes the paints one at a time, each in a quiet moment, and takes each copy out again `STAY` ms after it went in. Returns the way to stop early.
 *
 * The order: what a liftoff meets, the longest still first (the puffs, the bells' fan in its clip, the air's two rings on its own canvas: `also`, the
 * two tilted boxes), then what a flight meets later and can still be given once it is up (the plasma's parts, the landing burn's fan), then the sea's two,
 * which the first flight never meets.
 *
 * A quiet moment, on the pad: the page has loaded and `SETTLE` ms have gone by, the tab is seen, the reader has done nothing for `QUIET` ms (no
 * scroll, wheel, pointer, key or touch), the page's 3D is up, the rocket stands still on its pad and may fly from it (`rest`), and the page is still
 * (`pageMoves`): no animation or transition that ends is running anywhere in it, none that loops for ever is in view, and no video is playing in view. The
 * package's own pieces are not counted (the crew that walks out to the pad a few seconds after the stack stands kept the last paints waiting until a
 * launch, measured in 4 loads of 10), nor is an animation that goes by the scroll and not by the clock. Whatever the reader does puts the next paint off
 * by a whole quiet stretch; the one being made is finished.
 *
 * A video playing in view, with the page still but for it, is waited for as long as it plays (`--rocket-prime-wait` 0, the shipped value): a loop then
 * keeps every paint for the flight to make. Where the host sets a wait above 0, the video is waited for that many ms from the look that first found the
 * page so (the wait starts over once the video has stopped), and after that the paints are made while it plays, one at a time as ever, `SPREAD` ms apart
 * instead of `GAP`, in the same order and all else as it is: the reader idle, the 3D up, the rocket at rest.
 *
 * In a flight nothing is made on the way up or the way home. What a flight meets on its way home and still lacks is made while it is in its slow,
 * steady orbit (`steady` for `ORBIT` ms, the reader idle and the page still, as on the pad), so the re-entry finds it made. The rest waits for the
 * rocket to be back on its pad.
 *
 * The host's say (read from the page's root each time, never kept): `--rocket-prime` 0 ends it for good, 2 makes the paints whatever moves on the
 * page (the reader idle is enough); `--rocket-busy` above 0 holds it while the host's own page is busy in a way it cannot see (a frame-driven
 * animation); `--rocket-prime-wait` is how long a video playing in view is waited for. Waiting on the pad for a page that is never still ends after
 * `PATIENCE` ms of it: the first flight then makes its own.
 *
 * In a hidden tab, and once the reader asks for less motion, it holds no timer at all; it starts a new quiet stretch when the tab is seen again or
 * motion is allowed again. Once it has ended it listens to nothing and holds nothing.
 */
export function primePaints(layerEl: HTMLElement, plasmaEl: Element, host: PrimeHost) {
  const doc = layerEl.ownerDocument, win = doc.defaultView!;
  const tune = (name: string, d: number) => { const v = parseFloat(win.getComputedStyle(doc.documentElement).getPropertyValue(name)); return Number.isFinite(v) ? v : d; };
  if (tune('--rocket-prime', 1) <= 0) return () => {};
  const c = primeCopies(doc, plasmaEl, plasmaEl.closest('svg')?.getAttribute('viewBox') ?? '0 0 24 40');
  const todo: Step[] = [
    { els: c.puffs }, { els: [c.deck] }, { run: host.also }, { els: c.flat },
    ...c.heat.map((h) => ({ els: [h], late: true })), { els: [c.fan], late: true },
    ...c.sea.map((m) => ({ els: [m], sea: true })),
  ];
  const all = [...c.puffs, c.deck, ...c.flat, ...c.heat, c.fan, ...c.sea];
  let timer: ReturnType<typeof setTimeout> | undefined, gone: ReturnType<typeof setTimeout> | undefined;
  let last = 0, made = -GAP, gap = GAP, waited = 0, steadyAt = 0, videoAt = 0, loaded = false;
  const out = () => { for (const e of all) e.remove(); };
  const arm = (ms: number) => { clearTimeout(timer); timer = setTimeout(check, ms); };
  const touched = () => { last = Math.max(last, performance.now()); };
  const calm = orGrounded(win.matchMedia?.('(prefers-reduced-motion: reduce)'), doc.documentElement);
  /** Nothing is made, and no timer is held: the tab is hidden, or the reader has asked for less motion or grounded the rocket (no flight, so nothing to make paints for). */
  const away = () => doc.visibilityState !== 'visible' || calm.matches;
  const onLoad = () => { loaded = true; last = performance.now() + SETTLE - QUIET; if (!away()) arm(SETTLE); };
  const onSeen = () => { if (away()) clearTimeout(timer); else if (loaded) { touched(); arm(QUIET); } };
  const end = () => {
    clearTimeout(timer);
    for (const e of INPUTS) win.removeEventListener(e, touched, true);
    win.removeEventListener('load', onLoad); doc.removeEventListener('visibilitychange', onSeen); calm.removeEventListener('change', onSeen);
  };
  const seen = (e: Element) => {
    const b = e.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && b.bottom > 0 && b.right > 0 && b.top < win.innerHeight && b.left < win.innerWidth;
  };
  /** The page is not still, and what moves it (`pageMoves`). */
  const moving = () => pageMoves((doc.getAnimations?.() ?? []) as Iterable<Anim>, doc.querySelectorAll('video'), host.own, seen);
  function check() {
    if (!todo.length) { end(); return; }
    if (away()) return;
    const now = performance.now(), wait = Math.max(QUIET - (now - last), made + gap - now);
    if (wait > 0) { arm(wait); return; }
    const fly = host.flying(), i = fly ? todo.findIndex((s) => s.late) : 0;
    // (up there: only what the way home needs, and only once the orbit has been steady a while; the climb and the way home are left alone)
    if (fly && (i < 0 || !host.steady())) { steadyAt = 0; arm(QUIET); return; }
    if (fly && !steadyAt) steadyAt = now;
    if (fly && now - steadyAt < ORBIT) { arm(QUIET); return; }
    const say = tune('--rocket-prime', 1);
    if (say <= 0) { end(); return; }
    const moves = say < 2 ? moving() : null;
    // (a video playing on in view: its wait runs from the first look that found the page still but for it, and starts over once it has stopped)
    if (moves === 'video') videoAt ||= now; else if (!moves) videoAt = 0;
    const patience = tune('--rocket-prime-wait', 0), under = moves === 'video' && patience > 0 && now - videoAt >= patience;
    if ((!fly && ((!host.up() && waited < LATEST) || !host.rest())) || tune('--rocket-busy', 0) > 0 || (moves && !under)) {
      if (!fly && (waited += QUIET) > PATIENCE) end(); else arm(QUIET);
      return;
    }
    const step = todo.splice(i, 1)[0]!;
    if (!step.sea || host.sea()) {
      clearTimeout(gone); out();
      if (step.els) { layerEl.append(...step.els); gone = setTimeout(out, STAY); } else step.run?.();
      made = performance.now(); gap = under ? SPREAD : GAP;
    }
    if (todo.length) arm(step.sea && made < now ? 0 : gap); else end();
  }
  for (const e of INPUTS) win.addEventListener(e, touched, { capture: true, passive: true });
  doc.addEventListener('visibilitychange', onSeen); calm.addEventListener('change', onSeen);
  if (doc.readyState === 'complete') onLoad(); else win.addEventListener('load', onLoad, { once: true });
  return () => { end(); clearTimeout(gone); out(); };
}
