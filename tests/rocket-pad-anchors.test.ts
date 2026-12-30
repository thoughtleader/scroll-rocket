// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPadStage } from '@thoughtleader/scroll-rocket/pad';

/** The pad's stage finds the host's boxes by the selectors it is handed: no class name of the host's is written in the package. */
describe('pad stage anchors', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stand = (ship: string) => {
    // A wide window with a mouse and no reduced motion: the pad is in 'fly' mode.
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: !q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
    document.body.innerHTML = '<button class="my-pill"><span class="my-glyph"><span class="my-ship"></span></span></button>';
    const stage = createPadStage(document.querySelector<HTMLElement>('.my-pill')!, { glyph: '.my-glyph', ship });
    const moved = document.querySelector<HTMLElement>('.my-ship')!.style.transform;
    stage.dispose();
    return moved;
  };

  it('seats the box the host names as the ship', () => {
    expect(stand('.my-ship')).toContain('translate(');
  });

  it('leaves it alone when the selector names nothing', () => {
    expect(stand('.not-there')).toBe('');
  });
});
