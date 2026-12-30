import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The idle landing is 30 s + a ~5 s flight. Whatever re-arms the 30 s delays it, so that is pinned here (the listeners close over
 * the whole rocket, with no seam to mount, so these read the source): only a real pointer move from a focused window, never the
 * rocket's own dodge, and a blur caps the clock.
 */
const read = (f: string) => readFileSync(join(process.cwd(), 'src', f), 'utf8');
const input = read('flight/input.ts'), physics = read('core/physics.ts');
const body = (src: string, name: string) => {
  const i = src.indexOf(`const ${name} = `);
  expect(i, `${name} exists`).toBeGreaterThan(-1);
  const end = src.indexOf('\n  };', i);
  expect(end, `${name} ends`).toBeGreaterThan(i);
  return src.slice(i, end);
};

describe('rocket idle landing', () => {
  it('a pointermove only re-arms the idle clock after 6 px and with a focused window', () => {
    expect(input).toMatch(/const MOVE_ENGAGE_PX = 6;/);
    const move = body(input, 'onMove');
    expect(move).toMatch(/document\.hasFocus\(\)/);
    expect(move).toMatch(/MOVE_ENGAGE_PX/);
    // the dodge still tracks every move
    expect(move).toMatch(/mouse = \{ x: e\.clientX, y: e\.clientY \}/);
    expect(move.indexOf('engT =')).toBeLessThan(move.indexOf('mouse ='));
    expect(move.indexOf('if (document.hasFocus()')).toBeLessThan(move.indexOf('engT ='));
  });

  it('the rocket dodging the cursor does not count as the visitor engaging', () => {
    expect(body(physics, 'jinkAway')).not.toMatch(/engageT\s*=/);
  });

  it('a blur caps the idle clock so it lands about 8 s later', () => {
    expect(input).toMatch(/const BLUR_LAND_MS = 8000;/);
    expect(body(input, 'onBlur')).toMatch(/tune\.idle \+ BLUR_LAND_MS/);
    expect(input).toMatch(/addEventListener\('blur', onBlur\)/);
    expect(input).toMatch(/removeEventListener\('blur', onBlur\)/);
  });

  it('every engagement source records lastEng on window.__planet3d', () => {
    for (const src_ of ['scroll', 'nav', 'selectionchange', 'move', 'manoeuvre']) expect(input).toContain(`markEng('${src_}'`);
    expect(input).toMatch(/markEng\(e\.type, t\)/);
    expect(input).toMatch(/__planet3d\?: \{ lastEng\?: unknown \}/);
  });
});
