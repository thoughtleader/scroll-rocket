/**
 * Section cues (experimental: the names may still change). A host marks a heading or a section with `data-rocket-cue="salute"` (any name `cue` takes). When
 * the reader reaches it the moment `section` is told, and the flight is asked for the act, once for each in a page load (core/asks `keptAsks` has the rules
 * of the asking; it goes through the same cues as the ref's, so every rule about clear views and quiet time holds). An empty value marks a section that asks
 * for nothing. Kept in memory only.
 *
 * It has an observer of its own, not the section marks' (those read no heading where they are tuned off). The page is also watched for such elements being
 * added, removed or renamed (a route whose words arrive after its path), so the ones watched are the ones in the page now; that watch works only when the page
 * changes. A page with no such element has nothing but that watch, and two listeners for the motion setting and the tab: no timer. Nothing here runs by the
 * frame. The one timer asks a refused act again: it is held only in orbit, in a visible window, with the attributes not ignored, and for so many refusals
 * (core/asks `again`).
 */
import { keptAsks } from '../core/asks';
import { ROCKET_CUES, type RocketCue, type RocketEventName, type RocketPhase } from './rig';

const ASK = 'data-rocket-cue';
const MARKED = `[${ASK}]`;
/** The attributes that say what a marked element asks for, or what it is called (`sectionName`). */
const NAMING = [ASK, 'data-rocket-mark', 'aria-label', 'id'];
const HEADINGS = 'h1, h2, h3, h4, h5, h6';
/**
 * A section is reached once its top has come above the lowest quarter of the window. The root is taken far up past the window's top, so a section that has
 * been passed stays in it: a jump down the page (a link, a drag of the planet) cannot step over the one the reader lands in.
 */
const ROOT = '1000000px 0px -25% 0px';
/** How long after a refusal in orbit a kept ask is made again, ms (core/asks AGAIN_MOST says how many times). */
export const AGAIN_MS = 1000;
/** The sections this page load has asked for. Held by the module, so a rocket that mounts again does not ask again. */
const asked = new Set<string>();
/**
 * What is known of a marked element: its cue and name (`sig`), the page it came with and, once it has one, the key it is asked under. An element that stays
 * through a change of page with the same cue and name is the same section (words still on their way, or a part of the layout), not one of the new page's.
 */
const known = new WeakMap<Element, { sig: string; page: string; key?: string }>();

/** What a marked element is called: its `data-rocket-mark`, a heading's words (a section's first heading), or its label or id. */
export const sectionName = (el: Element) =>
  (el.getAttribute('data-rocket-mark') || (el.matches(HEADINGS) ? el : el.querySelector(HEADINGS))?.textContent || el.getAttribute('aria-label') || el.id)
    .replace(/\s+/g, ' ').trim().slice(0, 80);

const sigOf = (el: Element) => `${el.getAttribute(ASK) ?? ''}\n${sectionName(el)}`;
/** The element as it is now: one with another cue or name than was known of it counts as one of the page `here`. */
const record = (el: Element, here: string) => {
  const sig = sigOf(el);
  let r = known.get(el);
  if (r?.sig !== sig) known.set(el, (r = { sig, page: here }));
  return r;
};
/** Whether a node that was added or removed is, or holds, a marked element. */
const holds = (n: Node) => n.nodeType === 1 && ((n as Element).matches(MARKED) || !!(n as Element).querySelector(MARKED));

export function createSections(o: {
  /** The attributes are ignored and the page is not watched: motion reduced, grounded, or a screen the rocket never flies on. */
  off: () => boolean;
  /** Switched off (`--rocket-section-cues: 0`), read as it stands now: the elements stay watched, but nothing is told, asked or kept. */
  switchedOff: () => boolean;
  /** The page the reader is on (`<Rocket pathname>`). */
  page: () => string;
  ask: (cue: RocketCue) => boolean;
  /** Tell the host of the section the reader has reached. */
  tell: (name: string) => void;
}) {
  const kept = keptAsks(), inside = new Set<Element>();
  let io: IntersectionObserver | null = null, list: Element[] = [], sigs: string[] = [], page = '', current = '', live = true;
  /** The observer has reported since it was made; the switch was off when last looked at. */
  let heard = false, muted = false;
  let timer: ReturnType<typeof setTimeout> | undefined, motion: MediaQueryList | null = null;
  let words: MutationObserver | null = null, root: MutationObserver | null = null;
  const hush = () => { kept.drop(); clearTimeout(timer); };
  /** No element is watched. */
  const unwatch = () => {
    io?.disconnect();
    io = null; list = []; sigs = []; inside.clear(); heard = false; hush();
  };
  /** Nor is the page, for ones added later: the attributes are ignored. */
  const stop = () => {
    unwatch();
    words?.disconnect(); root?.disconnect();
    words = root = null;
  };
  const switched = () => {
    muted = o.switchedOff();
    if (muted) hush();
    return muted;
  };
  const pass = () => {
    clearTimeout(timer);
    if (!live || document.hidden) return;
    if (o.off()) return stop();
    if (switched()) return;
    kept.pass(o.ask);
    if (kept.again()) timer = setTimeout(pass, AGAIN_MS);
  };
  // A hidden tab holds no timer. Back in sight, what is kept is asked for again.
  const shown = () => {
    if (document.hidden) clearTimeout(timer);
    else if (kept.waiting()) pass();
  };
  /** The key the element in place `i` of the list is asked under: its page, its cue and name, and which of those so called it is. */
  const keyOf = (i: number) => {
    const r = record(list[i]!, o.page());
    return (r.key ??= [r.page, r.sig, list.slice(0, i).filter((x) => sigOf(x) === r.sig).length].join('\n'));
  };
  // The section the reader is in is the last, as the page is written, of those at or above the line. Only that one is reached: one jumped over is not.
  const read = () => {
    if (o.off()) return stop();
    if (switched()) return;
    let i = list.length - 1;
    while (i >= 0 && !inside.has(list[i]!)) i--;
    if (i < 0) { current = ''; return; }
    const key = keyOf(i);
    if (key === current) return;
    current = key;
    const el = list[i]!, value = el.getAttribute(ASK) ?? '';
    const cue = !asked.has(key) && (ROCKET_CUES as readonly string[]).includes(value) ? (value as RocketCue) : null;
    asked.add(key);
    o.tell(sectionName(el));
    kept.reach(i, cue, key);
    pass();
  };
  const seen = (entries: IntersectionObserverEntry[]) => {
    for (const e of entries) if (e.isIntersecting) inside.add(e.target); else inside.delete(e.target);
    heard = true;
    read();
  };
  /** Switched back on: the section the reader is in is taken at once. */
  const wake = () => { if (muted && heard && !o.switchedOff()) read(); };
  // The page has changed. Only a marked element that has come or gone counts, and one that stayed through a change of page and is now called something else
  // (a router that reuses its elements and brings the words late). A name that changes on its own page is read when the element is next reached, as before.
  const changed = (records: MutationRecord[]) => {
    const here = o.page();
    const counts = (r: MutationRecord) => {
      if (r.attributeName === ASK) return true;
      const within = (r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement)?.closest(MARKED);
      const was = within && known.get(within);
      if (was && was.page !== here && was.sig !== sigOf(within)) return true;
      return r.type === 'childList' && (Array.from(r.addedNodes).some(holds) || Array.from(r.removedNodes).some(holds));
    };
    if (records.some(counts)) look();
  };
  const watch = () => {
    if (words || typeof MutationObserver !== 'function') return;
    words = new MutationObserver(changed);
    words.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: NAMING });
    // (the switch is a property of the root's: a style or a class set there, as the demo's dock does, can turn it back on)
    root = new MutationObserver(wake);
    root.observe(document.documentElement, { attributes: true });
  };
  /** Find the marked elements: at the start, on a change of page or of what is marked, and when the flight lifts off or settles into its orbit. */
  const look = () => {
    if (!live) return;
    const here = o.page();
    if (here !== page) kept.drop();
    page = here;
    if (!motion) {
      motion = matchMedia('(prefers-reduced-motion: reduce)');
      motion.addEventListener?.('change', look);
      document.addEventListener('visibilitychange', shown);
    }
    if (o.off()) return stop();
    watch();
    const found = Array.from(document.querySelectorAll(MARKED));
    // (with none in the page the reader is in none: back at the one left, it is told again)
    if (!found.length || typeof IntersectionObserver !== 'function') { current = ''; return unwatch(); }
    if (io && found.length === list.length && found.every((el, i) => el === list[i] && record(el, here).sig === sigs[i])) return;
    io?.disconnect();
    inside.clear();
    heard = false;
    list = found;
    sigs = found.map((el) => record(el, here).sig);
    // (what is kept keeps its element's new place; an ask whose element has left the page goes with it)
    kept.place((key) => list.findIndex((_, i) => keyOf(i) === key));
    io = new IntersectionObserver(seen, { rootMargin: ROOT });
    for (const el of list) io.observe(el);
  };
  return {
    look,
    /** A moment of the flight's. It is told from inside a frame: what follows from it is done just after. */
    told(name: RocketEventName | null, phase: RocketPhase) {
      if (name === 'section') return;
      kept.told(name, phase);
      if (!kept.again()) clearTimeout(timer); // (out of orbit, or nothing kept: no timer from this moment on)
      const again = name === 'liftoff' || name === 'orbit';
      if (again || muted || kept.waiting()) queueMicrotask(() => { if (again) look(); wake(); if (kept.waiting()) pass(); });
    },
    dispose() {
      live = false;
      stop();
      motion?.removeEventListener?.('change', look);
      if (motion) document.removeEventListener('visibilitychange', shown);
    },
  };
}
