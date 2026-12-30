/**
 * The bullseye: over a moon the native cursor is hidden and this ~24 px target is drawn in its place: thin ink rings, an accent-tinted inner
 * ring, a centre dot. It eases in (scale 0.8 -> 1 and a fade, ~120 ms), sits between the pointer and the moon's projected centre ("locks on" with a slight pull)
 * and follows the moon as it orbits (ScrollTarget calls `show` every frame while a moon is aimed at). Off the moon the native cursor comes straight back.
 *
 * Fallback: if the overlay cannot be made the page gets a custom SVG cursor (hotspot 12 12, then `crosshair`). Reduced motion: no ease and no pull, a static
 * bullseye. Mouse only (ScrollTarget only aims for pointerType "mouse"). The hiding rule is injected here, so no stylesheet has to know about it.
 */
export const AIM_ATTR = 'data-moon-aim';
const SIZE = 24, PULL = 0.6, EASE_MS = 120;

const RINGS = `<circle cx="12" cy="12" r="11" fill="none" stroke="var(--ink, #1a1a1a)" stroke-width="1" opacity="0.55"/>`
  + `<circle cx="12" cy="12" r="7" fill="none" stroke="var(--accent, #d60029)" stroke-width="1.25" opacity="0.9"/>`
  + `<circle cx="12" cy="12" r="3.2" fill="none" stroke="var(--ink, #1a1a1a)" stroke-width="0.8" opacity="0.5"/>`
  + `<circle cx="12" cy="12" r="1.3" fill="var(--ink, #1a1a1a)"/>`;
const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="none" stroke="#1a1a1a" stroke-opacity=".6"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#d60029"/><circle cx="12" cy="12" r="1.4" fill="#1a1a1a"/></svg>`;

export type MoonCursor = {
  /** Aim: the pointer and the moon's projected centre (window px). `lock` is 0 as it first catches and eases to 1. Call every frame while aimed. */
  show(px: number, py: number, mx: number, my: number, lock: number): void;
  hide(): void;
  /** True when the overlay exists (false: the fallback cursor is in use). */
  readonly overlay: boolean;
  dispose(): void;
};

export function createMoonCursor(reduced: () => boolean): MoonCursor {
  const html = document.documentElement;
  const style = document.createElement('style');
  let el: HTMLDivElement | null = null, inner: HTMLDivElement | null = null;
  try {
    el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `position:fixed;left:0;top:0;width:${SIZE}px;height:${SIZE}px;margin:${-SIZE / 2}px 0 0 ${-SIZE / 2}px;pointer-events:none;z-index:950;will-change:transform;visibility:hidden`;
    inner = document.createElement('div');
    inner.style.cssText = `width:100%;height:100%;opacity:0;transform:scale(0.8);transition:opacity ${EASE_MS}ms ease-out,transform ${EASE_MS}ms cubic-bezier(0.2,0.8,0.2,1)`;
    inner.innerHTML = `<svg viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}" style="display:block;overflow:visible">${RINGS}</svg>`;
    el.appendChild(inner);
    document.body.appendChild(el);
  } catch { el?.remove(); el = inner = null; }
  const url = `url("data:image/svg+xml;utf8,${encodeURIComponent(FALLBACK_SVG)}") 12 12, crosshair`;
  style.textContent = el
    ? `html[${AIM_ATTR}], html[${AIM_ATTR}] * { cursor: none !important; }`
    : `html[${AIM_ATTR}], html[${AIM_ATTR}] * { cursor: ${url} !important; }`;
  document.head.appendChild(style);
  let on = false;
  return {
    overlay: !!el,
    show(px, py, mx, my, lock) {
      if (!on) { on = true; html.setAttribute(AIM_ATTR, ''); }
      if (!el || !inner) return;
      const still = reduced();
      const k = still ? PULL : PULL * lock;
      el.style.transform = `translate3d(${(px + (mx - px) * k).toFixed(2)}px, ${(py + (my - py) * k).toFixed(2)}px, 0)`;
      el.style.visibility = 'visible';
      inner.style.transition = still ? 'none' : `opacity ${EASE_MS}ms ease-out, transform ${EASE_MS}ms cubic-bezier(0.2,0.8,0.2,1)`;
      inner.style.opacity = '1';
      inner.style.transform = 'scale(1)';
    },
    hide() {
      if (!on) return;
      on = false;
      html.removeAttribute(AIM_ATTR);
      if (!el || !inner) return;
      inner.style.transition = 'none';
      inner.style.opacity = '0';
      inner.style.transform = 'scale(0.8)';
      el.style.visibility = 'hidden';
    },
    dispose() { on = false; html.removeAttribute(AIM_ATTR); el?.remove(); style.remove(); },
  };
}
