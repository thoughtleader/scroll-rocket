/**
 * The booster cam: with the pointer near the falling booster, a porthole opens beside it with the view from a camera on the booster
 * looking down past its engines: the pill and the tower's arms rushing up, the burn at the edge, then the catch. It is a
 * drawing scaled from the booster's own scripted path, not a picture of the page. Nothing is made until it opens, it takes no pointer,
 * and it never covers the booster or the page's text.
 */
import { scrollTarget } from '../ScrollTarget';
import { type BoosterPath, type BoosterState, REACH } from '../core/boosterPath';
import { clamp, smooth } from '../core/math';
import type { Rig } from './rig';

/** px: the porthole (the smaller one where the big one has no room), its gap from the booster, how near the pointer opens it. */
const SIZES = [88, 64] as const, GAP = 8, NEAR = 60;
/** It does not open this far into the way home (it would only blink); after the catch it stays this long, ms. */
const LAST = 0.85, HOLD = 450;
/** The camera: the height (px) at which the arms look half their size, and how much farther down the ground is than the arms. */
const F = 100, DEPTH = 30;
/** Where straight down is in the view (its middle is 0, 0; 88 across). */
const NADIR = 8;

export type Box = { l: number; t: number; r: number; b: number };
type Side = -1 | 1;

/** The porthole's place for a booster there: clear of its farthest corner on that side, level with it as far as the view allows. */
export function camSpot(b: Pick<BoosterState, 'x' | 'y' | 'u'>, view: Box, size: number, side: Side): Box {
  const off = REACH * b.u + GAP;
  const l = side < 0 ? b.x - off - size : b.x + off;
  const t = clamp(b.y - size / 2, view.t, Math.max(view.t, view.b - size));
  return { l, t, r: l + size, b: t + size };
}
/** Inside the rocket's strip and off the text. `text` is in page coordinates, `scroll` the page's scroll now. */
export const camFits = (s: Box, view: Box, text: readonly Box[], scroll = 0) =>
  s.l >= view.l && s.r <= view.r && !text.some((o) => s.l < o.r && s.r > o.l && s.t + scroll < o.b && s.b + scroll > o.t);
/** The size and side it can keep for the rest of the way, from `p` on (null: none, it stays shut). */
export function camRoom(path: Pick<BoosterPath, 'at'>, p: number, view: Box, text: readonly Box[], scroll = 0) {
  const way = Array.from({ length: 25 }, (_, i) => path.at(p + ((1 - p) * i) / 24));
  for (const size of SIZES) for (const side of [-1, 1] as const) {
    if (way.every((b) => camFits(camSpot(b, view, size, side), view, text, scroll))) return { size, side };
  }
  return null;
}

/** What the camera sees from `b` on a way that ends at `end`: the ground's and the arms' sizes, their shift and turn, how open the arms are (deg). */
export function camScene(b: Pick<BoosterState, 'x' | 'y' | 'a'>, end: { x: number; y: number }, p: number) {
  const h = Math.max(0, end.y - b.y), arms = F / (F + h);
  return {
    ground: F / (F + h + DEPTH), arms,
    dx: clamp((end.x - b.x) * arms + Math.sin((b.a * Math.PI) / 180) * 30, -30, 30),
    turn: clamp(-b.a * 0.45, -40, 40),
    open: 26 * (1 - smooth(clamp((p - 0.92) / 0.08, 0, 1))),
  };
}

const INK = 'stroke:var(--ink);vector-effect:non-scaling-stroke';
const PAPER = `fill:var(--paper);${INK}`;
const bell = (x: number) => `<path d="M${x - 2.6} -25h5.2l1.8 7h-8.8z" style="fill:var(--ink)"/>`;
/** One arm. Its lines shrink with distance (unlike the ground's hairlines), so that far off it does not blot out the button under it. */
const bar = (y: number, k: string) => `<g data-cam="${k}"><path d="M12 ${y}H-19" style="stroke:var(--paper);stroke-width:5.5;stroke-linecap:round"/><path d="M12 ${y}H-19" style="stroke:var(--ink);stroke-width:3;stroke-linecap:round"/></g>`;
const DRAWING = `<svg viewBox="-44 -44 88 88" focusable="false" style="display:block;overflow:visible">
<clipPath id="rocket-cam-view"><circle r="37"/></clipPath>
<circle r="43.4" style="fill:var(--paper);stroke:var(--ink);stroke-width:0.9"/>
<g clip-path="url(#rocket-cam-view)">
<g data-cam="ground">
<path d="M42 -7H220M42 7H220" style="${INK};stroke-width:1"/><path d="M46 0H220" style="${INK};stroke-width:1;stroke-dasharray:4 4"/>
<rect x="-20" y="-15" width="68" height="30" rx="15" style="${PAPER};stroke-width:1.6"/>
<text data-cam="label" x="22" y="3.5" style="fill:var(--ink);font:600 10px/1 system-ui,sans-serif"></text>
<circle r="7" style="fill:none;${INK};stroke-width:1"/><circle r="1.6" style="fill:var(--ink)"/>
<path d="M11 -5h10v10h-10zM11 -5l10 10M21 -5l-10 10" style="fill:none;${INK};stroke-width:1"/>
</g>
<g data-cam="arms">
${bar(-9, 'armA')}${bar(9, 'armB')}
<path d="M12 -11V11" style="stroke:var(--ink);stroke-width:3.6;stroke-linecap:round"/><circle cx="14.5" r="1.8" style="fill:var(--accent)"/>
</g>
<g data-cam="flame" opacity="0"><path d="M-9 0Q-7 9 0 21Q7 9 9 0Z" style="fill:var(--accent)"/><path d="M-4.5 0Q-3.5 5 0 12Q3.5 5 4.5 0Z" style="fill:color-mix(in oklab,var(--accent) 30%,var(--paper))"/></g>
<path d="M-19 -44H19L12 -25H-12Z" style="${PAPER};stroke-width:1.2"/><path d="M-6 -44L-4 -25M6 -44L4 -25" style="${INK};stroke-width:0.8"/>
<path d="M-25 -34h9v7h-9zM-20.5 -34v7M-25 -30.5h9M25 -34h-9v7h9zM20.5 -34v7M25 -30.5h-9" style="${PAPER};stroke-width:0.9"/>
${bell(-7.5)}${bell(7.5)}${bell(0)}
</g>
<circle r="37.4" style="fill:none;stroke:var(--ink);stroke-width:1.2"/>
<path d="M-28.6 -28.6h0.01M28.6 -28.6h0.01M-28.6 28.6h0.01M28.6 28.6h0.01" style="stroke:var(--ink);stroke-width:2.2;stroke-linecap:round"/>
</svg>`;

/** Inside something pinned to the window (a toolbar, a floating button): it does not scroll with the page's text. */
const pinned = (el: Element) => {
  for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true;
  return false;
};
/** The boxes of text node `n` that reach right of `left`, in page coordinates, onto `out`. With `band`, only those in it; with `own`, not what is pinned to the window. */
const read = (n: Node, left: number, pill: string, range: Range, out: Box[], band: { t: number; b: number } | undefined, own: boolean) => {
  const el = n.parentElement;
  if (!el || !n.textContent?.trim() || el.closest(`.rocket-layer, ${pill}, script, style`) || el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return;
  range.selectNodeContents(n);
  // (whether it is pinned is the same for all of a node's boxes: asked once, and only for a box that would count)
  let fixed: boolean | undefined;
  for (const q of range.getClientRects()) {
    if (q.width <= 1 || q.right <= left) continue;
    const box = { l: q.left, t: q.top + scrollY, r: q.right, b: q.bottom + scrollY };
    if ((band && (box.b <= band.t || box.t >= band.b)) || (own && (fixed ??= pinned(el)))) continue;
    out.push(box);
  }
};
/**
 * The page's text that reaches right of `left`, in page coordinates. Read once as the porthole opens. With `band` (page y from `t` to `b`) only
 * the page's own text in that band: what is pinned to the window is left out.
 */
export function textRight(left: number, pill: string, band?: { t: number; b: number }): Box[] {
  const out: Box[] = [], range = document.createRange(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) read(n, left, pill, range, out, band, !!band);
  return out;
}

/** The longest one slice of `textScan` reads for, ms. */
const SLICE_MS = 3;
export type TextScan = { readonly boxes: Box[]; readonly done: boolean; stop(): void };
/**
 * The page's own text that reaches right of `left` (page coordinates; what is pinned to the window is left out), read a few milliseconds at a time
 * in the browser's idle time, so that no frame waits for it. `boxes` is whole once `done`.
 */
export function textScan(left: number, pill: string): TextScan {
  const boxes: Box[] = [], range = document.createRange(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let done = false, stopped = false;
  const later = (f: () => void) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(f, { timeout: 250 }); else setTimeout(f, 30); };
  const slice = () => {
    if (stopped) return;
    const until = performance.now() + SLICE_MS;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      read(n, left, pill, range, boxes, undefined, true);
      if (performance.now() >= until) { later(slice); return; }
    }
    done = true;
  };
  later(slice);
  return { boxes, get done() { return done; }, stop() { stopped = true; } };
}

export function createBoosterCam(r: Rig) {
  const { world, mind, docEl } = r;
  let el: HTMLDivElement | null = null;
  let part: Record<'ground' | 'arms' | 'armA' | 'armB' | 'flame', Element>;
  /** What it is showing, while it follows a booster: that way home's clock, its size and side, the text to keep off. */
  let on: null | { clock: object; size: number; side: Side; text: Box[] } = null;
  /** The way home it has already had its one go at. */
  let tried: object | null = null;

  const snap = () => { el?.remove(); el = null; on = null; };
  const shut = (delay = 0) => {
    const mine = el;
    on = null;
    if (!mine) return;
    const a = mine.firstElementChild!.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.6)' }], { duration: 160, delay, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
    a.onfinish = () => { if (el === mine) snap(); };
  };
  const view = (): Box => ({ l: scrollTarget.glLeft, r: docEl.clientWidth, t: 4, b: world.dims.pill.ok ? world.dims.pill.t - 6 : innerHeight - 4 });

  const build = (size: number, side: Side) => {
    snap();
    el = document.createElement('div');
    el.className = 'rocket-cam';
    el.style.cssText = `position:absolute;left:0;top:0;width:${size}px;height:${size}px;visibility:visible;pointer-events:none`;
    const lens = el.appendChild(document.createElement('div'));
    lens.innerHTML = DRAWING;
    lens.style.transformOrigin = side < 0 ? '100% 50%' : '0% 50%';
    const svg = lens.firstElementChild!;
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    const q = (k: string) => svg.querySelector(`[data-cam="${k}"]`)!;
    q('label').textContent = r.at.current.label ?? '';
    part = { ground: q('ground'), arms: q('arms'), armA: q('armA'), armB: q('armB'), flame: q('flame') };
    r.els.layerEl.appendChild(el);
    lens.animate([{ opacity: 0, transform: 'scale(0.5)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.3, 1.3, 0.5, 1)' });
  };

  const draw = (t: number, b: BoosterState, end: BoosterState, p: number, box: Box) => {
    const s = camScene(b, end, p), at = `translate(${s.dx.toFixed(2)} ${NADIR}) rotate(${s.turn.toFixed(2)})`;
    el!.style.transform = `translate3d(${box.l.toFixed(1)}px, ${box.t.toFixed(1)}px, 0)`;
    part.ground.setAttribute('transform', `${at} scale(${s.ground.toFixed(4)})`);
    part.arms.setAttribute('transform', `${at} scale(${s.arms.toFixed(4)})`);
    part.armA.setAttribute('transform', `rotate(${s.open.toFixed(1)} 12 -9)`);
    part.armB.setAttribute('transform', `rotate(${(-s.open).toFixed(1)} 12 9)`);
    const lit = b.throttle * (0.9 + 0.1 * Math.sin(t / 23));
    part.flame.setAttribute('transform', `translate(0 -18) scale(${(0.6 + 0.5 * b.spread).toFixed(3)} ${Math.max(0.001, lit * 1.15).toFixed(3)})`);
    part.flame.setAttribute('opacity', Math.min(1, b.throttle * 2.5).toFixed(2));
  };

  /** Each frame the booster flies home on its own. */
  const show = (t: number, b: BoosterState, path: BoosterPath, clock: { readonly p: number }) => {
    // Off by its slider, under reduced motion, and while a motion-trace harness drives the page (it sets window.__trace).
    if (world.tune.cam < 0.5 || r.blocked() || '__trace' in window) { if (el) snap(); return; }
    const p = clock.p;
    if (on?.clock !== clock) {
      const m = mind.mouse;
      if (tried === clock || p > LAST || !m || Math.hypot(m.x - b.x, m.y - b.y) > NEAR) return;
      tried = clock;
      const text = textRight(scrollTarget.glLeft, r.at.current.pill), room = camRoom(path, p, view(), text, scrollY);
      if (!room) return;
      build(room.size, room.side);
      on = { clock, text, ...room };
    }
    const v = view(), box = camSpot(b, v, on.size, on.side);
    // The page scrolled its text under it: give way.
    if (!camFits(box, v, on.text, scrollY)) { shut(); return; }
    draw(t, b, path.at(1), p, box);
  };
  /** The arms have it: show that, hold a moment, close. */
  const caught = (path: BoosterPath) => {
    if (!on) return;
    const end = path.at(1);
    draw(0, end, end, 1, camSpot(end, view(), on.size, on.side));
    shut(HOLD);
  };
  return { show, caught, snap };
}
