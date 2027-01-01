/**
 * The pad crew: now and then, while the full stack stands parked, a tiny figure in a hard hat walks in from the window's right edge along
 * the truck's road, stops at the booster, looks up and taps it, and walks off. A countdown or a launch sends it running; nothing waits for
 * it. Its own svg over the pad's box, moved by finite Web Animations (no frame loop), made here so none of it is in the first load.
 */
import { PAD_BOX } from '../RocketArt';
import { createCrewPlan } from '../core/extras';
import { mayLaunch } from '../core/pad';
import { orGrounded } from '../grounded';
import type { Rig } from './rig';

const SVG = 'http://www.w3.org/2000/svg';
/** The art's frame has the pad's axis at x 12 and the button's top at y 29.56; in PX one unit is a CSS px at the pad's default size. */
const PX_K = 1.697674, PX = `translate(12 29.56) scale(${PX_K})`;
/** Where it stops, PX units right of the axis: an arm's length from the booster's skirt. */
const STOP = 6.4;
/** px/s. */
const WALK = 16, RUN = 170;
const ROAD_MS = 220;
/** The wait after parking before it sets out, ms. */
const WAIT: readonly [number, number] = [3000, 6000];
const HALO = 'drop-shadow(1px 0 0 var(--paper)) drop-shadow(-1px 0 0 var(--paper)) drop-shadow(0 -1px 0 var(--paper))';

export function createCrew(r: Rig, rand: () => number = Math.random) {
  const { ship, world, seq, cnt, docEl, at, openRef, pillRef, arrivedRef, blocked } = r;
  // A motion-trace harness replays the rocket's motion with its own stepped chance: nothing here may run or draw a number under it.
  const off = '__trace' in window;
  const plan = createCrewPlan(rand);
  let timer = 0;
  type Visit = { box: HTMLSpanElement; man: SVGSVGElement; face: SVGGElement; head: SVGGElement; arm: SVGGElement; legs: SVGGElement[]; anims: Animation[]; road: Animation | null; roadEl: SVGSVGElement | null; offX: number; stopX: number; roadOff: string; running: boolean };
  let visit: Visit | null = null;

  const standing = () => {
    const s = seq.s;
    return s.booster && s.mode === 'fly' && ship.phase === 'pad' && mayLaunch(s) && s.tower === 'off' && !s.pre && !s.launchQueued && pillRef.current && arrivedRef.current;
  };
  const quiet = () => !openRef.current && !blocked() && !document.hidden && cnt.cd !== 'count' && innerWidth >= world.tune.minW;

  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element) => {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    parent.appendChild(e);
    return e;
  };
  /** The figure, facing left, its feet on the road at x 0. */
  const build = () => {
    const box = document.createElement('span');
    box.className = 'pad';
    box.setAttribute('aria-hidden', 'true');
    box.dataset.crew = '';
    const man = el('svg', { class: 'pad__part', viewBox: `${PAD_BOX.x} ${PAD_BOX.y} ${PAD_BOX.w} ${PAD_BOX.h}`, focusable: 'false' }, box);
    man.style.filter = HALO;
    const face = el('g', {}, el('g', { transform: `translate(0 -0.2) scale(0.95)` }, el('g', { transform: PX }, man)));
    const hip = el('g', { transform: 'translate(0 -2.3)' }, face);
    const legs = [-0.55, 0.55].map((x) => {
      const leg = el('g', {}, el('g', { transform: `translate(${x} 0)` }, hip));
      el('rect', { class: 'pad__ink', x: -0.45, y: 0, width: 0.9, height: 2.4, transform: `rotate(${x < 0 ? 16 : -16})` }, leg); // standing, the feet a little apart
      return leg;
    });
    el('rect', { class: 'pad__ink', x: -1, y: -4.3, width: 2, height: 2.3, rx: 0.4 }, face);
    const head = el('g', {}, el('g', { transform: 'translate(0 -4.65)' }, face));
    el('circle', { class: 'pad__ink', cx: -0.1, cy: -0.85, r: 0.85 }, head);
    el('path', { class: 'pad__ink', d: 'M-2.3 -1.2H-1.3Q-1.3 -2.7 0 -2.7Q1.3 -2.7 1.3 -1.2L1.8 -0.7H-2.3Z' }, head); // the hard hat, brim forward
    const arm = el('g', {}, el('g', { transform: 'translate(0.1 -3.9)' }, face));
    el('rect', { class: 'pad__ink', x: -0.4, y: 0, width: 0.8, height: 2.4, rx: 0.3 }, arm);
    return { box, man, face, head, arm, legs };
  };

  const stop = (v: Visit) => { for (const a of v.anims) a.cancel(); v.anims = []; };
  const remove = () => {
    if (!visit) return;
    stop(visit);
    visit.road?.cancel();
    visit.box.remove();
    visit = null;
  };
  const xAt = (x: number) => `translateX(${x.toFixed(2)}px)`;
  /** One step of the visit: `then` runs when it has played (never after a cancel). */
  const move = (v: Visit, target: Element, frames: Keyframe[], opts: KeyframeAnimationOptions, then?: () => void) => {
    const a = target.animate(frames, { fill: 'forwards', ...opts });
    v.anims.push(a);
    if (then) a.onfinish = () => { if (visit === v) then(); };
    return a;
  };
  /** Legs swinging for `ms`, at `cycle` ms a stride pair. */
  const stride = (v: Visit, ms: number, cycle: number, swing: number) => v.legs.forEach((leg, k) => {
    const s = k ? -swing : swing;
    move(v, leg, [{ transform: `rotate(${s}deg)` }, { transform: `rotate(${-s}deg)` }, { transform: `rotate(${s}deg)` }], { duration: cycle, iterations: Math.max(1, ms / cycle), fill: 'none' });
  });
  const faceRight = (v: Visit) => v.face.setAttribute('transform', 'scale(-1 1)');
  const road = (v: Visit, out: boolean, ms: number, then?: () => void) => {
    if (!v.roadEl) { then?.(); return; }
    const hidden = { transform: v.roadOff, opacity: 1 }, there = { transform: 'translate(0%, 0%)', opacity: 1 };
    const was = v.road;
    v.road = v.roadEl.animate(out ? [hidden, there] : [there, hidden], { duration: ms, fill: 'forwards', easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
    was?.cancel();
    if (then) v.road.onfinish = () => { if (visit === v) then(); };
  };

  const walkOut = (v: Visit) => {
    faceRight(v);
    const ms = ((v.offX - v.stopX) / WALK) * 1000;
    stride(v, ms, 420, 28);
    move(v, v.man, [{ transform: xAt(v.stopX) }, { transform: xAt(v.offX) }], { duration: ms, easing: 'linear' }, () => road(v, false, ROAD_MS, remove));
  };
  const inspect = (v: Visit) => {
    // Up goes the head, two taps on the hull, one more look, and off.
    move(v, v.head, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(32deg)', offset: 0.1 }, { transform: 'rotate(32deg)', offset: 0.9 }, { transform: 'rotate(0deg)' }], { duration: 2400, fill: 'none' }, () => walkOut(v));
    move(v, v.arm, [0, 92, 62, 92, 62, 92, 0].map((d, i) => ({ transform: `rotate(${d}deg)`, offset: [0, 0.22, 0.38, 0.52, 0.68, 0.82, 1][i] })), { duration: 1000, delay: 700, fill: 'none' });
  };

  /** Set out now; false where there is no pad to walk on. */
  const start = () => {
    const glyph = document.querySelector<HTMLElement>(at.current.glyph), pill = document.querySelector(at.current.pill);
    const deck = pill?.querySelector<SVGSVGElement>('[data-pad="deck"]') ?? null;
    if (visit || !glyph || !deck || !glyph.animate) return false;
    const box = glyph.getBoundingClientRect();
    const scale = world.tune.padScale, u = ((glyph.offsetHeight || 20) / 29.2) * scale, k = u * PX_K;
    const room = docEl.clientWidth - (box.left + box.width / 2);
    const offX = room + 4, stopX = STOP * k;
    if (offX <= stopX + 4) return false;
    const parts = build();
    glyph.appendChild(parts.box);
    const v: Visit = { ...parts, anims: [], road: null, roadEl: deck, offX, stopX, roadOff: `translate(${((((room + 18) / u) / PAD_BOX.w) * 100).toFixed(3)}%, 0%)`, running: false };
    visit = v;
    road(v, true, ROAD_MS);
    const ms = ((offX - stopX) / WALK) * 1000;
    stride(v, ms, 420, 28);
    move(v, v.man, [{ transform: xAt(offX) }, { transform: xAt(stopX) }], { duration: ms, easing: 'linear' }, () => inspect(v));
    return true;
  };

  /** Something is starting: from wherever it is, out of the way, fast. */
  const flee = () => {
    const v = visit;
    if (!v || v.running) return;
    v.running = true;
    const x = new DOMMatrix(getComputedStyle(v.man).transform).m41;
    stop(v);
    faceRight(v);
    const ms = (Math.max(0, v.offX - x) / RUN) * 1000;
    stride(v, ms, 170, 48);
    move(v, v.arm, [{ transform: 'rotate(-130deg)' }, { transform: 'rotate(-60deg)' }, { transform: 'rotate(-130deg)' }], { duration: 170, iterations: Math.max(1, ms / 170), fill: 'none' });
    move(v, v.man, [{ transform: xAt(x) }, { transform: xAt(v.offX) }], { duration: ms, easing: 'linear' }, () => road(v, false, 160, remove));
  };

  const arm = () => {
    if (timer || plan.spent || document.hidden) return;
    timer = window.setTimeout(() => {
      timer = 0;
      if (!standing()) return;
      // (not now: asked again later, but not in a hidden tab or where motion is off: nothing ticks there, and `seen` asks again when that ends)
      if (!quiet()) { if (!document.hidden && !blocked()) arm(); return; }
      r.page.readTune(); // the loop may have been still since the slider moved
      if (plan.take(world.tune.crew)) start();
    }, WAIT[0] + rand() * (WAIT[1] - WAIT[0]));
  };
  /** After anything that may have parked the ship or called it away. */
  const sync = () => {
    if (off) return;
    const s = seq.s;
    if (s.ship !== 'pad' || !s.stacked) plan.leave();
    // The truck needs its road, and a changed mode redraws the pad: gone at once.
    if (s.work || s.mode !== 'fly') remove();
    if (!standing()) { clearTimeout(timer); timer = 0; flee(); return; }
    if (!visit) arm();
  };
  /** Each frame the flight does run: the countdown starts without a word from the pad. */
  const frame = () => { if (visit && cnt.cd === 'count') flee(); };

  const unwatch = off ? () => {} : seq.watch(sync);
  /** The tab is seen again, or motion is allowed again: the wait for the next visit starts over. In a hidden tab the visit goes and no timer is kept. */
  const seen = () => { if (!off && !visit && !document.hidden && !blocked() && standing()) arm(); };
  const hidden = () => { if (document.hidden) { remove(); clearTimeout(timer); timer = 0; } else seen(); };
  const reduced = orGrounded(matchMedia('(prefers-reduced-motion: reduce)'));
  const still = () => { remove(); seen(); };
  document.addEventListener('visibilitychange', hidden);
  reduced.addEventListener('change', still);
  addEventListener('resize', remove);
  // Debug hook for checks: `next dev` only. `go()` sends one out now, whatever the slider and the spell say.
  const dbg = window as unknown as { __crew?: unknown };
  if (process.env.NODE_ENV !== 'production') dbg.__crew = { go: () => standing() && start(), out: () => !!visit };

  const dispose = () => {
    unwatch();
    clearTimeout(timer);
    remove();
    document.removeEventListener('visibilitychange', hidden);
    reduced.removeEventListener('change', still);
    removeEventListener('resize', remove);
    delete dbg.__crew;
  };
  return { sync, frame, reset: remove, dispose };
}
