/**
 * Where the page's headings lie, for the section marks (ScrollTarget lays them out; the rule for the dashes is core/marks). A heading's place is where it
 * lies in the flow of the page, however far the page is scrolled when it is read:
 * - one in a fixed box (a drawer, a side menu, a dialog) is not on the page at all, and is left out;
 * - a sticky one, or one in a sticky box, is read where it lies unstuck, not where it is held now. The browser only gives the held place, so each such box is
 *   put in the flow for the one read (`position: relative` with no offsets, which leaves its room and what is placed against it as they were) and what it
 *   had inline for those five properties is put back before the function returns: nothing of it is ever painted. Only through the element's `style` object,
 *   never by writing a `style` attribute, which a page with a strict content security policy refuses.
 * Called when the page is measured, never in the frame. A page with no sticky heading pays one `position` read for each heading and each box above it.
 */
import { MARKS_READ, thinMarks } from './core/marks';

export type MarkRead = { el: Element; at: number };
const FLOW = 0, STUCK = 1, FIXED = 2;
/** What holds a sticky box where it is: these are set aside for the read. */
const HOLDS = ['position', 'top', 'right', 'bottom', 'left'] as const;

/** The places (px from the top of the page, in order) of the headings in `found`, with the page scrolled `scrollTop` px; `root` is the document's element. */
export function readMarks(found: readonly Element[], scrollTop: number, root: Element): MarkRead[] {
  const lies = new Map<Element, number>(), stuck: HTMLElement[] = [], kept: Element[] = [], out: MarkRead[] = [];
  /** How `n` lies: in the flow, held by a sticky box (itself or one it is in), or in a fixed one. Each box is read once. */
  const lie = (n: Element | null): number => {
    if (!n || n === root) return FLOW;
    let k = lies.get(n);
    if (k === undefined) {
      const pos = getComputedStyle(n).position;
      k = pos === 'fixed' ? FIXED : Math.max(pos === 'sticky' ? STUCK : FLOW, lie(n.parentElement));
      if (pos === 'sticky' && k < FIXED) stuck.push(n as HTMLElement);
      lies.set(n, k);
    }
    return k;
  };
  for (const i of thinMarks(found.length, MARKS_READ)) if (lie(found[i]!) < FIXED) kept.push(found[i]!);
  // (what each had inline, value and priority for each of the five, and whether it had a `style` attribute at all)
  const had = stuck.map((n) => n.hasAttribute('style')), was: string[] = [];
  for (const n of stuck) for (const p of HOLDS) { was.push(n.style.getPropertyValue(p), n.style.getPropertyPriority(p)); n.style.setProperty(p, p === 'position' ? 'relative' : 'auto', 'important'); }
  try {
    for (const el of kept) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 && b.height === 0) continue; // not on the page (display: none)
      // (the heading's own scroll-margin-top is where a jump to it stops: that is its place)
      out.push({ el, at: Math.max(0, b.top + scrollTop - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0)) });
    }
  } finally {
    for (let i = 0, k = 0; i < stuck.length; i++) {
      const n = stuck[i]!;
      for (const p of HOLDS) { const v = was[k++], pr = was[k++]; if (v) n.style.setProperty(p, v, pr); else n.style.removeProperty(p); }
      // (one that had no `style` attribute is left with none. A browser leaves an empty one behind an inline style that was emptied, and removing the
      // attribute only takes it away once the inline style has been written into it, which reading it does.)
      if (!had[i]) { n.getAttribute('style'); n.removeAttribute('style'); }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
