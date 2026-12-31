/**
 * A flight's first paints, made before it. The first time the browser paints a new kind of thing (a gradient of some kind in a shape of some kind) it
 * first builds what draws it, and on some GPUs the whole picture stands still meanwhile: 0.1 to 0.3 s each, measured, and a flight begun on a new
 * visit met four or five of them in its first second (the engines' fan on the button, a frost flake, the re-entry plasma on the way home), and a
 * smaller one at the scroll that began it. So each is painted once here before any flight, where no eye can see it: a throwaway copy at 1/500 of full
 * strength in the layer's corner, gone again a moment later. Nothing is built twice, so the flight finds them all made. (The air's own two are drawn
 * by the air: see `ring` in atmos.)
 *
 * When: only in quiet moments. The picture standing still costs a reader nothing while nothing on the page moves and they are not doing anything, and
 * it costs them a jolt while they scroll or a transition runs. So one paint is made at a time, each after a quiet stretch of its own (see `QUIET`,
 * `SETTLE`), and never in the page's opening seconds, which are full of the page's own first work.
 */
import { FROST } from './particles';
import { VAPOR } from './vapor';

/** How long nothing must have been done by the reader before a paint is made (ms), which is also the least time from one paint to the next. */
const QUIET = 800;
/** How long after the page has loaded the first paint may be made (ms): the opening seconds are the page's own. */
const SETTLE = 3000;
/** How long the wait for the page's 3D lasts at most (ms of quiet waiting): a page without it has its paints made then. */
const LATEST = 4000;
/** How long it waits in all for a quiet page that is never still (ms of quiet waiting) before it gives up: the first flight then makes its own. */
const PATIENCE = 60000;
/** How long a copy stays (ms) once it is in: long enough for its one paint to have been sent, and out again before the next goes in. */
const STAY = 400;
/** What a reader does that says they are not idle. One number is written for each; nothing else happens. */
const INPUTS = ['scroll', 'wheel', 'pointerdown', 'pointermove', 'keydown', 'touchstart', 'touchmove'];
/** A copy shows although its layer is hidden, and at a strength too low for any screen to show. */
const UNSEEN = 'visibility:visible;opacity:0.002;pointer-events:none;';

/**
 * The copies, for the layer to hold: the landing burn's fan (its real class, so its real gradient), a puff in each gradient a puff wears (frost, then
 * the fuelling vapor; the plain ones are a flat colour, which every page has painted already), the plasma in a drawing of its own, laid out as the
 * rocket's is, a flat-coloured box on a layer of its own, drawn at an angle: the browser puts such a layer on the screen with soft edges, in a way of
 * its own that the page's upright layers never needed, and the scroll that begins a flight was the first to ask for it (a still of 35 to 55 ms,
 * measured). The box is white at 1/250: a flat layer weaker than one part in 255 is not drawn at all (at 1/500 it built nothing, measured), and white
 * at that strength changes a light page by less than one level.
 *
 * Last, the fan a liftoff lights under the bells, inside a clip of its own, both in their real classes: that fan is two gradients of another kind than
 * the landing burn's, and the clip's rounded shape with its fading mask (the fan never reaches the tower) is a first paint of its own. A liftoff met
 * both in its first quarter second (one still of 0.23 to 0.27 s, measured; 0.07 to 0.09 s for the gradients alone). The mask stops 8 px in, as it
 * does under a tower. The fan is the accent at 1/250, less than half a level on a light page.
 */
export function primeCopies(doc: Document, plasma: Element, viewBox: string): HTMLElement[] {
  const fan = doc.createElement('div');
  fan.className = 'rocket__splash'; fan.style.cssText = `${UNSEEN}left:0;top:0`;
  const puffs = [FROST, VAPOR].map((look, i) => {
    const p = doc.createElement('span');
    p.className = 'rocket__puff'; p.style.cssText = `${UNSEEN}transform:translate3d(${8 + i * 12}px,16px,0)`; p.style.background = look;
    return p;
  });
  const ship = doc.createElement('div'), svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'), heat = plasma.cloneNode(true) as Element;
  ship.style.cssText = `${UNSEEN}position:absolute;left:60px;top:8px;width:18px;will-change:transform`;
  svg.setAttribute('viewBox', viewBox); svg.setAttribute('style', 'display:block;width:100%;height:auto;overflow:visible');
  // (its gradients stay the rocket's own, found by name: a second pair of the same names would be one too many; its streaks stay still)
  heat.querySelector('defs')?.remove(); heat.setAttribute('opacity', '1'); heat.setAttribute('data-live', '0'); heat.setAttribute('style', '--pl:0.6');
  svg.append(heat); ship.append(svg);
  const flat = doc.createElement('div');
  flat.style.cssText = `${UNSEEN}opacity:0.004;position:absolute;left:36px;top:30px;width:4px;height:4px;background:#fff;`
    + 'will-change:transform;transform:rotate(7deg)';
  const deck = doc.createElement('div'), bells = doc.createElement('div');
  deck.className = 'rocket__clip'; deck.style.cssText = 'visibility:visible;left:90px;top:8px;width:100px;height:18px;border-radius:9px;--fan-stop:8px';
  bells.className = 'rocket__splash'; bells.toggleAttribute('data-bells', true); bells.style.cssText = `${UNSEEN}opacity:0.004;left:0;top:0`;
  deck.append(bells);
  return [fan, ...puffs, ship, flat, deck];
}

/**
 * Makes the paints one at a time, each in a quiet moment (the tilted box with the bells' fan in its clip, then `also`: the air's two rings on its own
 * canvas, then the two puffs, then the landing burn's fan with the plasma: in the order a flight meets them), and takes each copy out again `STAY` ms
 * after it went in. Returns the way to stop early.
 *
 * A quiet moment: the page has loaded and `SETTLE` ms have gone by, the tab is seen, the reader has done nothing for `QUIET` ms (no scroll, wheel,
 * pointer, key or touch), the page's 3D is up (`up`; the browser does one thing for the page at a time, and these paints would keep the 3D's own
 * start waiting), the rocket stands still on its pad and may fly from it (`rest`) and no animation or transition that ends is running anywhere in
 * the page (one that loops for ever is not waited for: it would never end). Whatever the reader does puts the next paint off by a whole quiet
 * stretch; the one being made is finished.
 *
 * A flight that begins before the end ends it for good (`flying`): what is left is made when the flight first paints it, as it always was, and not
 * on top of that in its first seconds. In a hidden tab it holds no timer at all, and starts a new quiet stretch when the tab is seen again. Once it
 * has ended, either way, it listens to nothing and holds nothing.
 */
export function primePaints(layerEl: HTMLElement, plasmaEl: Element, up: () => boolean, also: () => void, flying: () => boolean, rest: () => boolean) {
  const doc = layerEl.ownerDocument, win = doc.defaultView!;
  const copies = primeCopies(doc, plasmaEl, plasmaEl.closest('svg')?.getAttribute('viewBox') ?? '0 0 24 40');
  const steps = [[copies[4], copies[5]], null, [copies[1], copies[2]], [copies[0], copies[3]]];
  let timer: ReturnType<typeof setTimeout> | undefined, gone: ReturnType<typeof setTimeout> | undefined, at = 0, last = 0, waited = 0, loaded = false;
  const out = () => { for (const c of copies) c.remove(); };
  const arm = (ms: number) => { clearTimeout(timer); timer = setTimeout(check, ms); };
  const touched = () => { last = Math.max(last, performance.now()); };
  const onLoad = () => { loaded = true; last = performance.now() + SETTLE - QUIET; if (doc.visibilityState === 'visible') arm(SETTLE); };
  const onSeen = () => { if (doc.visibilityState !== 'visible') clearTimeout(timer); else if (loaded) { touched(); arm(QUIET); } };
  const end = () => {
    clearTimeout(timer);
    for (const e of INPUTS) win.removeEventListener(e, touched, true);
    win.removeEventListener('load', onLoad); doc.removeEventListener('visibilitychange', onSeen);
  };
  const moving = () => !!doc.getAnimations?.().some((a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)));
  function check() {
    if (flying() || at >= steps.length) { end(); return; }
    if (doc.visibilityState !== 'visible') return;
    const idle = performance.now() - last;
    if (idle < QUIET) { arm(QUIET - idle); return; }
    if ((!up() && waited < LATEST) || !rest() || moving()) { waited += QUIET; if (waited > PATIENCE) end(); else arm(QUIET); return; }
    const step = steps[at++];
    if (step) { layerEl.append(...step); clearTimeout(gone); gone = setTimeout(out, STAY); } else also();
    last = performance.now(); arm(QUIET);
  }
  for (const e of INPUTS) win.addEventListener(e, touched, { capture: true, passive: true });
  doc.addEventListener('visibilitychange', onSeen);
  if (doc.readyState === 'complete') onLoad(); else win.addEventListener('load', onLoad, { once: true });
  return () => { end(); clearTimeout(gone); out(); };
}
