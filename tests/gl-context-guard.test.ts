// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { guardContext } from '../src/glContextGuard';

describe('guardContext (star field must survive a lost WebGL context)', () => {
  it('prevents the default on loss so the browser can restore, and pauses instead of disposing', () => {
    const c = document.createElement('canvas');
    const onLost = vi.fn(), onRestored = vi.fn();
    guardContext(c, { onLost, onRestored });
    const ev = new Event('webglcontextlost', { cancelable: true });
    c.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('resumes on restore, and can be detached', () => {
    const c = document.createElement('canvas');
    const onLost = vi.fn(), onRestored = vi.fn();
    const off = guardContext(c, { onLost, onRestored });
    c.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    c.dispatchEvent(new Event('webglcontextrestored'));
    expect(onRestored).toHaveBeenCalledTimes(1);
    off();
    c.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    c.dispatchEvent(new Event('webglcontextrestored'));
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(onRestored).toHaveBeenCalledTimes(1);
  });
});
